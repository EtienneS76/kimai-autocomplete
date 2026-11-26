import SyncButton from "./SyncButton";
import WeekNavigator from "./WeekNavigator";

interface Props {
  monday: Date;
  onMonday: (monday: Date) => void;
  loading: boolean;
  disabled?: boolean;
  /** « synchronisé à 11:24 ». */
  syncedLabel?: string;
  onSync: () => void;
  label?: string;
}

/** Barre du haut des onglets Agenda et GitHub : semaine + « Synchroniser » (même hauteur). */
export default function SyncBar({ monday, onMonday, loading, disabled, syncedLabel, onSync, label }: Props) {
  return (
    <div className="sync-bar">
      <WeekNavigator monday={monday} onChange={onMonday} disabled={loading} />
      <SyncButton loading={loading} disabled={disabled} onClick={onSync} label={label} />
      {syncedLabel && !loading && <span className="hint synced">{syncedLabel}</span>}
    </div>
  );
}
