import { openUrl } from '@tauri-apps/plugin-opener'
import PageHeader from './PageHeader'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  allocateGithubDetailed,
  bucketIdKey,
  isInProgress,
  overrideKey,
  prefillMapping,
  type AllocatedDay,
  type GithubMapping,
  type IssueOverrides,
} from '../lib/allocation'
import type { CalendarEvent } from '../lib/calendar'
import type { CalendarOverrides, CalendarRule } from '../lib/calendarRules'
import { kimaiFromSettings } from '../lib/client'
import {
  formatShortDuration,
  fromIsoDate,
  isoWeekday,
  longDayLabel,
  toIsoDate,
  weekDates,
} from '../lib/dates'
import {
  collectGithubWeek,
  githubFromSettings,
  issueUrlFromRef,
  issuesByProject,
  SIGNAL_WEIGHT,
  type ProjectIssue,
  type GhSignal,
  type GhSignalKind,
  type GithubWeek,
} from '../lib/github'
import type { KimaiTimesheet } from '../lib/kimai'
import {
  activityLabel,
  projectTheme,
  type Referential,
} from '../lib/referential'
import { weekRange } from '../lib/sync'
import type { ManualFill, Pattern, Settings } from '../lib/types'
import {
  agendaKey,
  githubKey,
  loadCached,
  peekCached,
  syncedLabel,
} from '../lib/weekCache'
import { baseDrafts, busyFrom, githubDays } from '../lib/weekPlan'
import {
  loadGithubSections,
  saveGithubSections,
  type GithubSections,
} from '../lib/storage'
import { sectionOpen, toggledSection } from '../lib/sections'
import { loadCalendarWeek } from '../lib/calendarSource'
import { useScrollEdges } from './useScrollEdges'
import Tooltip from './Tooltip'
import { kimaiDayUrl } from '../lib/url'
import HoverCard from './HoverCard'
import { flashElements } from '../lib/flash'
import { lacksAssignment, toDefineFirst } from '../lib/ordering'
import ContributionsModal from './ContributionsModal'
import {
  contributionCount,
  contributionDetail,
  contributionsLabel,
  mappingTarget,
} from '../lib/contributions'
import {
  kimaiMinutesOn,
  reportDayState,
  colorKey,
  segmentColorKey,
  segmentKey,
  sharePercent,
  weekProjectStats,
} from '../lib/reportStats'
import { usePickerPrefs } from './PickerPrefs'
import { plural } from '../lib/plural'
import ProjectActivityPicker from './ProjectActivityPicker'
import CollapseSection from './CollapseSection'
import HelpTip from './HelpTip'
import LoadingOverlay from './LoadingOverlay'
import SyncBar from './SyncBar'

interface Props {
  /** Paquet GitHub à montrer dans le Rapport (navigation depuis le Planning) ; n change à chaque demande. */
  focus?: { date: string; bucket: string; n: number } | null
  settings: Settings
  referential: Referential | null
  mapping: GithubMapping
  onMapping: (m: GithubMapping) => void
  issueOverrides: IssueOverrides
  onIssueOverrides: (o: IssueOverrides) => void
  patterns: Pattern[]
  manualFills: ManualFill[]
  calendarRules: CalendarRule[]
  ignoredEvents: string[]
  calendarOverrides: CalendarOverrides
  absences: string[]
  monday: Date
  onMonday: (monday: Date) => void
  onOpenSettings: () => void
}

/** Couleur stable d'un projet Kimai (même projet → même couleur), adaptée au thème clair / sombre. */
/** Couleur d'un temps (pastille d'issue) : « à définir » si projet ou activité manque. */
const colorOf = (projectId?: number, activityId?: number) => {
  const k = colorKey(projectId, activityId)
  return k === undefined ? 'var(--p-unset)' : `var(--p${k})`
}
/** Couleur d'un segment de barre (déjà regroupé : pid absent = « à définir »). */
const segmentColor = (key: string) => {
  const k = segmentColorKey(key)
  return k === undefined ? 'var(--p-unset)' : `var(--p${k})`
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))
const issueUrl = issueUrlFromRef
const open = (url: string) => void openUrl(url)

export default function GithubView(props: Props) {
  const {
    settings,
    referential,
    mapping,
    onMapping,
    issueOverrides,
    onIssueOverrides,
    monday,
    onMonday,
    onOpenSettings,
  } = props
  const prefs = usePickerPrefs()
  const [tab, setTab] = useState<'mapping' | 'report'>('report')
  // Arrivée depuis le Planning : onglet Rapport, cartes du paquet concerné surlignées.
  useEffect(() => {
    const f = props.focus
    if (!f) return
    setTab('report')
    flashElements(
      `[data-date="${f.date}"] [data-bucket="${CSS.escape(f.bucket)}"]`,
      40,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.focus?.n])
  /** Sections repliables de Correspondances (état mémorisé ; « Relié par défaut » replié d'office). */
  const [sections, setSections] = useState<GithubSections>({
    projects: true,
    issues: true,
  })
  useEffect(() => {
    void loadGithubSections().then((stored) => stored && setSections(stored))
  }, [])
  const toggleSection = (key: 'projects' | 'issues' | 'byDefault') =>
    setSections((s) => {
      const next = toggledSection(s, key)
      void saveGithubSections(next)
      return next
    })
  const key = githubKey(toIsoDate(monday), settings)
  const [week, setWeek] = useState<GithubWeek | null>(
    () => peekCached<GithubWeek>(key)?.data ?? null,
  )
  const [syncedAt, setSyncedAt] = useState<Date | null>(
    () => peekCached(key)?.syncedAt ?? null,
  )
  const [existing, setExisting] = useState<KimaiTimesheet[]>([])
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const client = githubFromSettings(settings)
  // Déconnexion : plus aucune donnée GitHub affichée (et aucune requête).
  const hasClient = !!client
  useEffect(() => {
    if (!hasClient) {
      setWeek(null)
      setSyncedAt(null)
    }
  }, [hasClient])
  const kimai = useMemo(() => kimaiFromSettings(settings), [settings])
  const dates = useMemo(() => weekDates(monday).map(toIsoDate), [monday])
  // Semaine affichée : une réponse qui arrive pour une autre semaine est ignorée.
  const currentKey = useRef(key)
  currentKey.current = key

  // ——— Chargement (GitHub + ce qui occupe déjà la semaine, pour le rapport) ———
  const analyse = useCallback(
    async (force: boolean) => {
      if (!client) return
      const requested = key
      setLoading(true)
      setError(null)
      const iso = toIsoDate(monday)
      try {
        const [gh, kimaiEntries, agenda] = await Promise.all([
          loadCached(key, () => collectGithubWeek(client, dates), force),
          kimai
            ? loadCached(
                `kimai|${iso}`,
                () =>
                  kimai.timesheets(
                    weekRange(monday).begin,
                    weekRange(monday).end,
                  ),
                force,
              )
                .then((r) => r.data)
                .catch(() => [])
            : Promise.resolve([]),
          settings.calendarIcsUrl.trim()
            ? loadCached(agendaKey(iso, settings), () =>
                loadCalendarWeek(settings, monday),
              )
                .then((r) => r.data)
                .catch(() => [])
            : Promise.resolve([]),
        ])
        if (currentKey.current !== requested) return
        setWeek(gh.data)
        setSyncedAt(gh.syncedAt)
        setExisting(kimaiEntries)
        setEvents(agenda)
        if (referential) {
          const found = [
            ...new Set(
              [...gh.data.issues, ...gh.data.signals]
                .map((x) => x.project)
                .filter((p): p is string => !!p),
            ),
          ]
          const next = prefillMapping(
            mapping,
            found,
            referential,
            prefs.favoriteActivities,
          )
          if (JSON.stringify(next) !== JSON.stringify(mapping)) onMapping(next)
        }
      } catch (e) {
        // Les données déjà affichées pour CETTE semaine sont conservées.
        if (currentKey.current === requested) setError(errorText(e))
      } finally {
        if (currentKey.current === requested) setLoading(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      key,
      dates,
      kimai,
      referential,
      mapping,
      prefs.favoriteActivities,
      settings.calendarIcsUrl,
    ],
  )

  useEffect(() => {
    const hit = peekCached<GithubWeek>(key)
    setWeek(hit?.data ?? null)
    setSyncedAt(hit?.syncedAt ?? null)
    setError(null)
    setLoading(false)
    if (client) void analyse(false) // depuis le cache si déjà chargé
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // ——— Correspondances ———
  const activeValues = useMemo(() => {
    const counts = new Map<string, number>()
    if (!week) return counts
    for (const i of week.issues)
      if (i.project) counts.set(i.project, (counts.get(i.project) ?? 0) + 1)
    for (const s of week.signals)
      if (s.project && !counts.has(s.project)) counts.set(s.project, 0)
    return counts
  }, [week])
  /** Issues de chaque projet GitHub cette semaine (survol de « N issues »). */
  const projectIssues = useMemo(
    () => (week ? issuesByProject(week) : new Map<string, ProjectIssue[]>()),
    [week],
  )
  const isMapped = (m?: {
    kimaiProjectId?: number
    kimaiActivityId?: number
  }) => m?.kimaiProjectId !== undefined && m?.kimaiActivityId !== undefined
  const active = [...activeValues.keys()].sort((a, b) => {
    const d = Number(isMapped(mapping[a])) - Number(isMapped(mapping[b]))
    return d || a.localeCompare(b, 'fr')
  })
  const others = Object.keys(mapping)
    .filter((v) => !activeValues.has(v) && isMapped(mapping[v]))
    .sort((a, b) => a.localeCompare(b, 'fr'))
  const toSort = active.filter((v) => !isMapped(mapping[v])).length
  /** Projet par défaut des issues sans projet GitHub (Préférences). */
  const defaultAssignment = {
    kimaiProjectId: settings.githubDefaultProjectId,
    kimaiActivityId: settings.githubDefaultActivityId,
  }
  const hasDefault = isMapped(defaultAssignment)

  /** Issues (ou PR seules) de la semaine sans valeur « Project » : actives ou « In progress ». */
  const loose = useMemo(() => {
    if (!week) return []
    type Loose = {
      ref: string
      label: string
      signals: number
      kinds: Map<GhSignalKind, number>
      byDay: Map<string, Map<GhSignalKind, number>>
    }
    const byRef = new Map<string, Loose>()
    for (const s of week.signals) {
      if (s.project) continue
      const e = byRef.get(s.ref) ?? {
        ref: s.ref,
        label: s.label,
        signals: 0,
        kinds: new Map(),
        byDay: new Map(),
      }
      e.signals++
      e.kinds.set(s.kind, (e.kinds.get(s.kind) ?? 0) + 1)
      const d = e.byDay.get(s.date) ?? new Map<GhSignalKind, number>()
      d.set(s.kind, (d.get(s.kind) ?? 0) + 1)
      e.byDay.set(s.date, d)
      byRef.set(s.ref, e)
    }
    for (const i of week.issues) {
      if (!i.project && isInProgress(i.status) && !byRef.has(i.key)) {
        byRef.set(i.key, {
          ref: i.key,
          label: `#${i.number} ${i.title}`,
          signals: 0,
          kinds: new Map(),
          byDay: new Map(),
        })
      }
    }
    return [...byRef.values()].sort(
      (a, b) => b.signals - a.signals || a.label.localeCompare(b.label, 'fr'),
    )
  }, [week])
  /** Issue avec une affectation propre (même incomplète) : elle prend le dessus sur le défaut. */
  const ownAssignment = (ref: string) =>
    issueOverrides[ref]?.kimaiProjectId !== undefined
  const looseByDefault = hasDefault
    ? loose.filter((l) => !ownAssignment(l.ref))
    : []
  const looseLinked = loose.filter((l) => isMapped(issueOverrides[l.ref]))
  const looseTodo = loose.filter(
    (l) =>
      !isMapped(issueOverrides[l.ref]) && (ownAssignment(l.ref) || !hasDefault),
  )
  const looseToSort = looseTodo.length
  /** « Relié par défaut » : replié tant que l'utilisateur ne l'a pas ouvert (choix mémorisé). */
  const byDefaultOpen = sectionOpen(sections, 'byDefault')
  const setOverride = (
    ref: string,
    m: { kimaiProjectId?: number; kimaiActivityId?: number } | null,
  ) => {
    const next = { ...issueOverrides }
    if (m) next[ref] = m
    else delete next[ref]
    onIssueOverrides(next)
  }
  /** Valeur « Project » GitHub de chaque issue de la semaine (null = sans projet). */
  const githubProjectOf = useMemo(() => {
    const m = new Map<string, string | null>()
    for (const i of week?.issues ?? []) m.set(i.key, i.project ?? null)
    for (const sig of week?.signals ?? [])
      if (!m.get(sig.ref)) m.set(sig.ref, sig.project ?? null)
    return m
  }, [week])
  /** Modale « Contributions » : issue, et jour de la colonne cliquée (sinon toute la semaine). */
  const [contribFor, setContribFor] = useState<{
    ref: string
    label: string
    date?: string
  } | null>(null)
  /** Élément de Correspondances surligné brièvement (« project:API » ou « issue:owner/repo#12 »). */
  const [flash, setFlash] = useState<string | null>(null)
  const flashTimer = useRef<number | undefined>(undefined)
  /** Clic sur une issue du Rapport : ouvre sa correspondance (projet GitHub, issue sans projet ou par défaut). */
  const goToMapping = (ref: string) => {
    const t = mappingTarget({
      ref,
      githubProject: githubProjectOf.get(ref) ?? null,
      ownAssignment: ownAssignment(ref),
      hasDefault,
    })
    setTab('mapping')
    setSections((s) => {
      const next: GithubSections =
        t.kind === 'project'
          ? { ...s, projects: true }
          : { ...s, issues: true, ...(t.section === 'byDefault' ? { byDefault: true } : {}) }
      void saveGithubSections(next)
      return next
    })
    const key = t.kind === 'project' ? `project:${t.project}` : `issue:${t.ref}`
    setFlash(null)
    window.clearTimeout(flashTimer.current)
    // Attend le montage de l'onglet et l'ouverture des sections, puis défile et surligne.
    const reveal = (tries: number) => {
      const el = document.querySelector<HTMLElement>(
        `[data-flash="${CSS.escape(key)}"]`,
      )
      if (!el || el.getBoundingClientRect().height === 0) {
        if (tries > 0) window.setTimeout(() => reveal(tries - 1), 60)
        return
      }
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      setFlash(key)
      flashTimer.current = window.setTimeout(() => setFlash(null), 2600)
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => window.setTimeout(() => reveal(15), 200)),
    )
  }
  const renderLoose = (
    l: (typeof loose)[number],
    mode: 'todo' | 'linked' | 'default',
  ) => {
    const own = issueOverrides[l.ref]
    const shown = mode === 'default' ? defaultAssignment : own
    return (
      <div
        key={l.ref}
        data-flash={`issue:${l.ref}`}
        className={`map-row issue-grid-row${flash === `issue:${l.ref}` ? ' flash' : ''}`}
      >
        <div className='map-issue map-span'>
          <span className='issue-head'>
            <IssueLabel label={l.label} />
            <ExternalIssueLink refKey={l.ref} />
          </span>
          <span className='map-issue-meta'>
            <Contributions
              counts={l.kinds}
              onOpen={() => setContribFor({ ref: l.ref, label: l.label })}
            />
          </span>
        </div>
        <ProjectActivityPicker
          referential={referential}
          projectId={shown?.kimaiProjectId}
          activityId={shown?.kimaiActivityId}
          inherited={mode === 'default'}
          onChange={(kimaiProjectId, kimaiActivityId) => {
            // Re-choisir la valeur héritée (ou tout vider) garde simplement le défaut.
            const same =
              mode === 'default' &&
              kimaiProjectId === defaultAssignment.kimaiProjectId &&
              kimaiActivityId === defaultAssignment.kimaiActivityId
            setOverride(
              l.ref,
              same || kimaiProjectId === undefined
                ? null
                : { kimaiProjectId, kimaiActivityId },
            )
          }}
        />
        <div className='map-status'>
          {mode === 'default' ? (
            <span
              className='status-text ok'
              title={`Projet par défaut (Préférences) : ${destinationLabel(defaultAssignment.kimaiProjectId, defaultAssignment.kimaiActivityId)}`}
            >
              <span className='status-dot' aria-hidden />
              Relié <span className='by-default'>par défaut</span>
            </span>
          ) : (
            <StateBadge ok={mode === 'linked'} />
          )}
          {mode !== 'default' && hasDefault && own && (
            <button
              type='button'
              className='link back-to-default'
              title={`Revenir au projet par défaut : ${destinationLabel(defaultAssignment.kimaiProjectId, defaultAssignment.kimaiActivityId)}`}
              onClick={() => setOverride(l.ref, null)}
            >
              Revenir au défaut
            </button>
          )}
        </div>
      </div>
    )
  }

  // ——— Rapport ———
  const report = useMemo(() => {
    if (!week) return null
    const { drafts } = baseDrafts({
      monday,
      settings,
      patterns: props.patterns,
      events,
      rules: props.calendarRules,
      ignoredEvents: props.ignoredEvents,
      calendarOverrides: props.calendarOverrides,
      absences: props.absences,
      existing,
      manualFills: props.manualFills,
    })
    return allocateGithubDetailed({
      days: githubDays(monday, settings, props.absences),
      targetMinutes: Math.round(settings.dailyTargetHours * 60),
      busy: busyFrom(existing, drafts),
      signals: week.signals,
      issues: week.issues,
      mapping,
      issueOverrides,
      defaultAssignment: hasDefault ? defaultAssignment : undefined,
      today: toIsoDate(new Date()),
    }).days
  }, [
    week,
    monday,
    settings,
    props.patterns,
    events,
    props.calendarRules,
    props.ignoredEvents,
    props.calendarOverrides,
    props.absences,
    props.manualFills,
    existing,
    mapping,
    issueOverrides,
  ])

  const projectName = (id?: number) => {
    if (id === undefined || !referential) return 'À définir'
    const p = referential.projects.find((x) => x.id === id)
    if (!p) return 'À définir'
    const t = projectTheme(p.name)
    return t.theme === 'Autres' ? t.detail : `${t.theme} : ${t.detail}`
  }
  const weekStats = useMemo(() => weekProjectStats(report ?? []), [report])
  const destinationLabel = (pid?: number, aid?: number) =>
    pid === undefined || aid === undefined || !referential
      ? 'À définir'
      : `${projectName(pid)} · ${activityLabel(referential, aid)}`

  // Rapport : fondu du côté où il reste des jours à faire défiler (la vue s'ouvre sur le premier jour).
  const cardsRef = useRef<HTMLDivElement>(null)
  const edges = useScrollEdges(cardsRef, [tab, report])

  const reportTotal =
    report?.reduce(
      (s, d) => s + d.buckets.reduce((t, b) => t + b.minutes, 0),
      0,
    ) ?? 0
  const reportProjects = new Set(
    report?.flatMap((d) =>
      d.buckets.filter((b) => b.minutes > 0).map((b) => b.kimaiProjectId ?? -1),
    ),
  )

  return (
    <section
      className={`settings github-page${tab === 'report' ? ' report-mode' : ''}`}
    >
      <PageHeader
        title='GitHub'
        service='github'
        synced={syncedAt && !loading ? syncedLabel(syncedAt) : undefined}
      />
      <SyncBar
        monday={monday}
        onMonday={onMonday}
        loading={loading}
        disabled={!client}
        onSync={() => void analyse(true)}
      />
      {!client && (
        <p className='warning'>
          Aucun token GitHub.{' '}
          <button className='link' onClick={onOpenSettings}>
            Configurer dans Réglages
          </button>
        </p>
      )}
      {error && <p className='error'>{error}</p>}

      <LoadingOverlay
        loading={loading}
        empty={!week}
        className='gh-body'
        sources={['kimai', 'github']}
      >
        <div className='tabs' role='tablist'>
          <button
            role='tab'
            aria-selected={tab === 'report'}
            className={tab === 'report' ? 'on' : ''}
            onClick={() => setTab('report')}
          >
            Rapport
          </button>
          <button
            role='tab'
            aria-selected={tab === 'mapping'}
            className={tab === 'mapping' ? 'on' : ''}
            onClick={() => setTab('mapping')}
          >
            Correspondances
          </button>
        </div>

        {tab === 'mapping' && (
          <div className='panel'>
            {!week ? (
              <p className='hint'>
                {loading
                  ? 'Analyse de la semaine…'
                  : 'Synchronise pour lister les projets GitHub de la semaine.'}
              </p>
            ) : (
              <>
                <CollapseSection
                  title='Projets GitHub'
                  open={sectionOpen(sections, 'projects')}
                  onToggle={() => toggleSection('projects')}
                  extra={
                    <HelpTip label="Qu'est-ce qu'un projet GitHub ?">
                      Un projet GitHub = la valeur du champ « Project » d'une
                      issue sur le board (ex. API, Navette). Relie chaque projet
                      GitHub à un projet et une activité Kimai : le temps passé
                      sur ses issues y sera imputé.
                    </HelpTip>
                  }
                  summary={
                    <>
                      {plural(active.length, 'projet', 'projets')} ·{' '}
                      {plural(active.length - toSort, 'relié', 'reliés')}
                      {toSort > 0 && (
                        <span className='warn-text'> · {toSort} à relier</span>
                      )}
                    </>
                  }
                >
                  <MappingList
                    issues={projectIssues}
                    flash={flash}
                    values={active}
                    counts={activeValues}
                    mapping={mapping}
                    referential={referential}
                    isMapped={isMapped}
                    onChange={(v, m) => onMapping({ ...mapping, [v]: m })}
                  />

                  {others.length > 0 && (
                    <details className='collapsible'>
                      <summary>
                        Projets GitHub sans activité cette semaine{' '}
                        <span className='chip-count'>{others.length}</span>
                      </summary>
                      <MappingList
                        issues={projectIssues}
                        flash={flash}
                        values={others}
                        counts={new Map()}
                        mapping={mapping}
                        referential={referential}
                        isMapped={isMapped}
                        onChange={(v, m) => onMapping({ ...mapping, [v]: m })}
                      />
                    </details>
                  )}
                </CollapseSection>

                <CollapseSection
                  title='Issues sans projet'
                  open={sectionOpen(sections, 'issues')}
                  onToggle={() => toggleSection('issues')}
                  summary={
                    <>
                      {plural(loose.length, 'issue', 'issues')}
                      {looseToSort > 0 && (
                        <span className='warn-text'>
                          {' '}
                          · {looseToSort} à relier
                        </span>
                      )}
                      {looseByDefault.length > 0 && (
                        <> · {looseByDefault.length} par défaut</>
                      )}
                    </>
                  }
                >
                  <p className='hint'>
                    Issues de la semaine dont le champ « Project » est vide :
                    choisis directement leur projet et leur activité Kimai.
                  </p>
                  {loose.length === 0 ? (
                    <p className='hint'>
                      Aucune issue sans projet GitHub cette semaine.
                    </p>
                  ) : (
                    <>
                      {(looseTodo.length > 0 || looseLinked.length > 0) && (
                        <div className='map-list map-grid'>
                          <LooseHead />
                          {looseTodo.length > 0 && looseLinked.length > 0 && (
                            <div className='map-subhead'>À relier</div>
                          )}
                          {looseTodo.map((l) => renderLoose(l, 'todo'))}
                          {looseLinked.length > 0 && looseTodo.length > 0 && (
                            <div className='map-subhead'>Reliées</div>
                          )}
                          {looseLinked.map((l) => renderLoose(l, 'linked'))}
                        </div>
                      )}
                      {looseByDefault.length > 0 && (
                        <div className='by-default-section'>
                          <CollapseSection
                            title='Relié par défaut'
                            open={byDefaultOpen}
                            onToggle={() => toggleSection('byDefault')}
                            summary={
                              <span
                                title={`Projet par défaut (Préférences) : ${destinationLabel(defaultAssignment.kimaiProjectId, defaultAssignment.kimaiActivityId)}`}
                              >
                                {plural(
                                  looseByDefault.length,
                                  'issue',
                                  'issues',
                                )}
                              </span>
                            }
                          >
                            <div className='map-list map-grid'>
                              <LooseHead />
                              {looseByDefault.map((l) =>
                                renderLoose(l, 'default'),
                              )}
                            </div>
                          </CollapseSection>
                        </div>
                      )}
                    </>
                  )}
                </CollapseSection>
              </>
            )}
          </div>
        )}

        {tab === 'report' && (
          <div className='panel'>
            {!report ? (
              <p className='hint'>
                {loading
                  ? 'Analyse de la semaine…'
                  : 'Synchronise pour voir la répartition.'}
              </p>
            ) : (
              <>
                <p className='summary'>
                  <strong>{formatShortDuration(reportTotal)}</strong> réparties
                  sur{' '}
                  <strong>
                    {plural(reportProjects.size, 'projet GitHub', 'projets GitHub')}
                  </strong>
                  <span className='summary-legend'>
                    <span className='legend-swatch' aria-hidden />
                    Issue sans projet défini
                  </span>
                </p>
                <div
                  className={`day-cards-wrap${edges.left ? ' fade-left' : ''}${edges.right ? ' fade-right' : ''}`}
                >
                  <div className='day-cards' ref={cardsRef}>
                    {dates
                      .filter((d) =>
                        settings.workDays.includes(isoWeekday(fromIsoDate(d))),
                      )
                      .map((date) => (
                        <DayCard
                          key={date}
                          date={date}
                          absent={props.absences.includes(date)}
                          day={report.find((d) => d.date === date)}
                          signals={week!.signals
                            .filter((s) => s.date === date)
                            .map((s) =>
                              issueOverrides[s.ref]
                                ? { ...s, project: overrideKey(s.ref) }
                                : s,
                            )}
                          destinationLabel={destinationLabel}
                          projectName={projectName}
                          activityName={(aid) =>
                            aid !== undefined && referential
                              ? activityLabel(referential, aid)
                              : ''
                          }
                          weekStats={weekStats}
                          onGoToMapping={goToMapping}
                          kimaiUrl={settings.kimaiUrl.trim() || undefined}
                          kimaiMinutes={kimaiMinutesOn(existing, date)}
                          targetMinutes={Math.round(settings.dailyTargetHours * 60)}
                          onShowContributions={(ref, label, date) =>
                            setContribFor({ ref, label, date })
                          }
                        />
                      ))}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </LoadingOverlay>
      {contribFor && week && (
        <ContributionsModal
          refKey={contribFor.ref}
          label={contribFor.label}
          date={contribFor.date}
          signals={week.signals.filter((sig) => sig.ref === contribFor.ref)}
          onClose={() => setContribFor(null)}
        />
      )}
    </section>
  )
}

/** « 5 commits · 1 PR ouverte · 2 reviews » ; « en cours, sans activité cette semaine » sinon. */

/** « N issues » : au survol, la liste des issues du projet GitHub avec un lien vers chacune. */
function ProjectIssuesCard({
  project,
  issues,
}: {
  project: string
  issues: ProjectIssue[]
}) {
  return (
    <HoverCard
      label={`Issues du projet ${project}`}
      className='issues-count'
      trigger={plural(issues.length, 'issue', 'issues')}
    >
      <div className='hovercard-head'>
        <strong>Issues du projet</strong>
        <span>
          {project} · {plural(issues.length, 'issue', 'issues')} cette semaine
        </span>
      </div>
      <ul className='hovercard-list'>
        {issues.map((i) => (
          <li key={i.ref}>
            <button
              type='button'
              className='hovercard-item'
              title={`Ouvrir sur GitHub : ${i.repo}#${i.number}`}
              onClick={() => open(i.url)}
            >
              <span className='hovercard-num'>#{i.number}</span>
              <span className='hovercard-title'>{i.title}</span>
              <span className='hovercard-ext' aria-hidden>
                ↗
              </span>
            </button>
          </li>
        ))}
      </ul>
    </HoverCard>
  )
}

function LooseHead() {
  return (
    <div className='map-row map-head' aria-hidden>
      <span className='map-span'>Issue</span>
      <span>Projet Kimai</span>
      <span>Activité</span>
      <span className='map-status-head'>Statut</span>
    </div>
  )
}

/** Titre d'issue en texte simple (numéro discret), tronqué sur une ligne. */
function IssueLabel({ label }: { label: string }) {
  const m = /^(#\d+)\s+(.*)$/.exec(label)
  return (
    <span className='issue-label' title={label}>
      {m && <span className='issue-num'>{m[1]}</span>}
      <span className='issue-name'>{m ? m[2] : label}</span>
    </span>
  )
}

/** Petite flèche ↗ : seule voie vers la page web de l'issue (n'active pas le clic de la carte). */
function ExternalIssueLink({ refKey }: { refKey: string }) {
  return (
    <button
      type='button'
      className='ext-link'
      title='Ouvrir l’issue sur GitHub'
      aria-label='Ouvrir l’issue sur GitHub'
      onClick={(e) => {
        e.stopPropagation()
        open(issueUrl(refKey))
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      ↗
    </button>
  )
}

/** « 5 contributions » : ouvre le détail (modale) au clic. */
function Contributions({ counts, onOpen }: { counts: Map<GhSignalKind, number>; onOpen?: () => void }) {
  const n = contributionCount(counts)
  if (n === 0)
    return <span className='contrib muted'>En cours (« In progress »), sans activité</span>
  return (
    <button
      type='button'
      className='contrib link-like'
      title={contributionDetail(counts).map((d) => d.text).join(' · ')}
      onClick={(e) => {
        e.stopPropagation()
        onOpen?.()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {contributionsLabel(n)}
    </button>
  )
}

function StateBadge({ ok }: { ok: boolean }) {
  return (
    <span className={`status-text ${ok ? 'ok' : 'todo'}`}>
      <span className='status-dot' aria-hidden />
      {ok ? 'Relié' : 'À relier'}
    </span>
  )
}

function MappingList(props: {
  flash?: string | null
  issues: Map<string, ProjectIssue[]>
  values: string[]
  counts: Map<string, number>
  mapping: GithubMapping
  referential: Referential | null
  isMapped: (m?: {
    kimaiProjectId?: number
    kimaiActivityId?: number
  }) => boolean
  onChange: (
    value: string,
    m: { kimaiProjectId?: number; kimaiActivityId?: number },
  ) => void
}) {
  if (!props.values.length)
    return <p className='hint'>Aucun projet GitHub cette semaine.</p>
  // Les projets « À relier » viennent d'abord ; un séparateur discret marque le début des reliés.
  const firstMapped = props.values.findIndex((v) => props.isMapped(props.mapping[v]))
  return (
    <div className='map-list map-grid'>
      <div className='map-row map-head' aria-hidden>
        <span>Projet GitHub</span>
        <span className='num'>Issues</span>
        <span>Projet Kimai</span>
        <span>Activité</span>
        <span className='map-status-head'>Statut</span>
      </div>
      {props.values.map((v, i) => (
        <div
          key={v}
          data-flash={`project:${v}`}
          className={`map-row${props.isMapped(props.mapping[v]) ? '' : ' todo'}${props.flash === `project:${v}` ? ' flash' : ''}${i > 0 && i === firstMapped ? ' group-start' : ''}`}
        >
          <span className='map-name' title={v}>
            {v}
          </span>
          <span className='map-count num'>
            {(props.issues.get(v)?.length ?? 0) > 0 ? (
              <ProjectIssuesCard project={v} issues={props.issues.get(v)!} />
            ) : (
              '—'
            )}
          </span>
          <ProjectActivityPicker
            referential={props.referential}
            projectId={props.mapping[v]?.kimaiProjectId}
            activityId={props.mapping[v]?.kimaiActivityId}
            onChange={(kimaiProjectId, kimaiActivityId) =>
              props.onChange(v, { kimaiProjectId, kimaiActivityId })
            }
          />
          <StateBadge ok={props.isMapped(props.mapping[v])} />
        </div>
      ))}
    </div>
  )
}

/** Détail d'un paquet par issue : son temps au prorata de son activité dans le paquet. */
function issueLines(
  bucket: AllocatedDay['buckets'][number],
  signals: GhSignal[],
) {
  const inBucket = signals.filter(
    (s) =>
      s.project === bucket.project || (bucket.project === null && !s.project),
  )
  const byRef = new Map<
    string,
    {
      label: string
      weight: number
      kinds: Map<GhSignalKind, { n: number; url?: string }>
    }
  >()
  for (const s of inBucket) {
    const e = byRef.get(s.ref) ?? {
      label: s.label,
      weight: 0,
      kinds: new Map(),
    }
    e.weight += SIGNAL_WEIGHT[s.kind]
    const k = e.kinds.get(s.kind) ?? { n: 0, url: s.url }
    k.n++
    e.kinds.set(s.kind, k)
    byRef.set(s.ref, e)
  }
  if (byRef.size === 0) {
    // Jour sans signal : issues « In progress » (sans lien connu ici).
    return bucket.labels.map((label) => ({
      label,
      ref: undefined as string | undefined,
      minutes: bucket.minutes / Math.max(1, bucket.labels.length),
      counts: new Map<GhSignalKind, number>(),
    }))
  }
  const total = [...byRef.values()].reduce((t, e) => t + e.weight, 0)
  return [...byRef]
    .sort((a, b) => b[1].weight - a[1].weight)
    .map(([ref, e]) => ({
      label: e.label,
      ref: ref as string | undefined,
      minutes: (bucket.minutes * e.weight) / total,
      counts: new Map([...e.kinds].map(([k, { n }]) => [k, n] as const)),
    }))
}

const roundQuarter = (m: number) => Math.max(15, Math.round(m / 15) * 15)

function DayCard(props: {
  date: string
  absent: boolean
  day?: AllocatedDay
  signals: GhSignal[]
  destinationLabel: (pid?: number, aid?: number) => string
  projectName: (pid?: number) => string
  activityName: (aid?: number) => string
  weekStats: ReturnType<typeof weekProjectStats>
  onGoToMapping: (ref: string) => void
  onShowContributions: (ref: string, label: string, date: string) => void
  /** URL Kimai configurée (lien « Modifier sur Kimai »). */
  kimaiUrl?: string
  /** Minutes réellement enregistrées dans Kimai ce jour-là, et cible du jour. */
  kimaiMinutes: number
  targetMinutes: number
}) {
  const { date, absent, day } = props
  if (day?.future) {
    return (
      <div className={`day-card future${date === toIsoDate(new Date()) ? ' today' : ''}`} data-date={date}>
        <div className='day-card-head'>
          <strong>{longDayLabel(date)}</strong>
          <span className='badge muted'>À venir</span>
        </div>
        <p className='hint small'>Rien n'est proposé pour un jour à venir.</p>
      </div>
    )
  }
  if (absent) {
    return (
      <div className={`day-card absent${date === toIsoDate(new Date()) ? ' today' : ''}`} data-date={date}>
        <div className='day-card-head'>
          <strong>{longDayLabel(date)}</strong>
          <span className='badge muted'>Absent</span>
        </div>
      </div>
    )
  }
  const total = day?.buckets.reduce((s, b) => s + b.minutes, 0) ?? 0
  const byProject = new Map<
    string,
    { pid?: number; minutes: number; buckets: AllocatedDay['buckets'] }
  >()
  for (const b of day?.buckets ?? []) {
    const k = segmentKey(b.kimaiProjectId, b.kimaiActivityId)
    const e = byProject.get(k) ?? { pid: k === 'none' ? undefined : b.kimaiProjectId, minutes: 0, buckets: [] }
    e.minutes += b.minutes
    e.buckets.push(b)
    byProject.set(k, e)
  }
  const dayState = reportDayState(day, absent, props.kimaiMinutes, props.targetMinutes)
  if (dayState === 'kimai' || dayState === 'busy') {
    const inKimai = dayState === 'kimai'
    return (
      <div className={`day-card filled${date === toIsoDate(new Date()) ? ' today' : ''}`} data-date={date}>
        <div className='day-card-head'>
          <strong>{longDayLabel(date)}</strong>
        </div>
        <div className={`day-filled${inKimai ? '' : ' busy'}`}>
          <span className='day-filled-icon' aria-hidden>
            <svg width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
              <path d='M6.5 12.5l3.5 3.5 7.5-8' />
            </svg>
          </span>
          <strong>{inKimai ? 'Renseigné sur Kimai' : 'Journée déjà occupée'}</strong>
          <span className='day-filled-sub'>
            {inKimai
              ? 'Cette journée est déjà complète'
              : 'Patterns, réunions ou absence couvrent la journée : pas de temps GitHub à répartir'}
          </span>
          {inKimai && props.kimaiUrl && (
            <button
              type='button'
              className='day-filled-link'
              onClick={() => open(kimaiDayUrl(props.kimaiUrl!, date))}
            >
              Modifier sur Kimai ↗
            </button>
          )}
        </div>
      </div>
    )
  }
  // « À définir » d'abord, puis le reste (ordre conservé dans chaque groupe).
  const split = toDefineFirst(day?.buckets ?? [], lacksAssignment)
  const orderedBuckets = [...split.toDefine, ...split.rest]
  const sepIndex =
    split.toDefine.length > 0 && split.rest.length > 0 ? split.toDefine.length : -1
  return (
    <div className={`day-card${date === toIsoDate(new Date()) ? ' today' : ''}`} data-date={date}>
      <div className='day-card-head'>
        <strong>{longDayLabel(date)}</strong>
        <span className='hint'>{formatShortDuration(total)}</span>
      </div>
      {total > 0 && (
        <div className='stack-bar' role='group' aria-label={`${formatShortDuration(total)} réparties sur ${plural(byProject.size, 'projet', 'projets')}`}>
          {[...byProject.entries()].map(([k, p]) => {
            const activities = [
              ...new Set(p.buckets.map((b) => props.activityName(b.kimaiActivityId)).filter(Boolean)),
            ]
            const issues = p.buckets
              .flatMap((b) => issueLines(b, props.signals))
              .sort((a, b) => b.minutes - a.minutes)
            const share = sharePercent(p.minutes, total)
            const name = props.projectName(p.pid)
            return (
              <Tooltip
                key={k}
                content={
                  <div className='seg-tip'>
                    <div className='seg-tip-title'>
                      <span className='seg-tip-swatch' style={{ background: segmentColor(k) }} />
                      <span>
                        <strong>{name}</strong>
                        {activities.length > 0 && <span className='seg-tip-sub'>{activities.join(' · ')}</span>}
                      </span>
                    </div>
                    <div className='seg-tip-row'>
                      <strong>{formatShortDuration(p.minutes)}</strong> · {share} % de{' '}
                      {formatShortDuration(total)}
                    </div>
                    <div className='seg-tip-row muted'>
                      Moyenne sur la semaine : {formatShortDuration(props.weekStats.average(k))} / jour travaillé
                      <br />
                      Total semaine : {formatShortDuration(props.weekStats.totals.get(k) ?? 0)}
                    </div>
                    {issues.length > 0 && (
                      <ul className='seg-tip-issues'>
                        {issues.slice(0, 4).map((l, i) => (
                          <li key={i}>
                            <span className='seg-tip-issue'>{l.label || 'Sans issue'}</span>
                            <span>{formatShortDuration(roundQuarter(l.minutes))}</span>
                          </li>
                        ))}
                        {issues.length > 4 && <li className='muted'>+ {plural(issues.length - 4, 'autre', 'autres')}</li>}
                      </ul>
                    )}
                    <div className='seg-tip-legend'>
                      Une couleur = un projet Kimai. Largeur = part du temps de la journée.
                    </div>
                  </div>
                }
              >
                {(t) => (
                  <span
                    {...t}
                    tabIndex={0}
                    className='stack-seg'
                    aria-label={`${name} : ${formatShortDuration(p.minutes)}, ${share} % de la journée`}
                    style={{ flexGrow: p.minutes, background: segmentColor(k) }}
                  />
                )}
              </Tooltip>
            )
          })}
        </div>
      )}
      {day?.noSignal && total > 0 && (
        <p className='hint small'>
          Aucune activité GitHub : issues « In progress », sinon « À définir ».
        </p>
      )}
      <ul className='issue-lines'>
        {orderedBuckets.flatMap((b, bi) =>
          issueLines(b, props.signals).map((l, i) => (
            <li
              key={`${b.project}-${i}`}
              data-bucket={bucketIdKey(b.project)}
              className={`issue-line${l.ref ? ' clickable' : ''}${bi === sepIndex && i === 0 ? ' group-start' : ''}`}
              role={l.ref ? 'button' : undefined}
              tabIndex={l.ref ? 0 : undefined}
              title={l.ref ? 'Voir la correspondance de cette issue' : undefined}
              onClick={() => l.ref && props.onGoToMapping(l.ref)}
              onKeyDown={(e) => {
                if (l.ref && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  props.onGoToMapping(l.ref)
                }
              }}
            >
              <span
                className='dot'
                style={{ background: colorOf(b.kimaiProjectId, b.kimaiActivityId) }}
              />
              <span className='issue-text'>
                <span className='issue-head'>
                  <IssueLabel label={l.label || 'Sans issue'} />
                </span>
                <span
                  className='issue-meta'
                  title={props.destinationLabel(b.kimaiProjectId, b.kimaiActivityId)}
                >
                  {props.destinationLabel(b.kimaiProjectId, b.kimaiActivityId)}
                </span>
                <span className='issue-foot'>
                  <Contributions
                    counts={l.counts}
                    onOpen={l.ref ? () => props.onShowContributions(l.ref!, l.label, date) : undefined}
                  />
                  <span className='issue-foot-right'>
                    <span className='issue-time'>
                      {formatShortDuration(roundQuarter(l.minutes))}
                    </span>
                    {l.ref && <ExternalIssueLink refKey={l.ref} />}
                  </span>
                </span>
              </span>
            </li>
          )),
        )}
      </ul>
    </div>
  )
}
