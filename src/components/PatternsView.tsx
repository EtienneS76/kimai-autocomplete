import { WEEKDAY_LABELS } from "../lib/dates";
import PageHeader from "./PageHeader";
import type { Referential } from "../lib/referential";
import ProjectActivityPicker from "./ProjectActivityPicker";
import type { IsoWeekday, Pattern } from "../lib/types";

interface Props {
  patterns: Pattern[];
  referential: Referential | null;
  dailyTargetHours: number;
  onChange: (patterns: Pattern[]) => void;
}

/** Les patterns ne portent que sur les jours ouvrés, du lundi au vendredi. */
const WEEKDAYS: IsoWeekday[] = [1, 2, 3, 4, 5];

export default function PatternsView({ patterns, referential, dailyTargetHours, onChange }: Props) {
  const update = (id: string, patch: Partial<Pattern>) =>
    onChange(patterns.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const toggleDay = (p: Pattern, d: IsoWeekday) =>
    update(p.id, {
      days: p.days.includes(d) ? p.days.filter((x) => x !== d) : [...p.days, d].sort(),
    });

  const add = () =>
    onChange([
      ...patterns,
      {
        id: crypto.randomUUID(),
        label: "Nouveau pattern",
        days: [1, 2, 3, 4, 5],
        start: "10:00",
        durationMinutes: 30,
        enabled: true,
      },
    ]);

  return (
    <section>
      <PageHeader title="Patterns" />
      <p className="hint">Créneaux répétés chaque semaine (daily, refinement, rituels…).</p>
      {patterns.length === 0 ? (
        <div className="empty-state">
          <p>
            <strong>Aucun pattern.</strong> Les patterns servent aux créneaux répétés chaque semaine qui
            ne sont pas dans ton agenda.
          </p>
          <button className="primary" onClick={add}>
            + Ajouter un pattern
          </button>
        </div>
      ) : (
      <>
      <div className="table-scroll">
      <table className="patterns">
        <thead>
          <tr>
            <th>Actif</th>
            <th>Libellé</th>
            <th>Jours</th>
            <th>Début</th>
            <th>Durée</th>
            <th>Projet / activité Kimai</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {patterns.map((p) => (
            <tr key={p.id}>
              <td>
                <input
                  type="checkbox"
                  checked={p.enabled}
                  onChange={(e) => update(p.id, { enabled: e.target.checked })}
                />
              </td>
              <td>
                <input value={p.label} onChange={(e) => update(p.id, { label: e.target.value })} />
              </td>
              <td className="days">
                {WEEKDAYS.map((d) => (
                  <button
                    key={d}
                    className={p.days.includes(d) ? "day on" : "day"}
                    onClick={() => toggleDay(p, d)}
                  >
                    {WEEKDAY_LABELS[d]}
                  </button>
                ))}
              </td>
              <td>
                <input
                  type="time"
                  value={p.start}
                  onChange={(e) => update(p.id, { start: e.target.value })}
                />
              </td>
              <td>
                <select
                  value={p.mode ?? "fixed"}
                  onChange={(e) => update(p.id, { mode: e.target.value as Pattern["mode"] })}
                  aria-label={`Mode du pattern ${p.label}`}
                >
                  <option value="fixed">Durée fixe</option>
                  <option value="fill">Temps restant du jour</option>
                </select>
                {p.mode === "fill" ? (
                  <span className="pattern-fill-hint">
                    Jusqu'à {dailyTargetHours.toLocaleString("fr-FR")} h
                  </span>
                ) : (
                  <input
                    className="pattern-duration"
                    type="number"
                    min={5}
                    step={5}
                    value={p.durationMinutes}
                    aria-label={`Durée du pattern ${p.label} en minutes`}
                    onChange={(e) => update(p.id, { durationMinutes: Number(e.target.value) })}
                  />
                )}
              </td>
              <td>
                <ProjectActivityPicker
                  referential={referential}
                  projectId={p.kimaiProjectId}
                  activityId={p.kimaiActivityId}
                  onChange={(kimaiProjectId, kimaiActivityId) =>
                    update(p.id, { kimaiProjectId, kimaiActivityId })
                  }
                />
              </td>
              <td>
                <button
                  className="danger"
                  onClick={() => onChange(patterns.filter((x) => x.id !== p.id))}
                >
                  Supprimer
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <button onClick={add}>+ Ajouter un pattern</button>
      </>
      )}
    </section>
  );
}
