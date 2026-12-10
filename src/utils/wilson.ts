/** Wilson score interval for a proportion: better than the normal approximation at small n. */
export function wilson(positive: number, n: number, z = 1.96): [number, number] | null {
  if (n <= 0) return null;
  const p = positive / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}
