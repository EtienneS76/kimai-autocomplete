/** Libellés du bouton de synchronisation : les deux sont rendus (largeur réservée), un seul est visible. */
export function syncButtonLabels(label = "Synchroniser"): { idle: string; busy: string } {
  return { idle: label, busy: "Synchronisation…" };
}
