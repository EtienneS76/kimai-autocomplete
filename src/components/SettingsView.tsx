import { useEffect, useState, type ReactNode } from "react";
import { kimaiFromSettings } from "../lib/client";
import type { Referential } from "../lib/referential";
import type { Settings } from "../lib/types";
import HelpTip from "./HelpTip";
import NavIcon from "./NavIcon";
import type { Connection, Connections, Service } from "./useConnections";

interface Props {
  settings: Settings;
  referential: Referential | null;
  onChange: (settings: Settings) => void;
  onReferential: (ref: Referential) => void;
  connections: Connections;
  onRecheck: (service: Service) => void;
  /** Section à mettre en avant (clic sur un état de connexion dans le menu). */
  focus: Service | null;
  onFocused: () => void;
  /** Dans la modale Paramètres : n'afficher que cette catégorie (id de carte). */
  only?: string;
  /** Déconnexion d'une source (suppression du secret et des données en mémoire). */
  onDisconnect?: (service: Service) => void;
}

type SyncState = { status: "idle" | "running" } | { status: "ok" | "error"; message: string };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATE_LABEL = { ok: "Connecté", error: "Échec", unset: "À configurer", checking: "Vérification…" } as const;

export default function SettingsView(props: Props) {
  const { settings, referential, onChange, onReferential, connections, onRecheck, focus, onFocused } = props;
  const [sync, setSync] = useState<SyncState>({ status: "idle" });
  const [highlight, setHighlight] = useState<Service | null>(null);
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const client = kimaiFromSettings(settings);

  // Arrivée depuis le menu : on fait défiler jusqu'à la carte et on la met en avant un instant.
  useEffect(() => {
    if (!focus) return;
    document.getElementById(`settings-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlight(focus);
    onFocused();
    const t = setTimeout(() => setHighlight(null), 1800);
    return () => clearTimeout(t);
  }, [focus, onFocused]);

  const runSync = async () => {
    if (!client) return;
    setSync({ status: "running" });
    try {
      const [customers, projects, activities] = await Promise.all([client.customers(), client.projects(), client.activities()]);
      onReferential({ customers, projects, activities, syncedAt: new Date().toISOString() });
      setSync({
        status: "ok",
        message: `${customers.length} clients, ${projects.length} projets, ${activities.length} activités récupérés.`,
      });
    } catch (e) {
      setSync({ status: "error", message: errorText(e) });
    }
  };

  const card = (service: Service | null, id: string, title: string, description: ReactNode, body: ReactNode) =>
    props.only && props.only !== id ? null : (
    <section id={id} className={`settings-card${service && highlight === service ? " highlight" : ""}`}>
      <header className="settings-card-head">
        <h3>{title}</h3>
        {service && <StatePill c={connections[service]} />}
      </header>
      <p className="settings-card-desc">{description}</p>
      <div className="settings-card-body">{body}</div>
    </section>
  );


  return (
    <section className="settings settings-page">
      {!props.only && (
        <>
          <h2>Réglages</h2>
          <p className="hint">Les modifications sont enregistrées automatiquement, en local sur ce Mac.</p>
        </>
      )}

      <div className="settings-grid">
        {card(
          null,
          "settings-appearance",
          "Apparence",
          "Jour, Nuit, ou Auto pour suivre le réglage de macOS en direct.",
          <AppearancePicker value={settings.appearance ?? "auto"} onChange={(appearance) => set({ appearance })} />,
        )}

        {card(
          "kimai",
          "settings-kimai",
          "Kimai",
          "L'instance où tes heures sont saisies.",
          <>
            <Field label="URL de l'instance">
              <input placeholder="https://time.exemple.com" value={settings.kimaiUrl} onChange={(e) => set({ kimaiUrl: e.target.value })} />
            </Field>
            <SecretConnection
              service="kimai"
              label="Token API"
              help="Kimai → ton profil → API → créer un jeton."
              placeholder="Token API Kimai"
              saved={settings.kimaiToken}
              connection={connections.kimai}
              canConnect={!!settings.kimaiUrl.trim()}
              confirmText="Déconnecter Kimai ? Le token sera supprimé de cet appareil. Tes entrées déjà enregistrées dans Kimai ne sont pas touchées."
              onSave={(v) => set({ kimaiToken: v })}
              onDisconnect={() => props.onDisconnect?.("kimai")}
              onRecheck={() => onRecheck("kimai")}
            />
            <div className="settings-sub">
              <div className="settings-actions">
                <button onClick={runSync} disabled={!client || sync.status === "running"}>
                  {sync.status === "running" ? "Synchronisation…" : "Synchroniser projets et activités"}
                </button>
                {(sync.status === "ok" || sync.status === "error") && <span className={`inline-msg ${sync.status}`}>{sync.message}</span>}
              </div>
              {referential && (
                <p className="hint">
                  Référentiel : {referential.projects.length} projets, {referential.activities.length} activités · synchronisé le{" "}
                  {new Date(referential.syncedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                </p>
              )}
            </div>
          </>,
        )}

        {card(
          "agenda",
          "settings-agenda",
          "Google Agenda",
          "Tes réunions de la semaine, lues via l'adresse secrète iCal (lecture seule).",
          <>
            <SecretConnection
              service="agenda"
              label="Adresse iCal"
              help="Google Agenda → Paramètres → ton agenda → Intégrer l'agenda → « Adresse secrète au format iCal ». Garde-la pour toi : elle donne accès en lecture à ton agenda."
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              saved={settings.calendarIcsUrl}
              connection={connections.agenda}
              confirmText="Déconnecter Google Agenda ? L'adresse iCal secrète sera supprimée de cet appareil. Tes règles de tri et tes affectations de réunions sont conservées ; seule la source est retirée."
              onSave={(v) => set({ calendarIcsUrl: v })}
              onDisconnect={() => props.onDisconnect?.("agenda")}
              onRecheck={() => onRecheck("agenda")}
            />
            <Field label="Ton adresse e-mail dans l'agenda" help="Pour ignorer les réunions que tu as refusées.">
              <input placeholder="prenom.nom@exemple.fr" value={settings.calendarOwnerEmail} onChange={(e) => set({ calendarOwnerEmail: e.target.value })} />
            </Field>
          </>,
        )}

        {card(
          "github",
          "settings-github",
          "GitHub",
          "Ton activité (commits, PR, reviews) pour répartir le temps restant de chaque jour.",
          <>
            <SecretConnection
              service="github"
              label="Token GitHub"
              help="Lecture seule. Classic : scopes repo et read:project. Fine-grained : ton organisation, lecture sur Issues, Pull requests et Projects."
              placeholder="ghp_… ou github_pat_…"
              saved={settings.githubToken ?? ""}
              connection={connections.github}
              confirmText="Déconnecter GitHub ? Le token sera supprimé de cet appareil et l'activité GitHub en mémoire effacée. Tes correspondances et tes entrées déjà envoyées à Kimai ne sont pas touchées."
              onSave={(v) => set({ githubToken: v })}
              onDisconnect={() => props.onDisconnect?.("github")}
              onRecheck={() => onRecheck("github")}
            />
          </>,
        )}

      </div>
    </section>
  );
}

const APPEARANCES = [
  { value: "light", label: "Jour", icon: "sun" },
  { value: "dark", label: "Nuit", icon: "moon" },
  { value: "auto", label: "Auto (système)", short: "Auto", icon: "monitor" },
] as const;

/** Contrôle segmenté à trois options, avec une pastille de sélection qui glisse. */
function AppearancePicker({
  value,
  onChange,
}: {
  value: "light" | "dark" | "auto";
  onChange: (v: "light" | "dark" | "auto") => void;
}) {
  const index = APPEARANCES.findIndex((a) => a.value === value);
  const move = (delta: number) => onChange(APPEARANCES[(index + delta + APPEARANCES.length) % APPEARANCES.length].value);
  return (
    <div
      className="appearance-picker"
      role="radiogroup"
      aria-label="Apparence"
      style={{ ["--index" as string]: index }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          move(1);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      <span className="appearance-thumb" aria-hidden />
      {APPEARANCES.map((a) => (
        <button
          key={a.value}
          role="radio"
          aria-checked={a.value === value}
          tabIndex={a.value === value ? 0 : -1}
          className={a.value === value ? "on" : undefined}
          title={a.value === "auto" ? "Suit le réglage clair / sombre du système" : undefined}
          onClick={() => onChange(a.value)}
        >
          <NavIcon name={a.icon} />
          {"short" in a ? (
            <>
              <span className="label-long">{a.label}</span>
              <span className="label-short">{a.short}</span>
            </>
          ) : (
            a.label
          )}
        </button>
      ))}
    </div>
  );
}

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {help && <HelpTip label={`Aide : ${label}`}>{help}</HelpTip>}
      </span>
      {children}
    </label>
  );
}

/** Champ secret (token, adresse iCal) : masqué par défaut, avec un œil pour l'afficher. */
function SecretInput({ value, placeholder, onChange }: { value: string; placeholder?: string; onChange: (v: string) => void }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="secret-input">
      <input
        type={visible ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="eye"
        title={visible ? "Masquer" : "Afficher"}
        aria-label={visible ? "Masquer" : "Afficher"}
        aria-pressed={visible}
        onClick={(e) => {
          e.preventDefault();
          setVisible(!visible);
        }}
      >
        {visible ? "🙈" : "👁"}
      </button>
    </div>
  );
}

function StatePill({ c }: { c: Connection }) {
  return (
    <span className={`state-pill ${c.state}`} title={c.message}>
      <span className={`dot ${c.state}`} aria-hidden />
      {STATE_LABEL[c.state]}
    </span>
  );
}

/**
 * Secret d'une source avec connexion / déconnexion :
 * - non connecté : champ (brouillon local) + « Se connecter » (enregistre, la connexion est alors testée) ;
 * - connecté : statut, secret masqué (jamais réaffiché), « Tester » et « Déconnexion » avec confirmation.
 */
function SecretConnection(props: {
  service: Service;
  label: string;
  help: string;
  placeholder: string;
  saved: string;
  connection: Connection;
  canConnect?: boolean;
  confirmText: string;
  onSave: (v: string) => void;
  onDisconnect: () => void;
  onRecheck: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [confirming, setConfirming] = useState(false);
  const connected = !!props.saved.trim();
  const c = props.connection;
  if (!connected) {
    return (
      <>
        <Field label={props.label} help={props.help}>
          <SecretInput value={draft} placeholder={props.placeholder} onChange={setDraft} />
        </Field>
        <div className="settings-actions">
          <button
            className="primary"
            disabled={!draft.trim() || props.canConnect === false}
            onClick={() => {
              props.onSave(draft.trim());
              setDraft("");
            }}
          >
            Se connecter
          </button>
          {c.state === "error" && <ConnectionMessage c={c} />}
        </div>
      </>
    );
  }
  return (
    <div className="conn-block">
      <div className="conn-block-row">
        <span className={`dot ${c.state}`} aria-hidden />
        <span className="conn-block-state">
          {c.state === "ok" ? "Connecté" : c.state === "checking" ? "Test en cours…" : c.state === "error" ? "Échec de connexion" : "À configurer"}
        </span>
        <span className="conn-block-secret" aria-label={`${props.label} enregistré`}>
          {props.label} enregistré ••••••••
        </span>
        <span className="conn-block-spacer" />
        <button onClick={props.onRecheck} disabled={c.state === "checking"}>
          Tester
        </button>
        <button className="danger-soft" onClick={() => setConfirming(true)}>
          Déconnexion
        </button>
      </div>
      {c.state !== "checking" && c.message && <ConnectionMessage c={c} />}
      {confirming && (
        <div className="conn-confirm" role="alertdialog" aria-label="Confirmer la déconnexion">
          <p>{props.confirmText}</p>
          <div className="settings-actions">
            <button onClick={() => setConfirming(false)}>Annuler</button>
            <button
              className="danger"
              onClick={() => {
                setConfirming(false);
                props.onDisconnect();
              }}
            >
              Déconnecter
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ConnectionMessage({ c }: { c: Connection }) {
  if (c.state === "checking") return null;
  return <span className={`inline-msg ${c.state === "ok" ? "ok" : c.state === "error" ? "error" : "muted"}`}>{c.message}</span>;
}
