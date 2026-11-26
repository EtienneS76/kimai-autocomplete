import { fetch } from "@tauri-apps/plugin-http";
import { parseIcs, type CalendarEvent } from "./calendar";
import type { Settings } from "./types";

/** Accepte aussi les liens webcal:// que propose parfois Google. */
export function normalizeIcsUrl(input: string): string {
  return input.trim().replace(/^webcal:\/\//i, "https://");
}

/** Télécharge l'agenda iCal et renvoie les réunions de la semaine. */
export async function loadCalendarWeek(settings: Settings, monday: Date): Promise<CalendarEvent[]> {
  const url = normalizeIcsUrl(settings.calendarIcsUrl);
  if (!url) return [];
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "text/calendar" } });
  } catch (e) {
    throw new Error(`Impossible de lire l'agenda : ${String(e)}`);
  }
  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? "Agenda introuvable (404) : vérifie l'adresse secrète iCal, elle a peut-être été réinitialisée."
        : `L'agenda a répondu ${res.status}.`,
    );
  }
  const text = await res.text();
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new Error("Le lien ne renvoie pas un fichier iCal : utilise « Adresse secrète au format iCal ».");
  }
  return parseIcs(text, monday, { ownerEmail: settings.calendarOwnerEmail });
}
