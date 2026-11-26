/** Résultat mis en cache pour une semaine, avec l'heure de synchronisation. */
export interface Cached<T> {
  data: T
  syncedAt: Date
}

// Cache en mémoire (durée de vie de l'appli) : on ne relance pas l'agenda ou GitHub à chaque
// changement d'onglet ; le bouton « Synchroniser » force un nouveau chargement.
const cache = new Map<string, Cached<unknown>>()
const pending = new Map<string, Promise<Cached<unknown>>>()

export function peekCached<T>(key: string): Cached<T> | undefined {
  return cache.get(key) as Cached<T> | undefined
}

export function loadCached<T>(
  key: string,
  load: () => Promise<T>,
  force = false,
): Promise<Cached<T>> {
  const hit = cache.get(key)
  if (hit && !force) return Promise.resolve(hit as Cached<T>)
  const running = pending.get(key)
  if (running && !force) return running as Promise<Cached<T>>
  const p = load()
    .then((data) => {
      const entry = { data, syncedAt: new Date() }
      cache.set(key, entry)
      return entry
    })
    .finally(() => pending.delete(key))
  pending.set(key, p)
  return p
}

export const agendaKey = (
  mondayIso: string,
  s: { calendarIcsUrl: string; calendarOwnerEmail: string },
) =>
  `agenda|${mondayIso}|${s.calendarIcsUrl.length}:${s.calendarIcsUrl.slice(-12)}|${s.calendarOwnerEmail}`

export const githubKey = (mondayIso: string, s: { githubToken?: string }) =>
  `github|${mondayIso}|${s.githubToken ? s.githubToken.length : 0}`

export const syncedLabel = (d: Date) =>
  `Synchronisé à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`

/** Vide le cache d'une source (déconnexion) : rien de ses données ne reste en mémoire. */
export function clearCache(source: 'agenda' | 'github'): void {
  for (const k of [...cache.keys()]) if (k.startsWith(`${source}|`)) cache.delete(k)
  for (const k of [...pending.keys()]) if (k.startsWith(`${source}|`)) pending.delete(k)
}
