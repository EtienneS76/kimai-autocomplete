import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { resolveTheme, THEME_STORAGE_KEY, type Appearance, type Theme } from "../lib/theme";

const systemQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Applique le thème (data-theme sur <html>, barre de titre macOS) et suit le système en mode Auto. */
export function useTheme(appearance: Appearance | undefined): Theme {
  const [systemDark, setSystemDark] = useState(() => systemQuery().matches);

  useEffect(() => {
    const q = systemQuery();
    const onChange = () => setSystemDark(q.matches);
    q.addEventListener("change", onChange);
    return () => q.removeEventListener("change", onChange);
  }, []);

  const theme = resolveTheme(appearance, systemDark);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, appearance ?? "auto");
    } catch {
      /* stockage local indisponible : sans conséquence */
    }
    // Barre de titre de la fenêtre : thème explicite, ou celui du système en Auto.
    void getCurrentWindow()
      .setTheme(appearance === "light" || appearance === "dark" ? appearance : null)
      .catch(() => {});
  }, [theme, appearance]);

  return theme;
}
