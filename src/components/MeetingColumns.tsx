import { useRef, type ReactNode } from "react";
import { formatShortDuration, longDayLabel, minutesToTime, timeToMinutes, toIsoDate } from "../lib/dates";
import type { CalendarEvent } from "../lib/calendar";
import type { CalendarAssignment, CalendarRule } from "../lib/calendarRules";
import { lacksAssignment, toDefineFirst } from "../lib/ordering";

export interface MeetingRow {
  ev: CalendarEvent;
  rule?: CalendarRule;
  /** Affectation de cette réunion seulement (prioritaire sur la règle). */
  assigned?: CalendarAssignment;
  ignoredOnce: boolean;
  ignored: boolean;
  /** Durée retenue (éventuellement imposée par la règle). */
  minutes: number;
}

interface Props {
  /** Jours affichés en colonnes, de gauche à droite (YYYY-MM-DD). */
  days: string[];
  rows: MeetingRow[];
  empty: string;
  /** Destination (pastille projet, bouton « À définir »…) et actions de chaque réunion. */
  children: (row: MeetingRow) => ReactNode;
}

/** Réunions de la semaine : une colonne par jour, de gauche à droite (comme le rapport GitHub). */
export default function MeetingColumns({ days, rows, empty, children }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const today = toIsoDate(new Date());


  if (rows.length === 0) return <p className="hint">{empty}</p>;
  return (
    <div className="meeting-columns" ref={scroller}>
      {days.map((date) => {
        // « À définir » d'abord (sans affectation ni règle complète), puis les autres.
        const { toDefine, rest } = toDefineFirst(
          rows.filter((r) => r.ev.date === date),
          (r) => !r.ignored && lacksAssignment(r.assigned ?? r.rule),
        );
        const dayRows = [...toDefine, ...rest];
        // Les réunions ignorées (affichées grisées) ne comptent pas dans le total.
        const total = dayRows.filter((r) => !r.ignored).reduce((s, r) => s + r.minutes, 0);
        const isToday = date === today;
        return (
          <section key={date} data-day={date} className="meeting-col" aria-current={isToday ? "date" : undefined}>
            <header className="meeting-col-head">
              <strong>{longDayLabel(date)}</strong>
              <span className="meeting-col-total">{total > 0 ? formatShortDuration(total) : ""}</span>
            </header>
            <div className="meeting-col-body">
              {dayRows.length === 0 && <p className="hint small">Aucune réunion</p>}
              {dayRows.map((row, i) => {
                const start = timeToMinutes(row.ev.start);
                const forced = row.minutes !== row.ev.durationMinutes;
                return (
                  <div key={row.ev.id} data-meeting={row.ev.id} className={`meeting-card${row.ignored ? " ignored" : ""}${i === toDefine.length && toDefine.length > 0 ? " group-start" : ""}`}>
                    <div className="meeting-time">
                      {row.ev.start} – {minutesToTime(start + row.ev.durationMinutes)}
                      <span
                        className={`badge${forced ? " forced" : ""}`}
                        title={
                          forced
                            ? `Durée modifiée (réunion : ${formatShortDuration(row.ev.durationMinutes)})`
                            : row.ev.sourceIds && row.ev.sourceIds.length > 1
                              ? `${row.ev.sourceIds.length} créneaux consécutifs fusionnés`
                              : undefined
                        }
                      >
                        {formatShortDuration(row.minutes)}
                      </span>
                    </div>
                    <div className="meeting-title">
                      <span className="meeting-title-text" title={row.ev.title}>
                        {row.ev.title}
                      </span>
                      {row.ignored && <span className="badge muted ignored-tag">Ignorée</span>}
                    </div>
                    {children(row)}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
