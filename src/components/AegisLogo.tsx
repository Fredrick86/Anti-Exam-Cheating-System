interface AegisLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

export function AegisLogo({
  size = 40,
  showWordmark = true,
  subtitle = 'Exam Integrity & Anti-Cheating EIMS',
}: AegisLogoProps) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(16,185,129,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="aegisShieldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="55%" stopColor="#059669" />
            <stop offset="100%" stopColor="#0284C7" />
          </linearGradient>
          <linearGradient id="aegisInnerGrad" x1="16" y1="12" x2="48" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
        </defs>

        {/* Outer Security Shield */}
        <path
          d="M32 4L54 13.5V30.5C54 44.8 44.6 56.6 32 60C19.4 56.6 10 44.8 10 30.5V13.5L32 4Z"
          fill="url(#aegisShieldGrad)"
        />
        {/* Inner Dark Core */}
        <path
          d="M32 8.5L50 16.3V30.5C50 42.6 42.3 52.6 32 55.6C21.7 52.6 14 42.6 14 30.5V16.3L32 8.5Z"
          fill="url(#aegisInnerGrad)"
        />

        {/* Biometric / AI Scan Eye Arc */}
        <path
          d="M19 31C22.4 25.4 26.9 22.8 32 22.8C37.1 22.8 41.6 25.4 45 31C41.6 36.6 37.1 39.2 32 39.2C26.9 39.2 22.4 36.6 19 31Z"
          stroke="#38BDF8"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />

        {/* Verified Checkmark Core */}
        <path
          d="M26.5 31.2L30.3 35L38.2 26.8"
          stroke="#34D399"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Top Circuit Node */}
        <circle cx="32" cy="15.5" r="2" fill="#34D399" />
      </svg>

      {showWordmark && (
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="text-base font-extrabold tracking-tight text-white">
              Aegis<span className="text-emerald-400">Exam</span>
            </span>
            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              EIMS
            </span>
          </div>
          {subtitle && <p className="text-[11px] font-medium text-slate-400">{subtitle}</p>}
        </div>
      )}
    </div>
  );
}
