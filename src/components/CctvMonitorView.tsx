import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ShieldAlert,
  Video,
  VideoOff,
  XCircle,
} from 'lucide-react';
import type { ExamSession } from '../types/eims';
import { calculateAttendanceSummary, formatDeskLabel } from '../utils/eimsEngine';

interface CctvMonitorViewProps {
  session: ExamSession;
  onExit: () => void;
  onResolveAlert: (alertId: string, resolution: 'DISMISSED' | 'CONFIRMED') => void;
}

export function CctvMonitorView({
  session,
  onExit,
  onResolveAlert,
}: CctvMonitorViewProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  // Single hardware camera stream for the active examination room
  const [liveFeedActive, setLiveFeedActive] = useState(false);
  const [liveFeedError, setLiveFeedError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExit]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setLiveFeedActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (liveFeedActive && streamRef.current && videoRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch(() => {
        // Autoplay handled by muted + playsInline
      });
    }
  }, [liveFeedActive]);

  const startCameraStream = async (deviceIdOverride?: string) => {
    setLiveFeedError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setLiveFeedError('Camera streaming is unavailable in this browser environment.');
      return;
    }

    try {
      stopCameraStream();
      const targetDevice = deviceIdOverride ?? selectedDeviceId;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: targetDevice
          ? { deviceId: { exact: targetDevice }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      streamRef.current = stream;
      setLiveFeedActive(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          id: d.deviceId,
          label: d.label || `Room Camera ${idx + 1}`,
        }));
      if (videoInputs.length > 0) {
        setCameras(videoInputs);
        if (!targetDevice) {
          const activeTrackId = stream.getVideoTracks()[0]?.getSettings().deviceId;
          setSelectedDeviceId(activeTrackId || videoInputs[0].id);
        }
      }
    } catch {
      stopCameraStream();
      setLiveFeedError(
        'Could not open a hardware camera stream. Grant camera permission or connect a room camera.'
      );
    }
  };

  const activeAlerts = useMemo(
    () => session.alerts.filter((a) => a.status === 'ACTIVE'),
    [session.alerts]
  );

  const attendance = useMemo(
    () => calculateAttendanceSummary(session.desks),
    [session.desks]
  );

  const roomCode = session.roomCode ?? 'TC 1';
  const roomBuilding = session.roomBuilding ?? 'TC Building';

  const formattedTime = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return (
    <div
      data-testid="cctv-screen"
      role="region"
      aria-label="Full-screen room CCTV surveillance monitor"
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100"
    >
      {/* Top Room CCTV Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-emerald-500/50 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>Exit Camera View</span>
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-white sm:text-base">
              Room CCTV · {roomCode} ({roomBuilding}) · {session.courseUnit}
            </h1>
            <p className="font-mono text-xs text-slate-400 tabular-nums truncate">
              {formattedTime} · {attendance.assignedPercent}% Assigned ({attendance.assignedDesks}/
              {attendance.totalDesks}) · {attendance.emptyPercent}% Empty · {activeAlerts.length}{' '}
              active alert{activeAlerts.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cameras.length > 1 && (
            <select
              aria-label="Select room camera device"
              value={selectedDeviceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                if (liveFeedActive) {
                  void startCameraStream(nextId);
                }
              }}
              className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          )}

          {liveFeedActive ? (
            <button
              type="button"
              onClick={stopCameraStream}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-900/60 whitespace-nowrap shrink-0"
            >
              <VideoOff className="h-3.5 w-3.5 shrink-0" />
              <span>Disconnect Live Feed</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCameraStream()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Video className="h-3.5 w-3.5 shrink-0" />
              <span>Connect Live Camera</span>
            </button>
          )}
        </div>
      </header>

      {liveFeedError && (
        <div
          role="alert"
          className="border-b border-amber-500/30 bg-amber-950/40 px-6 py-2 text-xs text-amber-200"
        >
          {liveFeedError}
        </div>
      )}

      {/* Single Full-Screen Room Camera Viewport + Optional Alert Triage Dock */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <section
          data-testid="single-room-camera"
          className="relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden bg-slate-950 p-4 sm:p-6"
        >
          {liveFeedActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              aria-label={`Live room camera stream for ${roomCode}`}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.08)_0%,rgba(2,6,23,0.95)_75%)]"
            />
          )}

          {/* Scrim for crisp OSD text contrast over video */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/20 to-slate-950/85"
          />

          {/* Top Camera On-Screen Display */}
          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-sm font-bold text-white">
                CAM-01 · {roomCode} ({roomBuilding})
              </p>
              <p className="font-mono text-xs text-slate-300 tabular-nums">
                Single Room Surveillance Feed · {formattedTime}
              </p>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
              <span className="text-emerald-300">
                Assigned: {attendance.assignedPercent}% ({attendance.assignedDesks})
              </span>
              <span className="text-slate-400">
                Empty: {attendance.emptyPercent}% ({attendance.emptyDesks})
              </span>
              {activeAlerts.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-600/90 px-2.5 py-1 font-bold text-white">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {activeAlerts.length} ALERT
                </span>
              )}
            </div>
          </div>

          {/* Center Standby Prompt (when hardware camera feed is not connected) */}
          {!liveFeedActive && (
            <div className="relative z-10 mx-auto my-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 text-center backdrop-blur-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                <Camera className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-bold text-white">
                {roomCode} Camera Standby
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Connect the room camera or webcam to view the full-screen live video stream for{' '}
                {roomCode} ({roomBuilding}).
              </p>
              <button
                type="button"
                onClick={() => void startCameraStream()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <Video className="h-4 w-4 shrink-0" />
                <span>Start Room Camera</span>
              </button>
            </div>
          )}

          {/* Bottom Room Desk Status Strip */}
          <div className="relative z-10 mt-auto space-y-2">
            <div className="flex items-center justify-between font-mono text-[11px] text-slate-300">
              <span>{liveFeedActive ? 'LIVE ROOM STREAM' : 'ROOM DESK TELEMETRY OVERLAY'}</span>
              <span className="tabular-nums">
                Desk 01 – {formatDeskLabel(session.desks.length)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
              {session.desks.map((desk) => {
                const isAlert = desk.status === 'ALERT';
                const isVerified = desk.status === 'VERIFIED';

                return (
                  <div
                    key={desk.deskNumber}
                    className={`rounded-lg border px-2.5 py-2 backdrop-blur-xs ${
                      isAlert
                        ? 'border-rose-500 bg-rose-950/80 text-rose-100'
                        : isVerified
                        ? 'border-emerald-500/50 bg-emerald-950/65 text-emerald-100'
                        : 'border-slate-800/90 bg-slate-900/75 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 font-mono text-[11px]">
                      <span className="font-bold text-white tabular-nums">
                        {formatDeskLabel(desk.deskNumber)}
                      </span>
                      {isAlert ? (
                        <AlertOctagon className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                      ) : isVerified ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <span className="text-[10px] text-slate-500">EMPTY</span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] font-medium text-white">
                      {desk.student ? desk.student.fullName : 'Unoccupied'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Alert Triage Dock (appears automatically when active alerts exist) */}
        {activeAlerts.length > 0 && (
          <aside
            aria-label="Active surveillance alerts"
            className="max-h-[38vh] w-full shrink-0 overflow-y-auto border-t border-slate-800 bg-slate-900 p-4 lg:max-h-none lg:w-88 lg:border-l lg:border-t-0"
          >
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <ShieldAlert className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-bold text-white">
                Active Alerts in {roomCode} ({activeAlerts.length})
              </h2>
            </div>

            <div className="mt-3 space-y-3">
              {activeAlerts.map((alert) => (
                <article
                  key={alert.id}
                  className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-3.5"
                >
                  <p className="text-xs font-bold text-rose-300">{alert.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-200">
                    {alert.deskNumber !== null
                      ? formatDeskLabel(alert.deskNumber)
                      : 'Entrance Scan'}{' '}
                    · {alert.studentName ?? alert.regNumber ?? 'Unregistered ID'}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">
                    {alert.xaiReason}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onResolveAlert(alert.id, 'DISMISSED')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-emerald-500/50 hover:text-white whitespace-nowrap"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Dismiss</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onResolveAlert(alert.id, 'CONFIRMED')}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap"
                    >
                      <AlertOctagon className="h-3.5 w-3.5" />
                      <span>Confirm</span>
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
