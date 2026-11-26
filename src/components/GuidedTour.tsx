import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GITHUB_TOKEN_URL, GOOGLE_CALENDAR_SETTINGS_URL, KIMAI_API_DOC_URL, TOUR_STEPS, tourNav, type TourStep } from "../lib/onboarding";
import { normalizeKimaiUrl } from "../lib/url";
import NavIcon from "./NavIcon";
import type { Connections } from "./useConnections";

const STEP_LABEL: Record<TourStep, string> = { kimai: "Kimai", github: "GitHub", agenda: "Agenda" };
const STEP_ICON = { kimai: "planning", github: "github", agenda: "agenda" } as const;

const safeOrigin = (url: string) => {
  try {
    return url.trim() ? normalizeKimaiUrl(url) : null;
  } catch {
    return null;
  }
};

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <button type="button" className="link tour-link" onClick={() => void openUrl(href)} title={href}>
      {children} ↗
    </button>
  );
}

/**
 * Visite guidée du premier lancement : Kimai, GitHub puis Agenda. Chaque étape explique où trouver
 * la clé (liens ouverts dans le navigateur) et réutilise les champs des Réglages (`renderFields`).
 */
export default function GuidedTour({
  kimaiUrl,
  connections,
  renderFields,
  onFinish,
}: {
  kimaiUrl: string;
  connections: Connections;
  /** Champs + « Tester la connexion » de la catégorie des Réglages correspondante. */
  renderFields: (step: TourStep) => ReactNode;
  /** Visite terminée ou passée (à mémoriser). */
  onFinish: () => void;
}) {
  const [index, setIndex] = useState(0);
  const step = TOUR_STEPS[index];
  const dialog = useRef<HTMLDivElement>(null);
  const origin = safeOrigin(kimaiUrl);

  useEffect(() => {
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>("input, button.primary")?.focus());
  }, [index]);

  const go = (action: "prev" | "next" | "skip") => {
    const n = tourNav(index, action);
    if (n === "done") onFinish();
    else setIndex(n);
  };
  const done = (s: TourStep) => connections[s].state === "ok";

  return createPortal(
    <div className="modal-overlay picker-overlay">
      <div
        ref={dialog}
        className="modal tour-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onFinish();
            return;
          }
          if (e.key !== "Tab") return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), input")];
          const first = items[0];
          const last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
      >
        <header className="tour-head">
          <img src="/favicon.svg" alt="" width={40} height={40} />
          <div>
            <h2 id="tour-title">Bienvenue sur KimAI AutoComplete</h2>
            <p>Connectons tes sources en 3 étapes. Rien n'est envoyé à Kimai sans ta confirmation.</p>
          </div>
          <button className="icon-button modal-close" aria-label="Fermer le guide" title="Fermer (Échap)" onClick={onFinish}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        <ol className="tour-stepper" aria-label="Étapes">
          {TOUR_STEPS.map((s, i) => (
            <li key={s} className={`${i === index ? "current" : ""}${done(s) ? " done" : ""}`} aria-current={i === index ? "step" : undefined}>
              <button type="button" onClick={() => setIndex(i)}>
                <span className="tour-dot">{done(s) ? "✓" : i + 1}</span>
                {STEP_LABEL[s]}
              </button>
            </li>
          ))}
        </ol>

        <div className="tour-body">
          <h3>
            <NavIcon name={STEP_ICON[step]} />
            {step === "kimai" && "Connecter Kimai"}
            {step === "github" && "Connecter GitHub (lecture seule)"}
            {step === "agenda" && "Connecter Google Agenda"}
          </h3>

          {step === "kimai" && (
            <ol className="tour-howto">
              <li>
                Ouvre ton Kimai{" "}
                {origin ? <Link href={origin}>{origin.replace(/^https?:\/\//, "")}</Link> : "(saisis son adresse ci-dessous)"}.
              </li>
              <li>En haut à droite, clique sur ton avatar → « Mon profil », puis l'onglet « API » (jetons d'accès).</li>
              <li>Crée un jeton, copie-le et colle-le dans « Token API » ci-dessous.</li>
              <li>
                Clique sur « Tester la connexion ». <Link href={KIMAI_API_DOC_URL}>Aide Kimai sur l'API</Link>
              </li>
            </ol>
          )}
          {step === "github" && (
            <ol className="tour-howto">
              <li>
                Crée un token classique : <Link href={GITHUB_TOKEN_URL}>github.com/settings/tokens</Link> (les droits sont
                pré-cochés).
              </li>
              <li>
                Droits nécessaires, en lecture : <code>repo</code> et <code>read:project</code>. L'appli n'écrit jamais sur GitHub.
              </li>
              <li>Colle le token ci-dessous puis teste la connexion.</li>
            </ol>
          )}
          {step === "agenda" && (
            <ol className="tour-howto">
              <li>
                Ouvre les paramètres de Google Agenda : <Link href={GOOGLE_CALENDAR_SETTINGS_URL}>calendar.google.com</Link>.
              </li>
              <li>À gauche, choisis ton agenda → section « Intégrer l'agenda ».</li>
              <li>Copie l'« Adresse secrète au format iCal » et colle-la ci-dessous.</li>
              <li className="tour-warn">Cette adresse est secrète : elle donne accès en lecture à ton agenda. Ne la partage pas.</li>
            </ol>
          )}

          <div className="tour-fields">{renderFields(step)}</div>
        </div>

        <footer className="tour-foot">
          <span className="tour-foot-spacer" />
          {index > 0 && (
            <button type="button" onClick={() => go("prev")}>
              Précédent
            </button>
          )}
          {!done(step) && (
            <button type="button" onClick={() => go("skip")}>
              Passer cette étape
            </button>
          )}
          <button type="button" className="primary" onClick={() => go("next")}>
            {index === TOUR_STEPS.length - 1 ? "Terminer" : "Suivant"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
