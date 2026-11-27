/** Simple illustrated wearables for the connect flow (not product renders). */
export function DeviceArt({ kind, size = 72, live }: { kind: "band" | "watch" | "strap"; size?: number; live?: boolean }) {
  const glow = live ? "drop-shadow(0 0 10px rgba(255,90,31,.6))" : "none";
  if (kind === "watch") {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden style={{ filter: glow }}>
        <rect x="28" y="2" width="24" height="20" rx="6" fill="var(--card)" stroke="var(--line)" />
        <rect x="28" y="58" width="24" height="20" rx="6" fill="var(--card)" stroke="var(--line)" />
        <circle cx="40" cy="40" r="22" fill="#0b0d12" stroke="var(--ink-3)" strokeWidth="2" />
        <circle cx="40" cy="40" r="17" fill="none" stroke="#ff5a1f" strokeWidth="3" strokeDasharray="70 200" strokeLinecap="round" transform="rotate(-90 40 40)" />
        <path d="M31 41h4l2-4 3 8 2-4h7" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="62" y="36" width="4" height="8" rx="2" fill="var(--ink-3)" />
      </svg>
    );
  }
  if (kind === "strap") {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden style={{ filter: glow }}>
        <path d="M4 44c10-8 22-10 36-10s26 2 36 10" fill="none" stroke="var(--ink-3)" strokeWidth="7" strokeLinecap="round" />
        <rect x="24" y="30" width="32" height="20" rx="10" fill="#0b0d12" stroke="var(--ink-3)" strokeWidth="2" />
        <path d="M31 40h4l2-4 3 8 2-4h7" fill="none" stroke="#ff5a1f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden style={{ filter: glow }}>
      <rect x="30" y="0" width="20" height="80" rx="9" fill="var(--card)" stroke="var(--line)" />
      <rect x="26" y="20" width="28" height="40" rx="12" fill="#0b0d12" stroke="var(--ink-3)" strokeWidth="2" />
      <rect x="31" y="27" width="18" height="26" rx="7" fill="#151a23" />
      <path d="M33 41h3l2-4 3 8 2-4h4" fill="none" stroke="#ff5a1f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
