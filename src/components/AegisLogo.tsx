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
        viewBox="405 210 108 105"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(16,185,129,0.3)]"
        aria-hidden="true"
      >
        <rect
          x="413"
          y="218"
          width="92"
          height="89"
          rx="18"
          fill="#0F172A"
          stroke="#10B981"
          strokeWidth="4.5"
        />
        <path
          d="M416 298 C424 274, 439 246, 456 223"
          stroke="#34D399"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M426 298 C434 275, 447 250, 462 228"
          stroke="#38BDF8"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M444 226 L494 297"
          stroke="#F8FAFC"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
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
