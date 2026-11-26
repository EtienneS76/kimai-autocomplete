import type { Settings } from "./types";

export const ONBOARDING_KEY = "kimai-onboarding-done";

/** Visite guidée au premier lancement : aucune connexion renseignée et visite jamais terminée ni passée. */
export function shouldShowTour(settings: Pick<Settings, "kimaiToken" | "githubToken" | "calendarIcsUrl">, done: boolean): boolean {
  if (done) return false;
  return !settings.kimaiToken?.trim() && !settings.githubToken?.trim() && !settings.calendarIcsUrl?.trim();
}

/** Lien de création d'un token GitHub classique, pré-rempli (lecture : repo + read:project). */
export const GITHUB_TOKEN_URL =
  "https://github.com/settings/tokens/new?scopes=repo,read:project&description=KimAI%20AutoComplete";
export const GOOGLE_CALENDAR_SETTINGS_URL = "https://calendar.google.com/calendar/r/settings";
export const KIMAI_API_DOC_URL = "https://www.kimai.org/documentation/rest-api.html";

export const TOUR_STEPS = ["kimai", "github", "agenda"] as const;
export type TourStep = (typeof TOUR_STEPS)[number];

/** Navigation du stepper : précédent / suivant (ou « passer ») ; au-delà de la dernière étape → terminé. */
export function tourNav(index: number, action: "prev" | "next" | "skip"): number | "done" {
  if (action === "prev") return Math.max(0, index - 1);
  return index + 1 >= TOUR_STEPS.length ? "done" : index + 1;
}
