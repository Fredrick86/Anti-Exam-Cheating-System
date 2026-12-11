import express from 'express';
import dotenv from 'dotenv';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { createSeedStudents, processQrScan, recordOnlineExamViolation } from './src/utils/eimsEngine.ts';
import type { ExamSession, StudentRecord } from './src/types/eims.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '12mb' }));


  function getLocalLanIp(): string {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      if (/docker|br-|veth|virbr|lo/i.test(name)) continue;
      for (const net of nets[name] ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          return net.address;
        }
      }
    }
    return 'localhost';
  }

  let sharedSyncState: {
    activeSession: ExamSession | null;
    students: StudentRecord[];
    updatedAt: number;
  } = {
    activeSession: null,
    students: createSeedStudents(),
    updatedAt: 0,
  };

  const sseClients = new Set<express.Response>();

  const broadcastSync = () => {
    const frame = `data: ${JSON.stringify(sharedSyncState)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  app.get('/api/sync/network', (_req, res) => {
    const ip = getLocalLanIp();
    res.json({
      ip,
      port: PORT,
      studentUrl: `http://${ip}:${PORT}/student?mode=student`,
    });
  });

  app.get('/api/sync/state', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(sharedSyncState);
  });

  app.post('/api/sync/state', (req, res) => {
    const body = (req.body ?? {}) as {
      activeSession?: unknown;
      students?: unknown;
    };
    sharedSyncState = {
      activeSession:
        body.activeSession !== undefined
          ? (body.activeSession as ExamSession | null)
          : sharedSyncState.activeSession,
      students:
        Array.isArray(body.students) && body.students.length > 0
          ? (body.students as StudentRecord[])
          : sharedSyncState.students,
      updatedAt: Date.now(),
    };
    broadcastSync();
    res.json({ ok: true, updatedAt: sharedSyncState.updatedAt });
  });


  // Atomic Student Self-Scan endpoint (prevents race conditions under 2,000+ concurrent scans)
  app.post('/api/sync/checkin', (req, res) => {
    const { payload, preferredDeskNumber } = (req.body ?? {}) as {
      payload?: string;
      preferredDeskNumber?: number;
    };

    if (!sharedSyncState.activeSession) {
      res.status(409).json({ ok: false, outcome: 'NO_SESSION', message: 'No active examination session.' });
      return;
    }

    const result = processQrScan(
      sharedSyncState.activeSession,
      sharedSyncState.students,
      String(payload ?? ''),
      preferredDeskNumber
    );

    sharedSyncState = {
      ...sharedSyncState,
      activeSession: result.session,
      updatedAt: Date.now(),
    };
    broadcastSync();

    res.json({
      ok: result.outcome === 'ASSIGNED',
      outcome: result.outcome,
      message: result.message,
      assignedDeskNumber: result.assignedDeskNumber,
      student: result.student,
      session: result.session,
    });
  });

  // Atomic Online Exam Violation endpoint (tiny payload, zero full-session overwrites)
  app.post('/api/sync/violation', (req, res) => {
    const { regNumber, type, detail, strikeCount } = (req.body ?? {}) as {
      regNumber?: string;
      type?: 'TAB_SWITCH_VIOLATION' | 'ONLINE_COPY_ATTEMPT';
      detail?: string;
      strikeCount?: number;
    };

    if (!sharedSyncState.activeSession || !regNumber) {
      res.json({ ok: false });
      return;
    }

    const student = sharedSyncState.students.find(
      (s) => s.regNumber.trim().toUpperCase() === regNumber.trim().toUpperCase()
    );

    if (!student) {
      res.json({ ok: false });
      return;
    }

    const resViolation = recordOnlineExamViolation(
      sharedSyncState.activeSession,
      student,
      type ?? 'TAB_SWITCH_VIOLATION',
      detail ?? 'Mobile exam proctoring violation',
      strikeCount ?? 1
    );

    sharedSyncState = {
      ...sharedSyncState,
      activeSession: resViolation.session,
      updatedAt: Date.now(),
    };
    broadcastSync();
    res.json({ ok: true });
  });

  app.get('/api/sync/stream', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify(sharedSyncState)}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.post('/api/scan-id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
        res.status(400).json({
          error: 'Please provide a valid captured or uploaded student ID image.',
        });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Student ID card OCR service is not configured on the server.',
        });
        return;
      }

      const cleanBase64 = (
        imageBase64.includes(',') ? (imageBase64.split(',')[1] ?? '') : imageBase64
      ).replace(/\s+/g, '');

      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanBase64) || cleanBase64.length > 14_000_000) {
        res.status(400).json({
          error: 'Invalid or oversized student ID image payload.',
        });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' && ALLOWED_IMAGE_MIMES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase()
          : 'image/jpeg';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            {
              text:
                'Extract the student identity fields from this university Student Identification Card image. ' +
                'Return the exact printed full name (NAME), registration number (REG. NO. / Reg No), and academic course/programme (COURSE / PROGRAMME). ' +
                'If a field is unreadable or absent, return an empty string for that field.',
            },
          ],
        },
        config: {
          systemInstruction:
            'You are a high-precision university ID card OCR extractor. Read only clearly printed text on the student card and never guess or invent details.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fullName: {
                type: Type.STRING,
                description: 'Student full name printed next to NAME on the ID card.',
              },
              regNumber: {
                type: Type.STRING,
                description:
                  'Student registration number printed next to REG. NO. or Reg No (for example IN13/00128/25).',
              },
              programme: {
                type: Type.STRING,
                description: 'Academic course or degree programme printed next to COURSE.',
              },
            },
            required: ['fullName', 'regNumber', 'programme'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        fullName?: string;
        regNumber?: string;
        programme?: string;
      };

      const fullName = (parsed.fullName ?? '').replace(/\s+/g, ' ').trim();
      const regNumber = (parsed.regNumber ?? '').replace(/\s+/g, '').trim().toUpperCase();
      const programme = (parsed.programme ?? '').replace(/\s+/g, ' ').trim();

      if (!fullName && !regNumber) {
        res.status(422).json({
          error:
            'Could not read a student Name or Registration Number from that image. Hold the ID card closer in good lighting and try again.',
        });
        return;
      }

      res.json({
        fullName,
        regNumber,
        programme,
      });
    } catch {
      console.error('OCR extraction failed on /api/scan-id');
      res.status(500).json({ error: 'Failed to extract student ID details.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1y', immutable: true }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisExam EIMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
