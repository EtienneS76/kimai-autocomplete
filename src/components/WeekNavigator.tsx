import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDays,
  isoWeekNumber,
  monthWeeks,
  startOfWeek,
  toIsoDate,
  weekRangeLabel,
  weekTitle,
  weekdayDates,
} from "../lib/dates";
import Popover from "./Popover";
import { weekStatus, weekSummary, type DayStatus } from "../lib/planning";

const STATUS_LABEL: Record<DayStatus, string> = {
  kimai: "enregistré dans Kimai",
  pending: "renseigné, à envoyer",
  todefine: "à définir",
  partial: "incomplet",
};

interface Props {
  monday: Date;
  onChange: (monday: Date) => void;
  /** Pendant une synchro : on ne change pas de semaine. */
  disabled?: boolean;
  /** État d'un jour (couleurs du calendrier) ; undefined = neutre. */
  dayState?: (isoDate: string) => DayStatus | undefined;
  /** Jour travaillé (les autres restent neutres et ne comptent pas dans l'état de la semaine). */
  isWorkDay?: (isoDate: string) => boolean;
  /** Le calendrier affiche ces dates : l'appelant peut charger leur état (lecture seule). */
  onViewRange?: (from: string, to: string) => void;
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** Lundi → vendredi seulement : le week-end n'est pas affiché, pour gagner de la place. */
const DAYS = ["L", "M", "M", "J", "V"];

/** « < | novembre 2026 – Semaine 48 (du 23 au 29 nov.) ⌄ | > », avec un calendrier pour sauter à une semaine. */
export default function WeekNavigator({ monday, onChange, disabled, dayState, isWorkDay, onViewRange }: Props) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => ({ year: monday.getFullYear(), month: monday.getMonth() }));
  const label = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const current = toIsoDate(startOfWeek(new Date()));
  const selected = toIsoDate(monday);
  const today = toIsoDate(new Date());

  const toggle = () => {
    if (!open) setView({ year: monday.getFullYear(), month: monday.getMonth() });
    setOpen(!open);
  };
  const shiftMonth = (delta: number) =>
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  const weeks = monthWeeks(view.year, view.month);
  const rangeFrom = toIsoDate(weeks[0]);
  const rangeTo = toIsoDate(addDays(weeks[weeks.length - 1], 6));
  useEffect(() => {
    if (open) onViewRange?.(rangeFrom, rangeTo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, rangeFrom, rangeTo]);
  const pick = (m: Date) => {
    onChange(m);
    setOpen(false);
  };

  return (
    <div className="week-nav">
      <button className="week-nav-arrow" disabled={disabled} title="Semaine précédente" aria-label="Semaine précédente" onClick={() => onChange(addDays(monday, -7))}>
        ‹
      </button>
      <button ref={label} className="week-nav-label" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
        <span className="week-nav-title">{weekTitle(monday)}</span>
        <span className="week-nav-range">({weekRangeLabel(monday)})</span>
      </button>
      <button className="week-nav-arrow" disabled={disabled} title="Semaine suivante" aria-label="Semaine suivante" onClick={() => onChange(addDays(monday, 7))}>
        ›
      </button>

      <Popover anchor={label.current} open={open} onClose={close} minWidth={268} maxWidth={288} className="week-cal">
        <div className="week-cal-head">
          <button className="icon-button" aria-label="Mois précédent" onClick={() => shiftMonth(-1)}>
            ‹
          </button>
          <strong>
            {MONTHS[view.month]} {view.year}
          </strong>
          <button className="icon-button" aria-label="Mois suivant" onClick={() => shiftMonth(1)}>
            ›
          </button>
        </div>
        <table className="week-cal-grid">
          <thead>
            <tr>
              <th className="wk">Sem.</th>
              {DAYS.map((d, i) => (
                <th key={i}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((m) => {
              const iso = toIsoDate(m);
              const dates = weekdayDates(m);
              const counted = dates.filter((d) => (isWorkDay ? isWorkDay(d) : true) && d <= today);
              const states = counted.map((d) => dayState?.(d));
              const wk = dayState ? weekStatus(states) : undefined;
              const summary = dayState ? weekSummary(states) : "";
              return (
                <tr
                  key={iso}
                  className={`${iso === selected ? "selected" : ""}${iso === current ? " current" : ""}`}
                  onClick={() => pick(m)}
                  title={`Semaine ${isoWeekNumber(m).week} (${weekRangeLabel(m)})${summary ? `\n${summary}` : ""}`}
                >
                  <td className="wk">
                    <span className="cal-num">{isoWeekNumber(m).week}</span>
                    {wk && <span className={`cal-dot st-${wk}`} aria-label={`Semaine : ${STATUS_LABEL[wk]}`} />}
                  </td>
                  {dates.map((dIso, i) => {
                    const d = addDays(m, i);
                    const st = dayState && (!isWorkDay || isWorkDay(dIso)) ? dayState(dIso) : undefined;
                    return (
                      <td
                        key={i}
                        className={`${d.getMonth() !== view.month ? "out" : ""}${dIso === today ? " today" : ""}`}
                        aria-label={st ? `${d.getDate()} : ${STATUS_LABEL[st]}` : undefined}
                      >
                        <span className="cal-num">{d.getDate()}</span>
                        <span className={`cal-dot${st ? ` st-${st}` : ""}`} aria-hidden />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="week-cal-foot">
          {dayState && (
            <span className="cal-legend" aria-hidden>
              <span><i className="cal-dot st-kimai" />Kimai</span>
              <span><i className="cal-dot st-pending" />Renseigné</span>
              <span><i className="cal-dot st-todefine" />À définir</span>
            </span>
          )}
          <button onClick={() => pick(startOfWeek(new Date()))}>Cette semaine</button>
        </div>
      </Popover>
    </div>
  );
}
