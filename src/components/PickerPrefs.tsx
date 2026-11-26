import { createContext, useContext } from "react";
import type { ProjectGroupFilter } from "../lib/referential";

/** Préférences des sélecteurs projet / activité, partagées par toute l'appli et sauvegardées. */
export interface PickerPrefs {
  favoriteActivities: number[];
  toggleFavoriteActivity: (id: number) => void;
  projectGroupFilter: ProjectGroupFilter;
  setProjectGroupFilter: (f: ProjectGroupFilter) => void;
  /** Client Kimai choisi (null = tous). */
  projectCustomerFilter: number | null;
  setProjectCustomerFilter: (customerId: number | null) => void;
  /** Catégories épinglées en tête de liste. */
  pinnedThemes: string[];
  togglePinnedTheme: (theme: string) => void;
  /** Projets déjà utilisés (patterns, règles, correspondances, absences) : leurs catégories remontent. */
  usedProjectIds: number[];
}

export const PickerPrefsContext = createContext<PickerPrefs>({
  favoriteActivities: [],
  toggleFavoriteActivity: () => {},
  projectGroupFilter: { kind: "all" },
  setProjectGroupFilter: () => {},
  projectCustomerFilter: null,
  setProjectCustomerFilter: () => {},
  pinnedThemes: [],
  togglePinnedTheme: () => {},
  usedProjectIds: [],
});

export const usePickerPrefs = () => useContext(PickerPrefsContext);
