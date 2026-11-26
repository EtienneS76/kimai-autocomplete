import { useCallback, useEffect, useRef, useState } from "react";
import { kimaiFromSettings } from "../lib/client";
import { loadCalendarWeek } from "../lib/calendarSource";
import { startOfWeek, toIsoDate } from "../lib/dates";
import { githubFromSettings } from "../lib/github";
import { plural } from "../lib/plural";
import type { Settings } from "../lib/types";
import { agendaKey, loadCached } from "../lib/weekCache";
import { loadConnections, saveConnections } from "../lib/storage";

export type Service = "kimai" | "github" | "agenda";
/** ok = vert, error = rouge, unset = orange (à configurer), checking = test en cours. */
export type ConnectionState = "ok" | "error" | "unset" | "checking";
export interface Connection {
  state: ConnectionState;
  message: string;
}
export type Connections = Record<Service, Connection>;

export const SERVICE_LABEL: Record<Service, string> = {
  kimai: "Kimai",
  github: "GitHub",
  agenda: "Agenda",
};

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const initial: Connection = { state: "checking", message: "Test en cours…" };

export async function check(service: Service, settings: Settings): Promise<Connection> {
  try {
    if (service === "kimai") {
      const client = kimaiFromSettings(settings);
      if (!client) return { state: "unset", message: "URL et token Kimai à renseigner." };
      const { user, version } = await client.testConnection();
      return { state: "ok", message: `Connecté en tant que ${user.alias || user.username} (Kimai ${version}).` };
    }
    if (service === "github") {
      const client = githubFromSettings(settings);
      if (!client) return { state: "unset", message: "Token GitHub à renseigner." };
      const { login } = await client.viewer();
      return { state: "ok", message: `Connecté en tant que ${login}.` };
    }
    if (!settings.calendarIcsUrl.trim()) return { state: "unset", message: "Adresse iCal à renseigner." };
    const monday = startOfWeek(new Date());
    const r = await loadCached(agendaKey(toIsoDate(monday), settings), () => loadCalendarWeek(settings, monday), true);
    return { state: "ok", message: `Agenda lu : ${plural(r.data.length, "réunion", "réunions")} cette semaine.` };
  } catch (e) {
    return { state: "error", message: errorText(e) };
  }
}

/** Ce qui, dans les réglages, concerne chaque service (pour ne retester que lui). */
const fingerprint = (s: Settings): Record<Service, string> => ({
  kimai: `${s.kimaiUrl}|${s.kimaiToken.length}:${s.kimaiToken.slice(-4)}`,
  github: `${(s.githubToken ?? "").length}:${(s.githubToken ?? "").slice(-4)}`,
  agenda: `${s.calendarIcsUrl.length}:${s.calendarIcsUrl.slice(-8)}|${s.calendarOwnerEmail}`,
});

/** État des trois connexions, testées au démarrage puis à chaque changement de leurs réglages. */
export function useConnections(settings: Settings | null) {
  const [connections, setConnections] = useState<Connections>({ kimai: initial, github: initial, agenda: initial });
  const last = useRef<Record<Service, string> | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Dernier état connu, affiché tout de suite (puis retesté en arrière-plan au démarrage).
  useEffect(() => {
    void loadConnections().then((stored) => {
      if (!stored) return;
      setConnections((c) => {
        const next = { ...c };
        for (const k of Object.keys(c) as Service[]) {
          if (c[k].state === "checking" && stored[k] && stored[k].state !== "checking") next[k] = stored[k];
        }
        return next;
      });
    });
  }, []);

  const recheck = useCallback(async (service: Service) => {
    const s = settingsRef.current;
    if (!s) return;
    const fp = fingerprint(s)[service];
    setConnections((c) => ({ ...c, [service]: { state: "checking", message: "Test en cours…" } }));
    const result = await check(service, s);
    // Ignore un résultat devenu obsolète (réglages modifiés pendant le test).
    if (settingsRef.current && fingerprint(settingsRef.current)[service] !== fp) return;
    setConnections((c) => {
      const next = { ...c, [service]: result };
      void saveConnections(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!settings) return;
    const fp = fingerprint(settings);
    const changed = (Object.keys(fp) as Service[]).filter((k) => last.current?.[k] !== fp[k]);
    last.current = fp;
    if (!changed.length) return;
    // Petit délai : on ne teste pas à chaque frappe dans un champ.
    const t = setTimeout(() => changed.forEach((k) => void recheck(k)), 700);
    return () => clearTimeout(t);
  }, [settings, recheck]);

  return { connections, recheck };
}
