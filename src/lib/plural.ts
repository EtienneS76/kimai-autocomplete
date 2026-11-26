/** « 1 issue », « 3 issues », « 0 issue » (en français, 0 et 1 sont au singulier). */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${Math.abs(n) >= 2 ? many : one}`;
}
