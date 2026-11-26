/** Préférence d'apparence : clair, sombre, ou celle du système. */
export type Appearance = "light" | "dark" | "auto";
export type Theme = "light" | "dark";

/** Copie locale (lue avant le premier rendu, dans index.html, pour éviter un flash). */
export const THEME_STORAGE_KEY = "kimai-appearance";

export function resolveTheme(pref: Appearance | undefined, systemDark: boolean): Theme {
  if (pref === "light" || pref === "dark") return pref;
  return systemDark ? "dark" : "light";
}

/** Bouton du menu : Auto → Jour → Nuit → Auto. */
export function nextAppearance(current: Appearance | undefined): Appearance {
  return current === "light" ? "dark" : current === "dark" ? "auto" : "light";
}

export const APPEARANCE_LABEL: Record<Appearance, string> = {
  light: "Jour",
  dark: "Nuit",
  auto: "Auto (système)",
};
