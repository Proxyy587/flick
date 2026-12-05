/** Gizmobit mark: an app tile holding four tidy document tiles, one lifted. Uses the accent token, falls back to the brand blue. */
const docs = [[11, 11], [35, 11], [11, 35], [35, 35]] as const;

export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" style={{ flex: "none" }}>
      <rect width="64" height="64" rx="15" fill="var(--accent, #2b50f5)" />
      <rect width="64" height="64" rx="15" fill="none" stroke="#fff" strokeOpacity="0.18" strokeWidth="1" />
      {docs.map(([x, y], i) => i === 1
        ? <g key={i}><rect x={x} y={y + 2} width="18" height="18" rx="5" fill="#000" opacity="0.22" /><rect x={x} y={y - 1} width="18" height="18" rx="5" fill="#fff" /></g>
        : <rect key={i} x={x} y={y} width="18" height="18" rx="5" fill="#fff" opacity="0.5" />)}
    </svg>
  );
}
export const Logo = ({ size = 28 }: { size?: number }) => <LogoMark size={size} title="Gizmobit logo" />;
