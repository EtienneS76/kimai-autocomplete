import type { ReactNode } from "react";
import { ConnectionPill } from "./ConnectionStatus";
import type { Service } from "./useConnections";

/** En-tête commun des pages : titre, état de la connexion et dernière synchro (hauteur fixe). */
export default function PageHeader({
  title,
  service,
  withName,
  synced,
  children,
}: {
  title: string;
  service?: Service;
  /** « Connecté à Kimai » plutôt que « Connecté » (le titre ne nomme pas le service). */
  withName?: boolean;
  /** « synchronisé à 13:32 ». */
  synced?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <h2>{title}</h2>
      {(service || synced) && (
        <div className="page-status">
          {service && <ConnectionPill service={service} withName={withName} />}
          {synced && <span className="page-synced">{synced}</span>}
        </div>
      )}
      {children}
    </header>
  );
}
