// Palet resmi OSSYWAY (theme.css §4.1 — 10 token terlock) untuk video Remotion.
export const C = {
  base: "#0B0F17",
  surface: "#131A26",
  border: "#232E42",
  blue: "#2563EB",
  sky: "#38BDF8",
  yellow: "#FACC15",
  amber: "#F59E0B",
  amberLine: "#FBBF24",
  red: "#EF4444",
  text: "#F8FAFC",
  muted: "#94A3B8",
} as const;

export const FONT =
  'Inter, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO =
  'ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace';

/** Latar kanvas: obsidian + glow halus + grid tipis (nuansa peta digital). */
export const pageBackground: React.CSSProperties = {
  backgroundColor: C.base,
  backgroundImage: [
    "radial-gradient(1100px 600px at 15% -10%, rgba(37,99,235,0.28), transparent 60%)",
    "radial-gradient(900px 520px at 95% 110%, rgba(56,189,248,0.16), transparent 60%)",
    "linear-gradient(rgba(35,46,66,0.35) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(35,46,66,0.35) 1px, transparent 1px)",
  ].join(","),
  backgroundSize: "auto, auto, 72px 72px, 72px 72px",
};
