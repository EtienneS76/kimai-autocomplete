import { useCallback, useMemo, useState } from "react";
import { shouldChainToActivity } from "../lib/planning";
import {
  activitiesForProject,
  filterProjects,
  projectCustomers,
  projectOptions,
  splitActivities,
  splitActivityName,
  normalizeText,
  orderThemes,
  OTHER_THEME,
  type ProjectGroupFilter,
  type Referential,
} from "../lib/referential";
import Combobox, { type ComboItem, type ComboSection } from "./Combobox";
import { usePickerPrefs } from "./PickerPrefs";
import { PinIcon, StarIcon } from "./ToggleIcons";

interface Props {
  referential: Referential | null;
  projectId?: number;
  activityId?: number;
  onChange: (projectId: number | undefined, activityId: number | undefined) => void;
  /** Valeurs héritées (projet par défaut) : affichées en style discret, un choix crée une affectation propre. */
  inherited?: boolean;
  /** Changer cette valeur ouvre la modale « Choisir un projet ». */
  openProjectKey?: number;
  /** Changer cette valeur ouvre la modale « Choisir une activité ». */
  openActivityKey?: number;
  /** Après le choix d'un projet sans activité valable, ouvre directement la modale des activités. */
  chain?: boolean;
}

/** Pas de filtre par préfixe [XXX] : la liste est rangée par thème (RH, Paie…). */
const ALL: ProjectGroupFilter = { kind: "all" };

/** Deux listes avec recherche : projet Kimai (filtrable par client, rangé par thème) puis activité compatible. */
export default function ProjectActivityPicker({
  referential,
  projectId,
  activityId,
  onChange,
  inherited,
  openProjectKey,
  openActivityKey,
  chain,
}: Props) {
  const [chainKey, setChainKey] = useState(0);
  const prefs = usePickerPrefs();
  const options = useMemo(() => (referential ? projectOptions(referential) : []), [referential]);
  const customers = useMemo(() => projectCustomers(options), [options]);
  const activities = useMemo(
    () => (referential ? activitiesForProject(referential, projectId) : []),
    [referential, projectId],
  );

  // Un client mémorisé qui n'existe plus redevient « Tous ».
  const customerId =
    prefs.projectCustomerFilter !== null && customers.some((c) => c.id === prefs.projectCustomerFilter)
      ? prefs.projectCustomerFilter
      : null;
  const filtered = customerId !== null;

  const projectSections = useCallback(
    (query: string): ComboSection[] => {
      const found = filterProjects(options, query, ALL, customerId);
      const used = new Set(
        options.filter((o) => prefs.usedProjectIds.includes(o.id)).map((o) => normalizeText(o.theme)),
      );
      const isPinned = (t: string) => prefs.pinnedThemes.some((p) => normalizeText(p) === normalizeText(t));
      // Les thèmes viennent de tous les projets, pour un ordre stable quelle que soit la recherche.
      const themes = orderThemes(
        options.map((o) => o.theme),
        prefs.pinnedThemes,
        used,
      );
      return themes.map((theme) => {
        const items = found
          .filter((o) => normalizeText(o.theme) === normalizeText(theme))
          .sort((a, b) => a.detail.localeCompare(b.detail, "fr"))
          .map(
            (o): ComboItem => ({
              value: o.id,
              label: o.detail,
              tag: o.group ?? undefined,
              tooltip: o.customer ? `${o.customer} › ${o.name}` : o.name,
            }),
          );
        const pinned = isPinned(theme);
        return {
          key: `t:${theme}`,
          title: theme,
          count: items.length,
          items,
          action:
            theme === OTHER_THEME ? undefined : (
              <button
                type="button"
                className={`pin${pinned ? " on" : ""}`}
                title={pinned ? "Désépingler ce groupe" : "Épingler ce groupe en haut"}
                aria-label={pinned ? `Désépingler ${theme}` : `Épingler ${theme}`}
                aria-pressed={pinned}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => prefs.togglePinnedTheme(theme)}
              >
                <PinIcon filled={pinned} />
              </button>
            ),
        };
      });
    },
    [options, customerId, prefs],
  );

  const activitySections = useCallback(
    (query: string): ComboSection[] => {
      const { favorites, others } = splitActivities(activities, prefs.favoriteActivities, query);
      const toItem = (a: (typeof activities)[number]): ComboItem => {
        const { main, secondary } = splitActivityName(a.name);
        return {
          value: a.id,
          label: main,
          secondary,
          tag: a.project === null ? undefined : "propre au projet",
          tooltip: a.name,
        };
      };
      return [
        { key: "fav", title: "Favoris", count: favorites.length, items: favorites.map(toItem) },
        {
          key: "others",
          title: favorites.length ? "Autres activités" : undefined,
          count: favorites.length ? others.length : undefined,
          separator: favorites.length > 0,
          items: others.map(toItem),
        },
      ];
    },
    [activities, prefs.favoriteActivities],
  );

  if (!referential) return <span className="hint">Synchronise Kimai dans Réglages</span>;

  const project = options.find((o) => o.id === projectId);
  const activity = activities.find((a) => a.id === activityId);
  const projectButtonLabel = project
    ? project.theme === OTHER_THEME
      ? project.detail
      : `${project.theme} : ${project.detail}`
    : undefined;

  const clearFilters = () => {
    prefs.setProjectCustomerFilter(null);
  };

  const filters = (
    <>
      {customers.length > 1 && (
        <div className="segmented" role="radiogroup" aria-label="Client">
          {[{ id: null as number | null, name: "Tous", count: options.length }, ...customers].map((c) => (
            <button
              key={c.id ?? "all"}
              type="button"
              role="radio"
              aria-checked={customerId === c.id}
              className={customerId === c.id ? "on" : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => prefs.setProjectCustomerFilter(c.id)}
            >
              {c.name}
              <span className="count">{c.count}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div className={`picker${inherited ? " inherited" : ""}`}>
      <Combobox
        value={projectId}
        valueLabel={projectButtonLabel}
        placeholder="Projet…"
        modalTitle="Choisir un projet"
        hint={inherited ? "Valeur par défaut (Préférences)" : undefined}
        openKey={openProjectKey}
        modalSize="wide"
        searchPlaceholder="Rechercher un projet ou un client"
        emptyMessage="Aucun projet ne correspond."
        emptyAction={filtered ? { label: "Effacer les filtres", onClick: clearFilters } : undefined}
        filters={filters}
        sections={projectSections}
        onChange={(p) => {
          const stillValid = activitiesForProject(referential, p).some((a) => a.id === activityId);
          const kept = stillValid ? activityId : undefined;
          onChange(p, kept);
          if (chain && shouldChainToActivity(p, kept)) setChainKey((k) => k + 1);
        }}
      />
      <Combobox
        value={activityId}
        valueLabel={activity?.name}
        placeholder={projectId === undefined ? "Choisis d'abord un projet" : "Activité…"}
        searchPlaceholder="Rechercher une activité"
        modalTitle="Choisir une activité"
        hint={inherited ? "Valeur par défaut (Préférences)" : undefined}
        openKey={(openActivityKey ?? 0) + chainKey}
        modalSize="compact"
        disabled={projectId === undefined}
        emptyMessage="Aucune activité ne correspond."
        sections={activitySections}
        trailing={(it) => {
          const fav = prefs.favoriteActivities.includes(it.value);
          return (
            <button
              type="button"
              className={`star${fav ? " on" : ""}`}
              title={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
              aria-label={fav ? "Retirer des favoris" : "Ajouter aux favoris"}
              aria-pressed={fav}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                prefs.toggleFavoriteActivity(it.value);
              }}
            >
              <StarIcon filled={fav} />
            </button>
          );
        }}
        onChange={(a) => onChange(projectId, a)}
      />
    </div>
  );
}
