import type { Settings } from "./types";

export type ConnectionService = "kimai" | "github" | "agenda";

/** Le secret de la source est-il enregistré sur cet appareil ? */
export function isConfigured(settings: Settings, service: ConnectionService): boolean {
  if (service === "kimai") return !!settings.kimaiUrl.trim() && !!settings.kimaiToken.trim();
  if (service === "github") return !!settings.githubToken?.trim();
  return !!settings.calendarIcsUrl.trim();
}

/**
 * Déconnexion : retire le secret de la source (token, adresse iCal). Le reste est conservé
 * (URL Kimai, e-mail de l'agenda, règles de tri, correspondances, affectations locales).
 */
export function disconnectSettings(settings: Settings, service: ConnectionService): Settings {
  if (service === "kimai") return { ...settings, kimaiToken: "" };
  if (service === "github") return { ...settings, githubToken: "" };
  return { ...settings, calendarIcsUrl: "" };
}
