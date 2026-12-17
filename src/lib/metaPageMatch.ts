// Suggests which Facebook Page belongs to which client by comparing names. Pure, so it can be
// tested on its own. It only ever suggests: a person confirms every link before it is saved.

export interface MatchClient { id: string; name: string; displayName: string }
export interface MatchPage { pageId: string; name: string }
export type MatchLevel = "strong" | "possible";
export interface PageSuggestion { pageId: string; score: number; level: MatchLevel }

/** Words that say nothing about which business it is. */
const NOISE = new Set(["the", "and", "of", "official", "page", "pvt", "ltd", "llp", "inc", "private", "limited", "india", "ads", "account"]);

export function nameTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // accents
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !NOISE.has(t));
}

/** 0..1. 1 = same words; high when one name's words all appear in the other; else word overlap. */
export function nameScore(a: string, b: string): number {
  const A = nameTokens(a);
  const B = nameTokens(b);
  if (A.length === 0 || B.length === 0) return 0;
  const sa = new Set(A);
  const sb = new Set(B);
  const shared = [...sa].filter((t) => sb.has(t)).length;
  if (shared === 0) return 0;
  if (shared === sa.size && shared === sb.size) return 1;
  const jaccard = shared / (sa.size + sb.size - shared);
  const smaller = Math.min(sa.size, sb.size);
  // One name wholly inside the other ("Amara Deevyashakti" / "Amara Deevyashakti Homes")
  if (shared === smaller) return Math.max(0.85 - 0.05 * (Math.max(sa.size, sb.size) - smaller - 1), 0.7, jaccard);
  return jaccard * 0.8;
}

const STRONG = 0.85;
const POSSIBLE = 0.5;

/**
 * Best Page per client, using each Page at most once (highest scores claim their Page first), so two
 * similarly named clients can't both be handed the same Page. A client with no Page above the
 * "possible" threshold gets no entry.
 */
export function suggestPages(clients: MatchClient[], pages: MatchPage[]): Map<string, PageSuggestion> {
  const pairs: Array<{ clientId: string; pageId: string; score: number }> = [];
  for (const c of clients) {
    for (const p of pages) {
      const score = Math.max(nameScore(c.displayName, p.name), nameScore(c.name, p.name));
      if (score >= POSSIBLE) pairs.push({ clientId: c.id, pageId: p.pageId, score });
    }
  }
  pairs.sort((x, y) => y.score - x.score);

  const out = new Map<string, PageSuggestion>();
  const usedPages = new Set<string>();
  for (const { clientId, pageId, score } of pairs) {
    if (out.has(clientId) || usedPages.has(pageId)) continue;
    out.set(clientId, { pageId, score, level: score >= STRONG ? "strong" : "possible" });
    usedPages.add(pageId);
  }
  return out;
}
