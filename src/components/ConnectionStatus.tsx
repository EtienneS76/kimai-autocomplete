import { createContext, useContext } from "react";
import type { Connections, Service } from "./useConnections";

/** État des connexions + ouverture des Paramètres sur une connexion, partagés par les en-têtes de pages. */
export const ConnectionsContext = createContext<{
  connections: Connections;
  openConnection: (service: Service) => void;
} | null>(null);

const SERVICE_NAME: Record<Service, string> = { kimai: "Kimai", agenda: "Google Agenda", github: "GitHub" };
const SHORT = { ok: "Connecté", error: "Échec de connexion", unset: "À configurer", checking: "Test en cours…" } as const;

/**
 * Pastille d'état d'une connexion : point coloré + libellé court, détail en infobulle.
 * Clic : ouvre les Paramètres sur cette connexion ; « Configurer » si elle n'est pas renseignée.
 */
export function ConnectionPill({ service, withName = false }: { service: Service; withName?: boolean }) {
  const ctx = useContext(ConnectionsContext);
  if (!ctx) return null;
  const c = ctx.connections[service];
  const name = SERVICE_NAME[service];
  const short = c.state === "ok" && withName ? `Connecté à ${name}` : SHORT[c.state];
  const label = `Connexion ${name} : ${SHORT[c.state]}${c.message && c.state !== "checking" ? ` — ${c.message}` : ""}`;
  return (
    <span className="conn-pill-wrap">
      <button
        type="button"
        className={`conn-pill ${c.state}`}
        title={`${label}\nCliquer pour ouvrir les réglages ${name}`}
        aria-label={`${label}. Ouvrir les réglages ${name}`}
        onClick={() => ctx.openConnection(service)}
      >
        <span className={`dot ${c.state}`} aria-hidden />
        {short}
      </button>
      {c.state === "unset" && (
        <button type="button" className="link conn-configure" onClick={() => ctx.openConnection(service)}>
          Configurer
        </button>
      )}
    </span>
  );
}
