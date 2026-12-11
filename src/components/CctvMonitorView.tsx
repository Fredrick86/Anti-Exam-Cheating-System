import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowLeft,
  Camera,
  ShieldAlert,
  Video,
  VideoOff,
  XCircle,
} from 'lucide-react';
import type { ExamSession } from '../types/eims';
import {
  calculateAttendanceSummary,
  formatDeskLabel,
  type TelemetryTriggerType,
} from '../utils/eimsEngine';

interface CctvMonitorViewProps {
  session: ExamSession;
  onExit: () => void;
  onResolveAlert: (alertId: string, resolution: 'DISMISSED' | 'CONFIRMED') => void;
  onTriggerTelemetry?: (deskNumber: number, triggerType: TelemetryTriggerType) => void;
}

export function CctvMonitorView({
  session,
  onExit,
  onResolveAlert,
  onTriggerTelemetry,
}: CctvMonitorViewProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [liveFeedActive, setLiveFeedActive] = useState(false);
  const [liveFeedError, setLiveFeedError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const [aiStatus, setAiStatus] = useState<'IDLE' | 'ACTIVE'>('IDLE');
  const [detectedBehavior, setDetectedBehavior] = useState<string>('Standby');
  const [monitoredDesk, setMonitoredDesk] = useState<number>(() => {
    const firstOccupied = session.desks.find((d) => d.student !== null);
    return firstOccupied?.deskNumber ?? 1;
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const prevGrayRef = useRef<Uint8Array | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const baselineHeadXRef = useRef<number | null>(null);
  const headTurnStartRef = useRef<number | null>(null);
  const pocketReachStartRef = useRef<number | null>(null);
  const cooldownRef = useRef<{ head: number; pocket: number }>({ head: 0, pocket: 0 });

  const onTriggerRef = useRef(onTriggerTelemetry);
  onTriggerRef.current = onTriggerTelemetry;
  const monitoredDeskRef = useRef(monitoredDesk);
  monitoredDeskRef.current = monitoredDesk;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onExit();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExit]);

  const stopVisionLoop = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    prevGrayRef.current = null;
    baselineHeadXRef.current = null;
    headTurnStartRef.current = null;
    pocketReachStartRef.current = null;
  };

  const stopCameraStream = () => {
    stopVisionLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setLiveFeedActive(false);
    setAiStatus('IDLE');
    setDetectedBehavior('Standby');
  };

  useEffect(() => () => stopCameraStream(), []);
  const startOfflineVisionLoop = () => {
    stopVisionLoop();
    setAiStatus('ACTIVE');
    setDetectedBehavior('Calibrating posture...');

    const W = 160;
    const H = 120;
    if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
    const offscreen = offscreenRef.current;
    offscreen.width = W;
    offscreen.height = H;
    const offCtx = offscreen.getContext('2d', { willReadFrequently: true });

    timerRef.current = window.setInterval(() => {
      const video = videoRef.current;
      const overlay = canvasRef.current;
      if (!video || !overlay || !offCtx || video.readyState < 2) return;

      offCtx.drawImage(video, 0, 0, W, H);
      const frame = offCtx.getImageData(0, 0, W, H).data;
      const gray = new Uint8Array(W * H);

      let headSumX = 0, headSumY = 0, headWeight = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const r = frame[i], g = frame[i + 1], b = frame[i + 2];
          gray[y * W + x] = (r * 77 + g * 150 + b * 29) >> 8;

          if (y >= H * 0.08 && y <= H * 0.56 && x >= W * 0.2 && x <= W * 0.8) {
            if (r > 75 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 12) {
              headSumX += x;
              headSumY += y;
              headWeight += 1;
            }
          }
        }
      }

      const prev = prevGrayRef.current;
      prevGrayRef.current = gray;
      if (!prev) return;

      let pocketMotion = 0, pocketSumX = 0, pocketSumY = 0;
      for (let y = Math.floor(H * 0.66); y < Math.floor(H * 0.98); y++) {
        for (let x = Math.floor(W * 0.15); x < Math.floor(W * 0.85); x++) {
          if (Math.abs(gray[y * W + x] - prev[y * W + x]) > 24) {
            pocketMotion += 1;
            pocketSumX += x;
            pocketSumY += y;
          }
        }
      }

      const nowMs = performance.now();
      let statusText = 'Posture Normal · Eyes Forward';
      let headFlagged = false;
      let pocketFlagged = false;

      let headNormX = 0.5, headNormY = 0.32;
      if (headWeight > 25) {
        headNormX = headSumX / headWeight / W;
        headNormY = headSumY / headWeight / H;
        if (baselineHeadXRef.current === null) {
          baselineHeadXRef.current = headNormX;
        } else if (Math.abs(headNormX - baselineHeadXRef.current) < 0.04) {
          baselineHeadXRef.current = baselineHeadXRef.current * 0.92 + headNormX * 0.08;
        }
        if (Math.abs(headNormX - baselineHeadXRef.current) > 0.065) {
          if (headTurnStartRef.current === null) headTurnStartRef.current = nowMs;
          statusText = `HEAD TURN DETECTED (${((nowMs - headTurnStartRef.current) / 1000).toFixed(1)}s / 1.2s)`;
          headFlagged = true;
          if (nowMs - headTurnStartRef.current >= 1200 && nowMs - cooldownRef.current.head > 12000) {
            cooldownRef.current.head = nowMs;
            headTurnStartRef.current = null;
            onTriggerRef.current?.(monitoredDeskRef.current, 'SMARTWATCH_GAZE_ANOMALY');
          }
        } else {
          headTurnStartRef.current = null;
        }
      }

      if (pocketMotion > 38) {
        if (pocketReachStartRef.current === null) pocketReachStartRef.current = nowMs;
        statusText = `POCKET / LAP REACH DETECTED (${((nowMs - pocketReachStartRef.current) / 1000).toFixed(1)}s / 1.0s)`;
        pocketFlagged = true;
        if (nowMs - pocketReachStartRef.current >= 1000 && nowMs - cooldownRef.current.pocket > 12000) {
          cooldownRef.current.pocket = nowMs;
          pocketReachStartRef.current = null;
          onTriggerRef.current?.(monitoredDeskRef.current, 'RF_BLUETOOTH_BURST');
        }
      } else if (pocketReachStartRef.current && nowMs - pocketReachStartRef.current > 1800) {
        pocketReachStartRef.current = null;
      }

      setDetectedBehavior(statusText);

      overlay.width = video.videoWidth || 640;
      overlay.height = video.videoHeight || 480;
      const ctx = overlay.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, overlay.width, overlay.height);
        const vw = overlay.width, vh = overlay.height;
        const hx = headNormX * vw, hy = headNormY * vh, boxW = vw * 0.18, boxH = vh * 0.24;
        ctx.strokeStyle = headFlagged ? '#f43f5e' : '#10b981';
        ctx.lineWidth = 3;
        ctx.strokeRect(hx - boxW / 2, hy - boxH / 2, boxW, boxH);
        ctx.fillStyle = headFlagged ? '#f43f5e' : '#10b981';
        ctx.font = 'bold 13px monospace';
        ctx.fillText(headFlagged ? 'HEAD TURN ALERT' : 'HEAD TRACK LOCK', hx - boxW / 2, hy - boxH / 2 - 6);

        const px = vw * 0.15, py = vh * 0.66, pw = vw * 0.7, ph = vh * 0.31;
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = pocketFlagged ? '#f43f5e' : 'rgba(148, 163, 184, 0.55)';
        ctx.strokeRect(px, py, pw, ph);
        ctx.setLineDash([]);
        ctx.fillStyle = pocketFlagged ? '#fda4af' : '#94a3b8';
        ctx.fillText(pocketFlagged ? 'POCKET / LAP MOTION ALERT' : 'POCKET / LAP MONITOR ZONE', px + 8, py + 18);

        if (pocketMotion > 20) {
          ctx.beginPath();
          ctx.arc((pocketSumX / pocketMotion / W) * vw, (pocketSumY / pocketMotion / H) * vh, 14, 0, Math.PI * 2);
          ctx.strokeStyle = '#f43f5e';
          ctx.stroke();
        }
      }
    }, 80);
  };
  useEffect(() => {
    if (liveFeedActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().then(() => startOfflineVisionLoop()).catch(() => undefined);
    }
  }, [liveFeedActive]);

  const startCameraStream = async (deviceIdOverride?: string) => {
    setLiveFeedError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setLiveFeedError('Camera streaming is unavailable in this browser.');
      return;
    }
    try {
      stopCameraStream();
      const target = deviceIdOverride ?? selectedDeviceId;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: target ? { deviceId: { exact: target }, width: { ideal: 640 }, height: { ideal: 480 } } : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setLiveFeedActive(true);
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cams = devices.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` }));
      if (cams.length > 0) {
        setCameras(cams);
        if (!target) setSelectedDeviceId(stream.getVideoTracks()[0]?.getSettings().deviceId || cams[0].id);
      }
    } catch {
      stopCameraStream();
      setLiveFeedError('Could not open camera stream. Check permissions or close other camera apps.');
    }
  };

  const activeAlerts = useMemo(() => session.alerts.filter((a) => a.status === 'ACTIVE'), [session.alerts]);
  const attendance = useMemo(() => calculateAttendanceSummary(session.desks), [session.desks]);
  const roomCode = session.roomCode ?? 'TC 1';
  const roomBuilding = session.roomBuilding ?? 'TC Building';
  const formattedTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

  return (
    <div data-testid="cctv-screen" role="region" aria-label="Full-screen room CCTV surveillance monitor" className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={onExit} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:border-emerald-500/50">
            <ArrowLeft className="h-4 w-4" /><span>Exit Camera View</span>
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-white sm:text-base">Room CCTV · {roomCode} ({roomBuilding}) · {session.courseUnit}</h1>
            <p className="truncate font-mono text-xs text-slate-400">{formattedTime} · {attendance.assignedPercent}% Assigned ({attendance.assignedDesks}/{attendance.totalDesks}) · {activeAlerts.length} active alerts</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Target desk" value={monitoredDesk} onChange={(e) => setMonitoredDesk(Number(e.target.value))} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300">
            {session.desks.map((d) => (<option key={d.deskNumber} value={d.deskNumber}>Zone: {formatDeskLabel(d.deskNumber)}{d.student ? ` (${d.student.fullName})` : ''}</option>))}
          </select>
          {cameras.length > 1 && (
            <select aria-label="Select camera" value={selectedDeviceId} onChange={(e) => { setSelectedDeviceId(e.target.value); if (liveFeedActive) void startCameraStream(e.target.value); }} className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200">
              {cameras.map((cam) => (<option key={cam.id} value={cam.id}>{cam.label}</option>))}
            </select>
          )}
          {liveFeedActive ? (
            <button type="button" onClick={stopCameraStream} className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-200">
              <VideoOff className="h-3.5 w-3.5" /><span>Disconnect</span>
            </button>
          ) : (
            <button type="button" onClick={() => void startCameraStream()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white">
              <Video className="h-3.5 w-3.5" /><span>Connect Live Camera</span>
            </button>
          )}
        </div>
      </header>
      {liveFeedError && <div role="alert" className="border-b border-amber-500/30 bg-amber-950/40 px-6 py-2 text-xs text-amber-200">{liveFeedError}</div>}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <section data-testid="single-room-camera" className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden bg-slate-950 p-4 sm:p-6">
          {liveFeedActive && (
            <>
              <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" />
              <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
            </>
          )}
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-sm font-bold text-white">CAM-01 · {roomCode} ({roomBuilding})</p>
              {liveFeedActive && (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/85 px-3 py-1.5 font-mono text-xs">
                  <Activity className={`h-3.5 w-3.5 ${detectedBehavior.includes('DETECTED') ? 'animate-pulse text-rose-400' : 'text-emerald-400'}`} />
                  <span className={detectedBehavior.includes('DETECTED') ? 'font-bold text-rose-300' : 'text-emerald-200'}>[{aiStatus}] {detectedBehavior}</span>
                </div>
              )}
            </div>
            {activeAlerts.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-600/90 px-2.5 py-1 font-mono text-xs font-bold text-white">
                <ShieldAlert className="h-3.5 w-3.5" />{activeAlerts.length} ALERT
              </span>
            )}
          </div>
          {!liveFeedActive && (
            <div className="relative z-10 mx-auto my-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center">
              <Camera className="mx-auto h-8 w-8 text-emerald-400" />
              <h2 className="mt-3 text-base font-bold text-white">{roomCode} Edge AI Camera Standby</h2>
              <p className="mt-1 text-xs text-slate-300">Activate camera to run 100% offline head-turn and pocket-reach tracking.</p>
              <button type="button" onClick={() => void startCameraStream()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white">
                <Video className="h-4 w-4" /><span>Start Room Camera &amp; AI</span>
              </button>
            </div>
          )}
        </section>
        {activeAlerts.length > 0 && (
          <aside className="max-h-[38vh] w-full shrink-0 overflow-y-auto border-t border-slate-800 bg-slate-900 p-4 lg:max-h-none lg:w-88 lg:border-l lg:border-t-0">
            <h2 className="border-b border-slate-800 pb-3 text-sm font-bold text-white">Active Alerts ({activeAlerts.length})</h2>
            <div className="mt-3 space-y-3">
              {activeAlerts.map((alert) => (
                <article key={alert.id} className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-3.5">
                  <p className="text-xs font-bold text-rose-300">{alert.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-200">{alert.deskNumber !== null ? formatDeskLabel(alert.deskNumber) : 'Entrance'} · {alert.studentName ?? alert.regNumber}</p>
                  <p className="mt-2 text-xs text-slate-300">{alert.xaiReason}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => onResolveAlert(alert.id, 'DISMISSED')} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200">
                      <XCircle className="h-3.5 w-3.5" /><span>Dismiss</span>
                    </button>
                    <button type="button" onClick={() => onResolveAlert(alert.id, 'CONFIRMED')} className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white">
                      <AlertOctagon className="h-3.5 w-3.5" /><span>Confirm</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
