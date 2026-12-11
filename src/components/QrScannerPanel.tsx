import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertTriangle,
  Barcode,
  Camera,
  CameraOff,
  CheckCircle2,
  ImageUp,
  QrCode,
  ScanLine,
} from 'lucide-react';
import type { DeskAssignment } from '../types/eims';
import { formatDeskLabel, parseExamIdRegNumber } from '../utils/eimsEngine';

interface QrScannerPanelProps {
  desks: DeskAssignment[];
  regInputValue: string;
  onRegInputChange: (value: string) => void;
  externalFeedback?: { ok: boolean; message: string } | null;
  pauseLiveDecode?: boolean;
  onScanPayload: (payload: string, preferredDeskNumber?: number) => {
    ok: boolean;
    outcome: string;
    message: string;
  };
  onOpenBadgesModal: () => void;
}

type ScanFrameMode = 'barcode1d' | 'qr2d';

interface CameraOption {
  id: string;
  label: string;
}

interface DetectedBarcodeLike {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcodeLike[]>;
}

type BarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => BarcodeDetectorLike;

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
];

const NATIVE_BARCODE_FORMATS = [
  'code_128',
  'code_39',
  'code_93',
  'codabar',
  'ean_13',
  'ean_8',
  'itf',
  'upc_a',
  'upc_e',
  'qr_code',
];

function playScanTone(ok: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (ok) {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.setValueAtTime(165, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
      osc.start();
      osc.stop(ctx.currentTime + 0.38);
    }
  } catch {
    // Ignore audio context restrictions before user gesture
  }
}

export function QrScannerPanel({
  desks,
  regInputValue,
  onRegInputChange,
  externalFeedback,
  pauseLiveDecode = false,
  onScanPayload,
  onOpenBadgesModal,
}: QrScannerPanelProps) {
  const [preferredDesk, setPreferredDesk] = useState<string>('auto');
  const [scanMode, setScanMode] = useState<ScanFrameMode>('qr2d');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [localFeedback, setLocalFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeScanTimerRef = useRef<number | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDecodedRef = useRef<{ payload: string; at: number } | null>(null);

  const onScanRef = useRef(onScanPayload);
  const onRegInputChangeRef = useRef(onRegInputChange);
  const preferredDeskRef = useRef(preferredDesk);
  const pauseLiveDecodeRef = useRef(pauseLiveDecode);

  onScanRef.current = onScanPayload;
  onRegInputChangeRef.current = onRegInputChange;
  preferredDeskRef.current = preferredDesk;
  pauseLiveDecodeRef.current = pauseLiveDecode;

  const feedback = externalFeedback ?? localFeedback;
  const emptyDesks = desks.filter((d) => d.status === 'EMPTY' && !d.student);

  const stopNativeDetectorLoop = () => {
    if (nativeScanTimerRef.current !== null) {
      window.clearInterval(nativeScanTimerRef.current);
      nativeScanTimerRef.current = null;
    }
  };

  const stopCamera = async () => {
    stopNativeDetectorLoop();
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopNativeDetectorLoop();
      if (scannerRef.current) {
        if (scannerRef.current.isScanning) {
          scannerRef.current.stop().catch(() => {});
        }
        scannerRef.current = null;
      }
    };
  }, []);

  const handleDecodedPayload = (decodedText: string, bypassCooldown = false) => {
    if (!bypassCooldown && pauseLiveDecodeRef.current) {
      return;
    }

    const parsed = parseExamIdRegNumber(decodedText);
    const extractedReg = parsed.regNumber ?? decodedText.trim().toUpperCase();
    const now = Date.now();

    if (
      !bypassCooldown &&
      lastDecodedRef.current &&
      (lastDecodedRef.current.payload === decodedText ||
        lastDecodedRef.current.payload === extractedReg) &&
      now - lastDecodedRef.current.at < 2000
    ) {
      return;
    }
    lastDecodedRef.current = { payload: extractedReg || decodedText, at: now };

    // Immediately populate the Quick ID Input field with the scanned registration number
    if (extractedReg) {
      onRegInputChangeRef.current(extractedReg);
    }

    const deskNum =
      preferredDeskRef.current === 'auto'
        ? undefined
        : Number.parseInt(preferredDeskRef.current, 10);
    const result = onScanRef.current(decodedText, deskNum);
    playScanTone(result.ok);
    setLocalFeedback({ ok: result.ok, message: result.message });
  };

  const handleDecodedRef = useRef(handleDecodedPayload);
  handleDecodedRef.current = handleDecodedPayload;

  useEffect(() => {
    let buffer = "";
    let lastKeyAt = 0;
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isField) return;

      const now = Date.now();
      if (now - lastKeyAt > 80) buffer = "";
      lastKeyAt = now;

      if (e.key === "Enter" && buffer.length >= 5) {
        e.preventDefault();
        const scanned = buffer;
        buffer = "";
        handleDecodedRef.current(scanned, true);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  const startNativeDetectorLoop = () => {
    stopNativeDetectorLoop();

    const DetectorCtor = (
      window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
    ).BarcodeDetector;
    if (!DetectorCtor) return;

    let detector: BarcodeDetectorLike;
    try {
      detector = new DetectorCtor({ formats: NATIVE_BARCODE_FORMATS });
    } catch {
      return;
    }

    let inFlight = false;
    let frameTick = 0;

    nativeScanTimerRef.current = window.setInterval(async () => {
      if (inFlight || pauseLiveDecodeRef.current) return;
      const video = document.querySelector<HTMLVideoElement>('#eims-qr-reader video');
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      inFlight = true;
      frameTick += 1;
      try {
        const directHits = await detector.detect(video);
        const directValue = directHits.find((b) => b.rawValue && b.rawValue.trim())?.rawValue;
        if (directValue) {
          handleDecodedPayload(directValue, false);
          return;
        }

        // Every other frame, run a contrast-boosted grayscale pass for dim/backlit 1D student ID cards
        if (frameTick % 2 === 0) {
          if (!offscreenCanvasRef.current) {
            offscreenCanvasRef.current = document.createElement('canvas');
          }
          const canvas = offscreenCanvasRef.current;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.filter = 'grayscale(100%) contrast(175%) brightness(110%)';
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            ctx.filter = 'none';
            const enhancedHits = await detector.detect(canvas);
            const enhancedValue = enhancedHits.find(
              (b) => b.rawValue && b.rawValue.trim()
            )?.rawValue;
            if (enhancedValue) {
              handleDecodedPayload(enhancedValue, false);
            }
          }
        }
      } catch {
        // Ignore transient frame detection errors
      } finally {
        inFlight = false;
      }
    }, 100);
  };

  const startCamera = async (overrideCameraId?: string) => {
    setCameraError(null);
    setLocalFeedback(null);

    try {
      if (scannerRef.current) {
        await stopCamera();
      }

      const html5Qr = new Html5Qrcode('eims-qr-reader', {
        formatsToSupport: SUPPORTED_FORMATS,
        useBarCodeDetectorIfSupported: false,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: false,
        },
        verbose: false,
      });
      scannerRef.current = html5Qr;
      setCameraActive(true);

      const targetDeviceId = overrideCameraId ?? selectedCameraId;
      const videoConstraints: MediaTrackConstraints = targetDeviceId
        ? {
            deviceId: { exact: targetDeviceId },
            width: { ideal: 640 },
            height: { ideal: 480 },
          }
        : {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          };

      await html5Qr.start(
        targetDeviceId ? { deviceId: { exact: targetDeviceId } } : { facingMode: 'user' },
        {
          fps: 15,
          disableFlip: true,
          videoConstraints,
        },
        (decodedText) => {
          handleDecodedPayload(decodedText, false);
        },
        () => {
          // Per-frame decode misses are normal
        }
      );

      startNativeDetectorLoop();

      // Enumerate cameras once permission has been granted so users with DroidCam / multiple cams can switch
      try {
        const list = await Html5Qrcode.getCameras();
        setCameras(
          list.map((cam, idx) => ({
            id: cam.id,
            label: cam.label || `Camera ${idx + 1}`,
          }))
        );
        if (!targetDeviceId && list.length > 0) {
          setSelectedCameraId(list[0].id);
        }
      } catch {
        // Ignore camera enumeration failures
      }
    } catch (err) {
      stopNativeDetectorLoop();
      setCameraActive(false);
      scannerRef.current = null;
      const detail = err instanceof Error ? err.message : String(err);
      setCameraError(
        `Camera error (${detail}). Ensure camera permission is allowed and open via http://localhost.`
      );
    }
  };

  const handleSwitchCamera = async (nextCameraId: string) => {
    setSelectedCameraId(nextCameraId);
    if (cameraActive) {
      await startCamera(nextCameraId);
    }
  };

  const handleImageFileScan = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCameraError(null);
    try {
      if (cameraActive) {
        await stopCamera();
      }
      const fileScanner = new Html5Qrcode('eims-file-qr-reader', {
        formatsToSupport: SUPPORTED_FORMATS,
        useBarCodeDetectorIfSupported: true,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true,
        },
        verbose: false,
      });
      const decoded = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      handleDecodedPayload(decoded, true);
    } catch {
      setLocalFeedback({
        ok: false,
        message:
          'Could not detect a clear 1D barcode or QR code in that image. Ensure good lighting and sharp horizontal alignment.',
      });
    }
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!regInputValue.trim()) {
      setLocalFeedback({ ok: false, message: 'Enter a student ID barcode or Registration Number.' });
      return;
    }
    const deskNum =
      preferredDesk === 'auto' ? undefined : Number.parseInt(preferredDesk, 10);
    const result = onScanPayload(regInputValue, deskNum);
    playScanTone(result.ok);
    setLocalFeedback({ ok: result.ok, message: result.message });
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">Student ID Barcode &amp; QR Check-In</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Supports 1D Student ID barcodes (Code 128 / Code 39) and EXAMID QR codes.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenBadgesModal}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:border-emerald-500/50 hover:bg-slate-800 whitespace-nowrap"
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>ID Badges</span>
        </button>
      </div>

      {/* Live Webcam 1D Barcode & QR Scanner Container */}
      <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Scanner framing mode"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5"
          >
            <button
              type="button"
              disabled={cameraActive}
              onClick={() => setScanMode('barcode1d')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                scanMode === 'barcode1d'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Barcode className="h-3 w-3" />
              <span>1D ID Card</span>
            </button>
            <button
              type="button"
              disabled={cameraActive}
              onClick={() => setScanMode('qr2d')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 whitespace-nowrap ${
                scanMode === 'qr2d'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <QrCode className="h-3 w-3" />
              <span>QR Box</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageFileScan}
              className="hidden"
              aria-label="Upload student ID barcode image"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <ImageUp className="h-3.5 w-3.5" />
              <span>Photo</span>
            </button>

            {!cameraActive ? (
              <button
                type="button"
                onClick={() => startCamera()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Start Camera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
              >
                <CameraOff className="h-3.5 w-3.5" />
                <span>Stop Camera</span>
              </button>
            )}
          </div>
        </div>

        {cameraActive && cameras.length > 1 && (
          <div className="mt-2">
            <label htmlFor="camera-device-select" className="sr-only">
              Select camera input
            </label>
            <select
              id="camera-device-select"
              value={selectedCameraId}
              onChange={(e) => handleSwitchCamera(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div
          id="eims-qr-reader"
          className={`mt-2 overflow-hidden rounded-lg bg-slate-900 ${
            cameraActive ? 'min-h-[210px] border border-slate-700' : 'h-0'
          }`}
        />
        <div id="eims-file-qr-reader" className="hidden" />

        {cameraActive && (
          <p className="mt-2 text-[11px] text-slate-400">
            {scanMode === 'barcode1d'
              ? 'Hold the horizontal 1D barcode on the back of the student ID card inside the frame. Detected registration numbers auto-fill Quick ID Input.'
              : 'Center the square QR code inside the scan frame. Detected IDs auto-fill Quick ID Input.'}
          </p>
        )}

        {cameraError && (
          <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            {cameraError}
          </p>
        )}
      </div>

      {/* Quick ID Input & Desk Assignment */}
      <form onSubmit={handleManualSubmit} className="mt-4 space-y-3">
        <div>
          <label
            htmlFor="quick-qr-input"
            className="mb-1 block text-xs font-semibold text-slate-300"
          >
            Quick ID Input (1D Barcode Reg No. or EXAMID QR)
          </label>
          <input
            id="quick-qr-input"
            type="text"
            value={regInputValue}
            onChange={(e) => onRegInputChange(e.target.value)}
            placeholder="IN13/00046/25 or EXAMID:IN13/00046/25"
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="target-desk-select"
            className="mb-1 block text-xs font-semibold text-slate-300"
          >
            Desk Assignment Mode
          </label>
          <select
            id="target-desk-select"
            value={preferredDesk}
            onChange={(e) => setPreferredDesk(e.target.value)}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="auto">
              Auto-assign next empty desk ({emptyDesks.length} available)
            </option>
            {emptyDesks.map((d) => (
              <option key={d.deskNumber} value={String(d.deskNumber)}>
                Assign specifically to {formatDeskLabel(d.deskNumber)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
        >
          <ScanLine className="h-4 w-4 shrink-0" />
          <span>Verify &amp; Assign Desk</span>
        </button>
      </form>

      {feedback && (
        <div
          role="status"
          className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
              : 'border-rose-500/50 bg-rose-950/50 text-rose-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}
    </section>
  );
}
