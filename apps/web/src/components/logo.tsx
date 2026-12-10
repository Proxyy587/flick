import { useId } from "react";

const P = [
  "M34.52 19.04L36.31 9.82A22.6 22.6 0 0 1 54.18 27.69L44.96 29.48A13.2 13.2 0 0 0 34.52 19.04Z",
  "M44.96 34.52L54.18 36.31A22.6 22.6 0 0 1 36.31 54.18L34.52 44.96A13.2 13.2 0 0 0 44.96 34.52Z",
  "M29.48 44.96L27.69 54.18A22.6 22.6 0 0 1 9.82 36.31L19.04 34.52A13.2 13.2 0 0 0 29.48 44.96Z",
  "M19.04 29.48L9.82 27.69A22.6 22.6 0 0 1 27.69 9.82L29.48 19.04A13.2 13.2 0 0 0 19.04 29.48Z",
];

/** Flick mark: the wheel itself. A ring of four petals on a blue tile, one lit. Same artwork as public/logo.svg and the app icon. */
export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} focusable="false" style={{ flex: "none" }}>
      <defs>
        <linearGradient id={`bg${id}`} x1="12" y1="0" x2="52" y2="64" gradientUnits="userSpaceOnUse"><stop stopColor="#5a78ff" /><stop offset="1" stopColor="#2a35d8" /></linearGradient>
        <linearGradient id={`rim${id}`} x1="0" y1="0" x2="0" y2="64" gradientUnits="userSpaceOnUse"><stop stopColor="#fff" stopOpacity=".45" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".2" /></linearGradient>
        <filter id={`sh${id}`} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" floodColor="#0b1260" floodOpacity=".45" /></filter>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#bg${id})`} />
      <rect x=".5" y=".5" width="63" height="63" rx="14.5" fill="none" stroke={`url(#rim${id})`} />
      <g transform="translate(32 32) scale(.84) translate(-32 -32)" strokeLinejoin="round" strokeWidth="2.6">
        <g fill="#fff" stroke="#fff" opacity=".38">{P.slice(1).map((d) => <path key={d} d={d} />)}</g>
        <path d={P[0]} fill="#fff" stroke="#fff" filter={`url(#sh${id})`} />
        <circle cx="32" cy="32" r="4.6" fill="#fff" />
      </g>
    </svg>
  );
}
export const Logo = ({ size = 28 }: { size?: number }) => <LogoMark size={size} title="Flick logo" />;
