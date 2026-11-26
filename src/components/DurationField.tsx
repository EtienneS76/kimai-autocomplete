import { useEffect, useState } from "react";

interface Props {
  /** Durée imposée (undefined = celle de la réunion). */
  value?: number;
  /** Durée de la réunion Google Agenda concernée, si connue. */
  meetingMinutes?: number;
  onChange: (minutes: number | undefined) => void;
}

/**
 * « Durée : [ 30 ] min ». Le champ affiche la durée imposée, sinon celle de la réunion.
 * Rien n'est stocké tant que la valeur est celle de la réunion (ou vide) : la durée suit alors l'agenda.
 */
export default function DurationField({ value, meetingMinutes, onChange }: Props) {
  const shown = value !== undefined && value > 0 ? value : meetingMinutes;
  const [text, setText] = useState(shown !== undefined ? String(shown) : "");

  // Suit les changements venus de l'extérieur (autre réunion, autre semaine).
  useEffect(() => {
    setText(shown !== undefined ? String(shown) : "");
  }, [shown]);

  const commit = (raw: string) => {
    setText(raw);
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(n) || n <= 0 || n === meetingMinutes) onChange(undefined);
    else onChange(Math.round(n));
  };

  return (
    <label className="duration-field">
      Durée :
      <input
        type="number"
        min={5}
        step={5}
        placeholder="min"
        value={text}
        title={meetingMinutes ? `Durée de la réunion dans l'agenda : ${meetingMinutes} min` : undefined}
        onChange={(e) => commit(e.target.value)}
      />
      min
    </label>
  );
}
