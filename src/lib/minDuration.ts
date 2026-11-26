/** Durée minimale d'affichage d'un chargement (évite le flash d'un overlay très bref). */
export const MIN_LOADING_MS = 400;

/** L'overlay reste-t-il visible ? Oui pendant le chargement, puis jusqu'à `min` ms après son apparition. */
export function overlayVisible(loading: boolean, shownAt: number | null, now: number, min = MIN_LOADING_MS): boolean {
  if (loading) return true;
  return shownAt !== null && now - shownAt < min;
}
