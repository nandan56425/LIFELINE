export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="38" height="38" rx="11.5" fill="var(--elevated)" stroke="var(--line-strong)" />
      <path
        d="M6.2 21.2h6.4l3.1-7.6 4.7 14.3 3.2-9.2 2.1 2.5h8.1"
        stroke="var(--accent)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ size = 34 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className="text-[14px] font-extrabold uppercase tracking-[0.22em] text-text">Lifeline</span>
    </div>
  );
}
