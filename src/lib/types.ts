/** Jour ISO : 1 = lundi … 7 = dimanche. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Source = "pattern" | "calendar" | "github" | "manual" | "absence";

/** Règle récurrente, ex. « daily 30 min chaque jour à 9h30 ». */
export interface Pattern {
  id: string;
  label: string;
  days: IsoWeekday[];
  /** Heure de début au format HH:mm. */
  start: string;
  durationMinutes: number;
  /** "fill" adapte la durée au temps restant jusqu'à la cible quotidienne. */
  mode?: "fixed" | "fill";
  enabled: boolean;
  kimaiProjectId?: number;
  kimaiActivityId?: number;
}

/** Complément ponctuel d'une journée, recalculé jusqu'à l'envoi dans Kimai. */
export interface ManualFill {
  id: string;
  date: string;
  start: string;
  label: string;
  /** Durée saisie (minutes). Absente : le complément prend le temps restant du jour. */
  minutes?: number;
}

/** Une entrée proposée pour la semaine, avant envoi à Kimai. */
export interface DraftEntry {
  id: string;
  /** Date locale au format YYYY-MM-DD. */
  date: string;
  start: string;
  durationMinutes: number;
  label: string;
  source: Source;
  kimaiProjectId?: number;
  kimaiActivityId?: number;
  /** Lignes de détail GitHub (commits / reviews) pour la description Kimai. */
  details?: DetailLine[];
}

/** Ligne de détail de la description Kimai, rangée sous « Commits » ou « Reviews ». */
export interface DetailLine {
  section: "Commits" | "Reviews";
  text: string;
}

export interface Settings {
  kimaiUrl: string;
  kimaiToken: string;
  /** Heures cibles par jour travaillé. */
  dailyTargetHours: number;
  workDays: IsoWeekday[];
  /** Adresse secrète au format iCal de Google Agenda. */
  calendarIcsUrl: string;
  /** Ton adresse e-mail dans l'agenda, pour ignorer les réunions refusées. */
  calendarOwnerEmail: string;
  /** Projet et activité Kimai utilisés pour les journées d'absence. */
  absenceProjectId?: number;
  absenceActivityId?: number;
  /** Vrai une fois les valeurs d'absence par défaut appliquées (pour ne pas les réimposer). */
  absenceDefaultsApplied?: boolean;
  /** Token GitHub (lecture seule), stocké en local comme le token Kimai. */
  githubToken?: string;
  /** Apparence : clair, sombre ou celle du système (par défaut). */
  appearance?: "light" | "dark" | "auto";
  /** Projet + activité Kimai par défaut des issues sans projet GitHub. */
  githubDefaultProjectId?: number;
  githubDefaultActivityId?: number;
  /** Envoi Kimai : mettre le détail (issues, réunions) en description. Désactivé : une ligne par projet + activité. */
  kimaiIncludeDetail?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  kimaiUrl: "",
  kimaiToken: "",
  dailyTargetHours: 7.5,
  kimaiIncludeDetail: true,
  workDays: [1, 2, 3, 4, 5],
  calendarIcsUrl: "",
  calendarOwnerEmail: "",
};

/** Tag posé sur chaque entrée créée par l'appli, pour la retrouver dans Kimai. */
export const AUTOFILL_TAG = "autofill";
