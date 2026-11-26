import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState } from "react";
import { isNewer, UPDATE_CHECK_INTERVAL_MS } from "../lib/updates";

/**
 * Cherche une mise à jour au démarrage puis toutes les 6 h, en silence : hors ligne, dépôt absent (404),
 * dépôt privé ou mode dev → aucune erreur affichée, simplement pas de bouton.
 */
export function useUpdater(): Update | null {
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const u = await check();
        if (!cancelled && u && isNewer(u.version, u.currentVersion)) setUpdate(u);
      } catch {
        /* silencieux : pas de réseau, pas de release, endpoint indisponible */
      }
    };
    void run();
    const t = window.setInterval(() => void run(), UPDATE_CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, []);
  return update;
}
