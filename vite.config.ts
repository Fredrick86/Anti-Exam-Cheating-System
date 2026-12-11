import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import os from 'os';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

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

function eimsWifiSyncPlugin(): Plugin {
  let sharedState: {
    activeSession: unknown;
    students: unknown;
    updatedAt: number;
  } = {
    activeSession: null,
    students: null,
    updatedAt: 0,
  };

  const clients = new Set<ServerResponse>();

  const broadcast = () => {
    const payload = `data: ${JSON.stringify(sharedState)}\n\n`;
    for (const res of clients) {
      try {
        res.write(payload);
      } catch {
        clients.delete(res);
      }
    }
  };

  const readBody = (req: IncomingMessage): Promise<string> =>
    new Promise((resolve) => {
      let data = '';
      req.on('data', (chunk) => {
        data += chunk;
      });
      req.on('end', () => resolve(data));
    });

  return {
    name: 'eims-wifi-sync',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';

        if (url === '/api/sync/network' && req.method === 'GET') {
          const addr = server.httpServer?.address();
          const port = (typeof addr === "object" && addr?.port) ? addr.port : (server.config.server.port ?? 3000);
          const ip = getLocalLanIp();
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              ip,
              port,
              studentUrl: `http://${ip}:${port}/student?mode=student`,
            })
          );
          return;
        }

        if (url === '/api/sync/state' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(sharedState));
          return;
        }

        if (url === '/api/sync/state' && req.method === 'POST') {
          try {
            const raw = await readBody(req);
            const parsed = JSON.parse(raw || '{}');
            sharedState = {
              activeSession:
                parsed.activeSession !== undefined
                  ? parsed.activeSession
                  : sharedState.activeSession,
              students:
                parsed.students !== undefined ? parsed.students : sharedState.students,
              updatedAt: Date.now(),
            };
            broadcast();
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, updatedAt: sharedState.updatedAt }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false }));
          }
          return;
        }

        if (url === '/api/sync/stream' && req.method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          res.write(`data: ${JSON.stringify(sharedState)}\n\n`);
          clients.add(res);
          req.on('close', () => {
            clients.delete(res);
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      eimsWifiSyncPlugin(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: true,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
