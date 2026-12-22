const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Ne garde que l'origine de l'URL saisie, pour accepter une adresse collée
 * depuis le navigateur (ex. https://time.exemple.fr/fr/timesheet/ ou …/api).
 * Ajoute https:// si absent, et passe http en https (sauf en local),
 * car Kimai redirige http vers https et le plugin http n'autorise que https.
 */
export function normalizeKimaiUrl(input: string): string {
  const raw = input.trim();
  if (!raw) throw new Error("URL Kimai vide.");
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`URL Kimai invalide : « ${raw} ».`);
  }
  if (url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname)) {
    url.protocol = "https:";
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`URL Kimai invalide : « ${raw} ».`);
  }
  return url.origin;
}

/** Page Kimai de saisie rapide, positionnée sur le jour demandé. */
export function kimaiDayUrl(baseUrl: string, isoDate: string): string {
  return `${normalizeKimaiUrl(baseUrl)}/fr/quick_entry/?date=${isoDate}`;
}

/**
 * Page « Heures de travail hebdomadaires » de Kimai (saisie rapide) pour la semaine du lundi donné :
 * route quick_entry, avec la date de début de semaine dans le chemin. Construite depuis l'URL configurée.
 */
export function kimaiWeekUrl(baseUrl: string, mondayIso: string): string {
  return kimaiDayUrl(baseUrl, mondayIso);
}
