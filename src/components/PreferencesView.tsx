import type { ReactNode } from "react";
import type { Referential } from "../lib/referential";
import type { Settings } from "../lib/types";
import HelpTip from "./HelpTip";
import ProjectActivityPicker from "./ProjectActivityPicker";

interface Props {
  settings: Settings;
  referential: Referential | null;
  onChange: (settings: Settings) => void;
  /** Dans la modale Paramètres : n'afficher que cette catégorie (id de carte). */
  only?: string;
}

/** Préférences liées à Kimai : semaine de travail, absences, projet par défaut des issues sans projet GitHub. */
export default function PreferencesView({ settings, referential, onChange, only }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });

  const card = (id: string, title: string, description: ReactNode, body: ReactNode, help?: string) =>
    only && only !== id ? null : (
    <section id={id} className="settings-card">
      <header className="settings-card-head">
        <h3>
          {title}
          {help && <HelpTip label={`Aide : ${title}`}>{help}</HelpTip>}
        </h3>
      </header>
      <p className="settings-card-desc">{description}</p>
      <div className="settings-card-body">{body}</div>
    </section>
  );

  return (
    <section className="settings settings-page">
      {!only && (
        <>
          <h2>Préférences</h2>
          <p className="hint">Comment remplir tes semaines dans Kimai. Enregistré automatiquement.</p>
        </>
      )}

      <div className="settings-grid">
        {card(
          "prefs-week",
          "Semaine de travail",
          "La cible d'heures à remplir chaque jour travaillé.",
          <label className="field">
            <span className="field-label">Heures cibles par jour</span>
            <div className="input-suffix">
              <input
                type="number"
                min={1}
                max={12}
                step={0.25}
                value={settings.dailyTargetHours}
                onChange={(e) => set({ dailyTargetHours: Number(e.target.value) })}
              />
              <span>h / jour</span>
            </div>
          </label>,
        )}

        {card(
          "prefs-week",
          "Envoi vers Kimai",
          "Chaque jour, le temps d'un même projet + activité est envoyé en une seule entrée. Sans description, Kimai affiche une seule ligne par projet + activité dans sa vue hebdomadaire.",
          <label className="checkbox">
            <input
              type="checkbox"
              checked={!!settings.kimaiIncludeDetail}
              onChange={(e) => set({ kimaiIncludeDetail: e.target.checked })}
            />
            Inclure le détail (issues, réunions) dans la description Kimai
          </label>,
          "Activé, la description range les commits et les reviews du jour (avec les issues liées) sous « Commits » et « Reviews ». Les réunions restent en libellés.",
        )}

        {card(
          "prefs-absences",
          "Absences",
          "Projet et activité Kimai utilisés quand tu coches « Absent » sur un jour : une entrée « Absence » de la durée cible, à 09:00.",
          <ProjectActivityPicker
            referential={referential}
            projectId={settings.absenceProjectId}
            activityId={settings.absenceActivityId}
            onChange={(absenceProjectId, absenceActivityId) => set({ absenceProjectId, absenceActivityId })}
          />,
        )}

        {card(
          "prefs-default-project",
          "Projet par défaut",
          "Projet et activité Kimai utilisés par défaut pour les issues qui ne sont rattachées à aucun projet GitHub.",
          <ProjectActivityPicker
            referential={referential}
            projectId={settings.githubDefaultProjectId}
            activityId={settings.githubDefaultActivityId}
            onChange={(githubDefaultProjectId, githubDefaultActivityId) => set({ githubDefaultProjectId, githubDefaultActivityId })}
          />,
          "Priorité : une issue reliée directement (GitHub → Issues sans projet) garde son choix ; sinon le projet GitHub de l'issue ; sinon ce projet par défaut. Laisse vide pour que ces issues restent « à relier ».",
        )}
      </div>
    </section>
  );
}
