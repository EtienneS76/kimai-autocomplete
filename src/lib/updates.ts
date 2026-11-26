/** Dépôt des releases (mise à jour intégrée) : changer ici et dans tauri.conf.json (plugins.updater.endpoints). */
export const RELEASES_REPO = "EtienneS76/kimai-autocomplete";

/** Vérification au démarrage puis toutes les 6 h. */
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

const parts = (v: string) =>
  v
    .replace(/^v/i, "")
    .split(/[.+-]/)
    .slice(0, 3)
    .map((n) => Number.parseInt(n, 10) || 0);

/** `candidate` est-elle plus récente que `current` (x.y.z) ? */
export function isNewer(candidate: string, current: string): boolean {
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/**
 * Version présentée à l'utilisateur : deux chiffres, « v0.N ». En interne (Tauri, Cargo, updater) la version
 * reste du semver à trois composantes « 0.N.0 » ; seul l'affichage est raccourci.
 */
export function formatVersion(version: string): string {
  const [major = "0", minor = "0"] = version.replace(/^v/i, "").split(/[.+-]/);
  return `v${Number(major) || 0}.${Number(minor) || 0}`;
}

/** Libellé du bouton du menu (affiché seulement s'il y a une mise à jour). */
export const updateButtonLabel = (version: string) => `Mettre à jour · ${formatVersion(version)}`;

/** Progression du téléchargement, en pourcentage entier (0 si la taille totale est inconnue). */
export function progressPercent(downloaded: number, total?: number | null): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.round((downloaded / total) * 100));
}

/** Version reportée avec « Plus tard » (mémorisée), pour ne pas réafficher la modale le même jour. */
export interface IgnoredUpdate {
  version: string;
  date: string;
}
export const IGNORED_UPDATE_KEY = "kimai-update-ignored";

/**
 * Faut-il ouvrir automatiquement la modale « Une nouvelle version est disponible » ?
 * Non pendant le guide de démarrage, ni si cette version a déjà été reportée aujourd'hui.
 */
export function shouldAutoShowUpdate(opts: {
  version: string | null;
  ignored: IgnoredUpdate | null;
  today: string;
  tourOpen: boolean;
}): boolean {
  if (!opts.version || opts.tourOpen) return false;
  return !(opts.ignored && opts.ignored.version === opts.version && opts.ignored.date === opts.today);
}
