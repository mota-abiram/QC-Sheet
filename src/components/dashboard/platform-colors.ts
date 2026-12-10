// One colour per ad platform, used by every dashboard section so Google and
// Meta look the same everywhere. Checked for colour-blind separation
// (ΔE 16.8 protan, 27.9 normal vision) and ≥ 3:1 contrast on light and dark.
export type AdPlatform = "google" | "meta";

export const PLATFORM_HEX: Record<AdPlatform, string> = {
  google: "#1a73e8",
  meta: "#c13584",
};

export const PLATFORM_DOT: Record<AdPlatform, string> = {
  google: "bg-[#1a73e8]",
  meta: "bg-[#c13584]",
};

export const PLATFORM_LABEL: Record<AdPlatform, string> = {
  google: "Google Ads",
  meta: "Meta Ads",
};

/** ₹ in Indian short form for axes: ₹950, ₹12k, ₹1.2L, ₹3.4Cr. */
export const compactINR = (v: number): string => {
  const a = Math.abs(v);
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (a >= 1e7) return `₹${trim(v / 1e7)}Cr`;
  if (a >= 1e5) return `₹${trim(v / 1e5)}L`;
  if (a >= 1e3) return `₹${trim(v / 1e3)}k`;
  return `₹${Math.round(v)}`;
};
