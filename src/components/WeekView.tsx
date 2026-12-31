import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PageHeader from './PageHeader'
import { openUrl } from '@tauri-apps/plugin-opener'
import { kimaiDayUrl, kimaiWeekUrl } from '../lib/url'
import SendReviewModal, { type SendResult } from './SendReviewModal'
import { buildSendBatch, detailLinesText, fragmentGroups, fragmentedInKimai, mergedFragment, overDailyLimit } from '../lib/sendBatch'
import { kimaiFromSettings } from '../lib/client'
import {
  formatDuration,
  formatShortDuration,
  fromIsoDate,
  longDayLabel,
  minutesToTime,
  isoWeekday,
  timeToMinutes,
  toIsoDate,
  weekDates,
} from '../lib/dates'
import type { CalendarEvent } from '../lib/calendar'
import { applyAbsences } from '../lib/absences'
import { agendaKey, githubKey, loadCached, syncedLabel } from '../lib/weekCache'
import WeekNavigator from './WeekNavigator'
import LoadingOverlay from './LoadingOverlay'
import SyncButton from './SyncButton'
import {
  allocateGithubDetailed,
  type GithubMapping,
  type IssueOverrides,
} from '../lib/allocation'
import {
  applyEntryOverrides,
  assignmentTarget,
  isDayComplete,
  dayStatus,
  type DayStatus,
  dayVeil,
  isDayChecked,
  toggleAllDays,
  type SendChoices,
  planForDays,
  sendableDays,
  hideSources,
  type SourceFilter,
  filterDayCards,
  toggleDayFilter,
  type DayFilter,
  missingFields,
  dayMeter,
  editableInPlanning,
  fillAssignmentId,
  planNavigation,
  type EntryOverrides,
  type Missing,
  type PlanNavigation,
} from '../lib/planning'
import ProjectActivityPicker from './ProjectActivityPicker'
import MenuButton from './MenuButton'
import SourceIcon, {
  SOURCE_LABEL,
  WarningIcon,
  type PlanSource,
} from './SourceIcon'
import type { DraftEntry, ManualFill } from '../lib/types'
import { busyFrom, githubDays } from '../lib/weekPlan'
import {
  collectGithubWeek,
  githubFromSettings,
  type GithubWeek,
} from '../lib/github'
import {
  calendarDrafts,
  eventIdFromDraftId,
  type CalendarOverrides,
  type CalendarRule,
} from '../lib/calendarRules'
import { loadCalendarWeek } from '../lib/calendarSource'
import type { KimaiTimesheet } from '../lib/kimai'
import { expandFills, expandPatterns } from '../lib/patterns'
import {
  activityLabel,
  projectLabel,
  type Referential,
} from '../lib/referential'
import { planWeek, splitKimaiDate, weekRange } from '../lib/sync'
import type { Pattern, Settings } from '../lib/types'

/** Boutons de masquage des sources (barre de semaine). */
const SOURCE_TOGGLES: { filter: SourceFilter; icon: PlanSource; label: string }[] = [
  { filter: 'github', icon: 'github', label: 'GitHub' },
  { filter: 'calendar', icon: 'calendar', label: 'Agenda' },
  { filter: 'pattern', icon: 'pattern', label: 'Patterns' },
  { filter: 'kimai', icon: 'kimai', label: 'Kimai' },
]
const HIDDEN_SOURCES_KEY = 'kimai-recap-hidden-sources'
const MISSING_LABEL: Record<Missing, string> = {
  project: 'Projet manquant',
  activity: 'Activité manquante',
}

interface Props {
  settings: Settings
  patterns: Pattern[]
  referential: Referential | null
  calendarRules: CalendarRule[]
  /** Réunions ignorées au cas par cas (ids uid@début). */
  ignoredEvents: string[]
  onIgnoredEvents: (ids: string[]) => void
  /** Journées d'absence (YYYY-MM-DD). */
  absences: string[]
  onAbsences: (dates: string[]) => void
  githubMapping: GithubMapping
  issueOverrides: IssueOverrides
  onIssueOverrides: (o: IssueOverrides) => void
  onGithubMapping: (m: GithubMapping) => void
  calendarOverrides: CalendarOverrides
  onCalendarOverrides: (o: CalendarOverrides) => void
  /** Projets / activités choisis directement dans le Planning. */
  entryOverrides: EntryOverrides
  onEntryOverrides: (o: EntryOverrides) => void
  manualFills: ManualFill[]
  onManualFills: (fills: ManualFill[]) => void
  /** Ouvre la page source d'une entrée GitHub / Agenda (le Planning est un récap). */
  onNavigate: (t: PlanNavigation) => void
  /** Jours cochés / décochés pour l'envoi, pour la semaine affichée (mémorisés). */
  sendChoices: SendChoices
  onSendChoices: (c: SendChoices) => void
  monday: Date
  onMonday: (monday: Date) => void
}

/** Une carte du Planning : entrée du brouillon ou entrée déjà présente dans Kimai. */
interface Card {
  key: string
  date: string
  start: string
  minutes: number
  title: string
  source: PlanSource
  projectId?: number
  activityId?: number
  /** Entrée du brouillon (absente pour une entrée déjà dans Kimai). */
  draft?: DraftEntry
  missing: Missing[]
  /** Réunion d'agenda à l'origine de l'entrée, le cas échéant. */
  calendarEventId?: string
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export default function WeekView({
  settings,
  patterns,
  referential,
  calendarRules,
  ignoredEvents,
  onIgnoredEvents,
  absences,
  onAbsences,
  githubMapping,
  issueOverrides,
  onIssueOverrides,
  onGithubMapping,
  calendarOverrides,
  onCalendarOverrides,
  entryOverrides,
  onEntryOverrides,
  manualFills,
  onManualFills,
  onNavigate,
  sendChoices,
  onSendChoices,
  monday,
  onMonday: setMonday,
}: Props) {
  const [existing, setExisting] = useState<KimaiTimesheet[]>([])
  const [descOverrides, setDescOverrides] = useState<Record<string, string>>({})
  const [removedKeys, setRemovedKeys] = useState<string[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [calendarError, setCalendarError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  /** Dernière synchronisation réussie avec Kimai (cette session). */
  const [syncedAt, setSyncedAt] = useState<Date | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [results, setResults] = useState<SendResult[] | null>(null)
  const lastRequest = useRef(0)
  /** Semaine dont les données sont affichées (pour ne jamais montrer celles d'une autre semaine). */
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null)
  const [github, setGithub] = useState<GithubWeek | null>(null)
  const [githubError, setGithubError] = useState<string | null>(null)

  const client = useMemo(() => kimaiFromSettings(settings), [settings])
  const ghClient = useMemo(() => githubFromSettings(settings), [settings])
  const days = weekDates(monday).filter((d) =>
    settings.workDays.includes(isoWeekday(d)),
  )
  const patternDrafts = useMemo(
    () => expandPatterns(patterns, monday, settings.workDays),
    [patterns, monday, settings.workDays],
  )
  const calendar = useMemo(
    () =>
      calendarDrafts(
        events,
        calendarRules,
        patternDrafts,
        settings.workDays,
        ignoredEvents,
        calendarOverrides,
      ),
    [
      events,
      calendarRules,
      patternDrafts,
      settings.workDays,
      ignoredEvents,
      calendarOverrides,
    ],
  )
  const weekIsoDates = useMemo(() => weekDates(monday).map(toIsoDate), [monday])
  const drafts = useMemo(
    () =>
      applyAbsences(
        [...patternDrafts, ...calendar.drafts].sort((a, b) =>
          (a.date + a.start).localeCompare(b.date + b.start),
        ),
        absences,
        settings,
        weekIsoDates,
      ),
    [patternDrafts, calendar.drafts, absences, settings, weekIsoDates],
  )
  const fillDrafts = useMemo(
    () =>
      expandFills(
        patterns,
        manualFills,
        monday,
        settings.workDays,
        Math.round(settings.dailyTargetHours * 60),
        busyFrom(existing, drafts),
        absences,
      ),
    [patterns, manualFills, monday, settings, existing, drafts, absences],
  )
  const draftsWithFills = useMemo(
    () =>
      [...drafts, ...fillDrafts].sort((a, b) =>
        (a.date + a.start).localeCompare(b.date + b.start),
      ),
    [drafts, fillDrafts],
  )
  const toggleAbsence = (date: string) =>
    onAbsences(
      absences.includes(date)
        ? absences.filter((d) => d !== date)
        : [...absences, date].sort(),
    )
  // GitHub : le temps restant de chaque jour ouvré non absent, réparti selon l'activité.
  const githubAlloc = useMemo(() => {
    if (!github) return { drafts: [] as DraftEntry[], days: [] }
    return allocateGithubDetailed({
      days: githubDays(monday, settings, absences),
      targetMinutes: Math.round(settings.dailyTargetHours * 60),
      busy: busyFrom(existing, draftsWithFills),
      signals: github.signals,
      issues: github.issues,
      mapping: githubMapping,
      issueOverrides,
      defaultAssignment:
        settings.githubDefaultProjectId !== undefined &&
        settings.githubDefaultActivityId !== undefined
          ? {
              kimaiProjectId: settings.githubDefaultProjectId,
              kimaiActivityId: settings.githubDefaultActivityId,
            }
          : undefined,
      today: toIsoDate(new Date()),
    })
  }, [
    github,
    existing,
    draftsWithFills,
    monday,
    settings,
    absences,
    githubMapping,
    issueOverrides,
  ])
  const githubDrafts = githubAlloc.drafts
  /** Détail GitHub de chaque jour : rattaché aux compléments du jour, même si GitHub n'a plus de temps à placer. */
  const githubLinesByDay = useMemo(
    () => new Map(githubAlloc.days.map((d) => [d.date, d.lines])),
    [githubAlloc],
  )
  /** Entrées Kimai déjà saisies (projet + activité par défaut) à compléter avec les PRs / commentaires du jour. Jamais une description non vide. */
  const commentUpdates = (() => {
    const seen = new Set<string>()
    const out: { id: number; date: string; description: string }[] = []
    for (const t of existing) {
      const { date } = splitKimaiDate(t.begin)
      if (
        t.project !== settings.githubDefaultProjectId ||
        t.activity !== settings.githubDefaultActivityId ||
        seen.has(date) ||
        (t.description ?? '').trim() !== ''
      )
        continue
      const description = detailLinesText(githubLinesByDay.get(date) ?? []).slice(0, 500)
      if (!description) continue
      seen.add(date)
      out.push({ id: t.id, date, description })
    }
    return out
  })()
  const allDrafts = useMemo(
    () =>
      applyEntryOverrides(
        [...draftsWithFills, ...githubDrafts].map((d) => {
          if (d.source !== 'manual') return d
          const withLines = d.details ? d : { ...d, details: githubLinesByDay.get(d.date) }
          return withLines.kimaiProjectId === undefined &&
            settings.githubDefaultProjectId !== undefined &&
            settings.githubDefaultActivityId !== undefined
            ? {
                ...withLines,
                kimaiProjectId: settings.githubDefaultProjectId,
                kimaiActivityId: settings.githubDefaultActivityId,
              }
            : withLines
        }),
        entryOverrides,
      ).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
    [draftsWithFills, githubDrafts, githubLinesByDay, entryOverrides, settings],
  )
  const plan = useMemo(
    () => planWeek(allDrafts, existing),
    [allDrafts, existing],
  )
  /** Jours à envoyer : un jour envoyable est coché sauf choix contraire (mémorisé par semaine dans App). */
  const daysToSend = sendableDays(plan)
  const checkedDays = daysToSend.filter((d) => isDayChecked(d, daysToSend, sendChoices))
  const excludedDays = daysToSend.filter((d) => !checkedDays.includes(d))
  /** Plan restreint aux jours cochés : c'est lui qui est récapitulé et envoyé. */
  const planToSend = planForDays(plan, excludedDays)
  const rawBatch = buildSendBatch(
    planToSend.filter((p) => p.status === 'to_send' || p.status === 'already_in_kimai'),
    { includeDetail: !!settings.kimaiIncludeDetail, existing },
  ).filter((b) => !removedKeys.includes(b.key))
  /** Ce qui sera réellement envoyé : descriptions modifiées dans le récapitulatif, par entrée. */
  const batch = rawBatch.map((b) =>
    descOverrides[b.key] === undefined
      ? b
      : { ...b, payload: { ...b.payload, description: descOverrides[b.key] } },
  )
  /** Jours dont le total (déjà dans Kimai + ce qui sera créé) dépasserait la cible quotidienne. */
  const dailyLimit = settings.dailyTargetHours * 60
  const overLimit = overDailyLimit(batch, existing, dailyLimit)
  const toggleSendDay = (date: string) =>
    onSendChoices({ ...sendChoices, [date]: !isDayChecked(date, daysToSend, sendChoices) })
  const allDaysBox = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (allDaysBox.current)
      allDaysBox.current.indeterminate =
        checkedDays.length > 0 && checkedDays.length < daysToSend.length
  })

  /** Recharge Kimai ; l'agenda et GitHub viennent du cache sauf si `force` (bouton Rafraîchir). */
  const reload = useCallback(
    async (force = false) => {
      // Chaque chargement a un numéro : seul le dernier (celui de la semaine affichée) est appliqué.
      const request = ++lastRequest.current
      const mondayIso = toIsoDate(monday)
      setLoading(true)
      const errors: { kimai?: string; agenda?: string; github?: string } = {}
      const [kimaiEntries, agendaEvents, githubWeek] = await Promise.all([
        client
          ? client
              .timesheets(weekRange(monday).begin, weekRange(monday).end)
              .catch((e) => {
                errors.kimai = errorText(e)
                return [] as KimaiTimesheet[]
              })
          : Promise.resolve([] as KimaiTimesheet[]),
        settings.calendarIcsUrl.trim()
          ? loadCached(
              agendaKey(mondayIso, settings),
              () => loadCalendarWeek(settings, monday),
              force,
            )
              .then((r) => r.data)
              .catch((e) => {
                errors.agenda = errorText(e)
                return [] as CalendarEvent[]
              })
          : Promise.resolve([] as CalendarEvent[]),
        ghClient
          ? loadCached(
              githubKey(mondayIso, settings),
              () =>
                collectGithubWeek(ghClient, weekDates(monday).map(toIsoDate)),
              force,
            )
              .then((r) => r.data as GithubWeek | null)
              .catch((e) => {
                errors.github = errorText(e)
                return null
              })
          : Promise.resolve(null),
      ])
      if (request !== lastRequest.current) return // une autre semaine a été demandée entre-temps
      setExisting(kimaiEntries)
      setEvents(agendaEvents)
      setGithub(githubWeek)
      setLoadError(errors.kimai ?? null)
      // Heure de synchro mise à jour seulement si Kimai a répondu sans erreur.
      if (client && !errors.kimai) setSyncedAt(new Date())
      setCalendarError(errors.agenda ?? null)
      setGithubError(errors.github ?? null)
      setLoadedWeek(mondayIso)
      setLoading(false)
    },
    [client, ghClient, monday, settings],
  )

  useEffect(() => {
    setResults(null)
    setReviewOpen(false)
    void reload()
  }, [reload])

  const labelFor = (projectId?: number, activityId?: number) =>
    referential
      ? [
          projectLabel(referential, projectId),
          activityLabel(referential, activityId),
        ]
          .filter(Boolean)
          .join(' · ')
      : ''

  const cards: Card[] = [
    ...existing.map((t): Card => {
      const { date, start } = splitKimaiDate(t.begin)
      return {
        key: `kimai:${t.id}`,
        date,
        start,
        minutes: Math.round((t.duration ?? 0) / 60),
        title:
          t.description || labelFor(t.project, t.activity) || 'Entrée Kimai',
        source: 'kimai',
        projectId: t.project,
        activityId: t.activity,
        missing: [],
      }
    }),
    ...plan
      .filter((p) => p.status !== 'already_in_kimai')
      .map(
        (p): Card => ({
          key: p.entry.id,
          date: p.entry.date,
          start: p.entry.start,
          minutes: p.entry.durationMinutes,
          title: p.entry.label,
          source: p.entry.source,
          projectId: p.entry.kimaiProjectId,
          activityId: p.entry.kimaiActivityId,
          draft: p.entry,
          missing: p.status === 'unmapped' ? missingFields(p.entry) : [],
          calendarEventId:
            p.entry.source === 'calendar'
              ? eventIdFromDraftId(p.entry.id)
              : undefined,
        }),
      ),
  ].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))

  const targetMin = settings.dailyTargetHours * 60
  const today = toIsoDate(new Date())

  /** Range un choix de projet / activité au bon endroit selon l'origine de l'entrée. */
  const assign = (
    draft: DraftEntry,
    kimaiProjectId?: number,
    kimaiActivityId?: number,
  ) => {
    const t = assignmentTarget(draft)
    const value = { kimaiProjectId, kimaiActivityId }
    if (t.kind === 'calendar') {
      onCalendarOverrides({
        ...calendarOverrides,
        [t.eventId]: { ...calendarOverrides[t.eventId], ...value },
      })
    } else if (t.kind === 'github-project') {
      onGithubMapping({ ...githubMapping, [t.project]: value })
    } else if (t.kind === 'issue') {
      onIssueOverrides({ ...issueOverrides, [t.ref]: value })
    } else {
      const next = { ...entryOverrides }
      if (kimaiProjectId === undefined) delete next[t.id]
      else next[t.id] = value
      onEntryOverrides(next)
    }
  }

  // ——— Ouverture pilotée des modales (clic sur une carte incomplète, liste d'avertissements) ———
  const [openRequest, setOpenRequest] = useState<{
    key: string
    target: Missing
    n: number
  } | null>(null)
  const requestPicker = (c: Card) => {
    const target: Missing =
      c.missing.includes('project') || c.projectId === undefined
        ? 'project'
        : 'activity'
    setOpenRequest((r) => ({ key: c.key, target, n: (r?.n ?? 0) + 1 }))
  }
  const [commenting, setCommenting] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
  const [commentMinutes, setCommentMinutes] = useState('')
  const completeDay = (date: string, comment: string, minutes: number) => {
    const fill: ManualFill = {
      id: `manual-fill:${crypto.randomUUID()}`,
      date,
      start: '09:00',
      label: comment || 'Complément du jour',
      minutes,
    }
    onManualFills([...manualFills, fill])
    if (settings.githubDefaultProjectId !== undefined && settings.githubDefaultActivityId !== undefined) {
      onEntryOverrides({
        ...entryOverrides,
        [fill.id]: {
          kimaiProjectId: settings.githubDefaultProjectId,
          kimaiActivityId: settings.githubDefaultActivityId,
        },
      })
      return
    }
    setOpenRequest((r) => ({
      key: `${fill.id}:0`,
      target: 'project',
      n: (r?.n ?? 0) + 1,
    }))
  }
  const removeManualFill = (draftId: string) => {
    const id = fillAssignmentId(draftId)
    onManualFills(manualFills.filter((fill) => fill.id !== id))
    const next = { ...entryOverrides }
    delete next[id]
    onEntryOverrides(next)
  }

  /** Sources masquées (filtre visuel, mémorisé localement) : n'affecte ni totaux, ni barre, ni envoi. */
  const [hiddenSources, setHiddenSources] = useState<SourceFilter[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HIDDEN_SOURCES_KEY) ?? '[]') as SourceFilter[]
    } catch {
      return []
    }
  })
  const toggleHiddenSource = (f: SourceFilter) =>
    setHiddenSources((h) => {
      const next = h.includes(f) ? h.filter((x) => x !== f) : [...h, f]
      try {
        localStorage.setItem(HIDDEN_SOURCES_KEY, JSON.stringify(next))
      } catch {
        /* sans conséquence */
      }
      return next
    })

  /** Filtre de chaque journée (Kimai / Renseigné / À définir), local et non mémorisé. */
  const [dayFilters, setDayFilters] = useState<Record<string, DayFilter | null>>({})

  /** Journées complètes rouvertes avec « Modifier » (état local, oublié si la journée redevient incomplète). */
  const [unlocked, setUnlocked] = useState<string[]>([])
  const completeDays = days
    .map(toIsoDate)
    .filter((date) => {
      const dayAll = cards.filter((c) => c.date === date)
      return isDayComplete(
        dayAll.reduce((s, c) => s + c.minutes, 0),
        targetMin,
        dayAll.filter((c) => c.missing.length > 0).length,
      )
    })
    .join(',')
  useEffect(() => {
    setUnlocked((u) => {
      const keep = u.filter((d) => completeDays.split(',').includes(d))
      return keep.length === u.length ? u : keep
    })
  }, [completeDays])

  const colsRef = useRef<HTMLDivElement>(null)

  // ——— Calendrier des semaines : état de chaque jour ———
  // Semaine affichée : calculé à partir des cartes (Kimai, renseigné, à définir).
  // Autres semaines : seulement ce que Kimai contient (GET en lecture seule, une requête par mois affiché).
  const [rangeKimai, setRangeKimai] = useState<Map<string, number>>(new Map())
  const loadedRanges = useRef(new Set<string>())
  const loadCalendarRange = async (from: string, to: string) => {
    const key = `${from}|${to}`
    if (!client || loadedRanges.current.has(key)) return
    loadedRanges.current.add(key)
    try {
      const entries = await client.timesheets(`${from}T00:00:00`, `${to}T23:59:59`)
      setRangeKimai((prev) => {
        const next = new Map(prev)
        for (let d = fromIsoDate(from); toIsoDate(d) <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))
          if (!next.has(toIsoDate(d))) next.set(toIsoDate(d), 0)
        const sums = new Map<string, number>()
        for (const t of entries) {
          const day = splitKimaiDate(t.begin).date
          sums.set(day, (sums.get(day) ?? 0) + Math.round((t.duration ?? 0) / 60))
        }
        for (const [day, m] of sums) next.set(day, m)
        return next
      })
    } catch {
      loadedRanges.current.delete(key)
    }
  }
  const weekIsos = new Set(days.map(toIsoDate))
  const calendarDayState = (iso: string): DayStatus | undefined => {
    if (weekIsos.has(iso) && loadedWeek === toIsoDate(monday)) {
      const dayAll = cards.filter((c) => c.date === iso)
      const sum = (f: (c: Card) => boolean) => dayAll.filter(f).reduce((s, c) => s + c.minutes, 0)
      return dayStatus(
        sum((c) => c.source === 'kimai'),
        sum((c) => c.source !== 'kimai' && c.missing.length === 0),
        sum((c) => c.source !== 'kimai' && c.missing.length > 0),
        targetMin,
      )
    }
    const m = rangeKimai.get(iso)
    if (m === undefined) return undefined
    return dayStatus(m, 0, 0, targetMin)
  }

  const sendingRef = useRef(false)
  const send = async () => {
    // Un seul envoi à la fois (double clic, re-rendu) ; chaque entrée regroupée n'est envoyée qu'une fois.
    if (!client || sendingRef.current) return
    sendingRef.current = true
    setSending(true)
    const out: SendResult[] = []
    for (const b of batch) {
      try {
        if (b.updateId !== undefined) await client.updateTimesheetDescription(b.updateId, b.payload.description ?? '')
        else await client.createTimesheet(b.payload)
        out.push({ id: b.key, ok: true })
      } catch (e) {
        out.push({ id: b.key, ok: false, message: errorText(e) })
      }
    }
    const sentIds = new Set(
      out
        .filter((result) => result.ok)
        .flatMap((result) => batch.find((b) => b.key === result.id)?.entryIds ?? [])
        .map(fillAssignmentId),
    )
    if ([...sentIds].some((id) => id.startsWith('manual-fill:'))) {
      const nextFills = manualFills.filter((fill) => !sentIds.has(fill.id))
      onManualFills(nextFills)
      const nextOverrides = { ...entryOverrides }
      for (const id of sentIds) delete nextOverrides[id]
      onEntryOverrides(nextOverrides)
    }
    setResults(out)
    setSending(false)
    sendingRef.current = false
    await reload()
  }

  /**
   * Regroupe les lignes fragmentées de Kimai : crée l'entrée unique, puis supprime les originaux.
   * L'entrée est créée d'abord : si la création échoue, rien n'est supprimé.
   */
  const mergeFragments = async () => {
    if (!client) return
    for (const group of fragmentGroups(existing)) {
      await client.createTimesheet(mergedFragment(group))
      for (const t of group) await client.deleteTimesheet(t.id)
    }
    await reload()
  }


  return (
    <section className='week-page'>
      <PageHeader
        title='Récapitulatif'
        service='kimai'
        withName
        synced={syncedAt && !loading ? syncedLabel(syncedAt) : undefined}
      >
        <div className='header-actions'>
          {daysToSend.length > 1 && (
            <label className='all-days-toggle' title='Cocher ou décocher tous les jours à envoyer'>
              <input
                ref={allDaysBox}
                type='checkbox'
                checked={checkedDays.length === daysToSend.length}
                onChange={() => onSendChoices(toggleAllDays(daysToSend, sendChoices))}
              />
              Tous les jours
            </label>
          )}
        <button
          className='primary send-button'
          disabled={!client || batch.length === 0 || sending}
          title={!client ? 'Configure Kimai dans les Réglages' : undefined}
          onClick={() => {
            setResults(null)
            setReviewOpen(true)
          }}
        >
          Envoyer vers Kimai ({batch.length})
        </button>
        </div>
      </PageHeader>
      <header className='week-header'>
        <WeekNavigator
          monday={monday}
          onChange={setMonday}
          disabled={loading}
          dayState={calendarDayState}
          isWorkDay={(iso) => settings.workDays.includes(isoWeekday(fromIsoDate(iso)))}
          onViewRange={(from, to) => void loadCalendarRange(from, to)}
        />
        <SyncButton
          loading={loading}
          onClick={() => void reload(true)}
          label='Synchroniser'
        />
        {client && (
          <button
            type='button'
            className='link kimai-week-link'
            title='Ouvre la semaine affichée dans Kimai (heures hebdomadaires) pour une correction manuelle'
            onClick={() => void openUrl(kimaiWeekUrl(settings.kimaiUrl, toIsoDate(monday)))}
          >
            Voir sur Kimai ↗
          </button>
        )}
        <div className='source-toggles' role='group' aria-label='Sources affichées'>
          {SOURCE_TOGGLES.map((t) => {
            const on = !hiddenSources.includes(t.filter)
            return (
              <button
                key={t.filter}
                type='button'
                className={`source-toggle src-${t.icon}${on ? ' on' : ''}`}
                aria-pressed={on}
                title={`${on ? 'Masquer' : 'Afficher'} : ${t.label}`}
                onClick={() => toggleHiddenSource(t.filter)}
              >
                <SourceIcon source={t.icon} />
                {t.label}
              </button>
            )
          })}
        </div>
      </header>

      {loadError && <p className='error compact-msg'>Kimai : {loadError}</p>}
      {calendarError && (
        <p className='error compact-msg'>Agenda : {calendarError}</p>
      )}
      {githubError && (
        <p className='error compact-msg'>GitHub : {githubError}</p>
      )}
      {reviewOpen && (
        <SendReviewModal
          batch={batch}
          incomplete={planToSend.filter((p) => p.status === 'unmapped')}
          fragments={fragmentedInKimai(existing).length}
          onMergeFragments={() => mergeFragments()}
          synced={existing.map((t) => {
            const { date, start } = splitKimaiDate(t.begin)
            return {
              id: t.id,
              date,
              start,
              minutes: Math.round((t.duration ?? 0) / 60),
              label: t.description || labelFor(t.project, t.activity),
            }
          })}
          onRemoveRow={(key) => setRemovedKeys((k) => [...k, key])}
          commentUpdates={commentUpdates}
          onApplyComments={async () => {
            if (!client) return
            for (const u of commentUpdates) await client.updateTimesheetDescription(u.id, u.description)
            await reload()
          }}
          onDeleteSynced={async (id) => {
            if (!client) return
            await client.deleteTimesheet(id)
            await reload()
          }}
          labelFor={labelFor}
          sending={sending}
          results={results}
          onConfirm={() => void send()}
          onClose={() => setReviewOpen(false)}
          onDescriptionChange={(key, description) =>
            setDescOverrides((o) => ({ ...o, [key]: description }))
          }
          referential={referential}
          onAssign={(entry, p, a) => assign(entry, p, a)}
          overLimit={overLimit}
          dailyLimit={dailyLimit}
        />
      )}

      <LoadingOverlay
        loading={loading}
        empty={loadedWeek !== toIsoDate(monday)}
        className='week-body'
      >
        <div className='plan-cols' ref={colsRef}>
          {days.map((d) => {
            const date = toIsoDate(d)
            const absent = absences.includes(date)
            const dayAll = cards.filter((c) => c.date === date)
            const dayFilter = dayFilters[date] ?? null
            const dayCards = filterDayCards(
              hideSources(dayAll, hiddenSources),
              dayFilter,
            )
            const total = dayAll.reduce((s, c) => s + c.minutes, 0)
            const future = date > today
            const sumOf = (f: (c: Card) => boolean) =>
              dayAll.filter(f).reduce((s, c) => s + c.minutes, 0)
            const veil = dayVeil({
              recorded: sumOf((c) => c.source === 'kimai'),
              pending: sumOf((c) => c.source !== 'kimai' && c.missing.length === 0),
              toDefine: sumOf((c) => c.source !== 'kimai' && c.missing.length > 0),
              target: targetMin,
              absent,
              unlocked: unlocked.includes(date),
            })
            const veiled = veil !== null
            return (
              <div
                key={date}
                data-date={date}
                className={`plan-col${date === today ? ' today' : ''}${absent ? ' absent' : ''}${future ? ' future' : ''}${veiled ? ' veiled' : ''}`}
              >
                <div className='plan-col-head'>
                  <div className='plan-col-title'>
                    <input
                      type='checkbox'
                      className='send-day-box'
                      aria-label={`Envoyer ce jour (${longDayLabel(date)})`}
                      title={
                        daysToSend.includes(date)
                          ? 'Envoyer ce jour vers Kimai'
                          : 'Rien à envoyer ce jour-là'
                      }
                      disabled={!daysToSend.includes(date)}
                      checked={isDayChecked(date, daysToSend, sendChoices)}
                      onChange={() => toggleSendDay(date)}
                    />
                    <span className='plan-day'>{longDayLabel(date)}</span>
                    {future && <span className='plan-future'>À venir</span>}
                    <label
                      className='absent-toggle'
                      title='Remplace les entrées du jour par une absence'
                    >
                      <input
                        type='checkbox'
                        checked={absent}
                        onChange={() => toggleAbsence(date)}
                      />
                      Absent
                    </label>
                  </div>
                  {(() => {
                    const sum = (f: (c: Card) => boolean) =>
                      dayAll.filter(f).reduce((s, c) => s + c.minutes, 0)
                    const m = dayMeter(
                      sum((c) => c.source === 'kimai'),
                      sum((c) => c.source !== 'kimai' && c.missing.length === 0),
                      sum((c) => c.source !== 'kimai' && c.missing.length > 0),
                      targetMin,
                    )
                    const parts = [
                      { key: 'recorded', label: 'Kimai', minutes: m.recorded, pct: m.recordedPct },
                      { key: 'pending', label: 'Renseigné', minutes: m.pending, pct: m.pendingPct },
                      { key: 'todefine', label: 'À définir', minutes: m.toDefine, pct: m.toDefinePct },
                    ].filter((p) => p.minutes > 0)
                    const legend = [
                      ...parts.map((p) => `${p.label} ${formatDuration(p.minutes)}`),
                      `Reste ${formatDuration(m.remaining)}`,
                    ].join(' · ')
                    return (
                      <div className='plan-time' title={legend}>
                        <div className='plan-time-line'>
                          <span className='plan-time-value'>
                            <strong>{formatDuration(total)}</strong>
                            <span className='plan-time-target'>
                              {' '}
                              / {formatDuration(targetMin)}
                            </span>
                          </span>
                          {m.complete ? (
                            <span className='plan-time-state ok'>Complet</span>
                          ) : m.remaining > 0 ? (
                            <span className='plan-time-state'>
                              Reste {formatDuration(m.remaining)}
                            </span>
                          ) : (
                            <span className='plan-time-state warn'>
                              {formatDuration(m.toDefine)} à définir
                            </span>
                          )}
                        </div>
                        <div
                          className='plan-bar'
                          role='meter'
                          aria-valuemin={0}
                          aria-valuemax={targetMin}
                          aria-valuenow={total}
                          aria-label={`${formatDuration(total)} sur ${formatDuration(targetMin)}. ${legend}`}
                        >
                          {parts.map((p) => (
                            <span
                              key={p.key}
                              className={`plan-bar-seg ${p.key}`}
                              style={{ flexBasis: `${p.pct}%` }}
                            />
                          ))}
                          {m.remainingPct > 0 && (
                            <span
                              className='plan-bar-seg rest'
                              style={{ flexBasis: `${m.remainingPct}%` }}
                            />
                          )}
                        </div>
                        {!absent && m.remaining > 0 && (
                          <div className='plan-time-actions'>
                            {commenting === date ? (
                              <form
                                className='plan-comment-form'
                                onSubmit={(e) => {
                                  e.preventDefault()
                                  const minutes = Math.round(Number(commentMinutes))
                                  if (!(minutes > 0)) return
                                  completeDay(date, commentText.trim(), minutes)
                                  setCommenting(null)
                                  setCommentText('')
                                }}
                              >
                                <label className='plan-comment-duration'>
                                  Temps (min)
                                  <input
                                    type='number'
                                    min={1}
                                    step={15}
                                    value={commentMinutes}
                                    onChange={(e) => setCommentMinutes(e.target.value)}
                                  />
                                </label>
                                <textarea
                                  autoFocus
                                  rows={2}
                                  placeholder='Commentaire envoyé à Kimai (facultatif)'
                                  value={commentText}
                                  onChange={(e) => setCommentText(e.target.value)}
                                />
                                <div className='plan-comment-actions'>
                                  <button type='button' onClick={() => setCommenting(null)}>
                                    Annuler
                                  </button>
                                  <button type='submit' className='plan-fill-button'>
                                    Ajouter
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <button
                                type='button'
                                className='plan-fill-button'
                                onClick={() => {
                                  setCommenting(date)
                                  setCommentMinutes(String(m.remaining))
                                }}
                              >
                                Définir le temps manquant
                              </button>
                            )}
                          </div>
                        )}
                        {parts.length > 1 && (
                          <div
                            className='plan-time-legend'
                            role='group'
                            aria-label='Filtrer les entrées du jour'
                          >
                            {parts.map((p) => {
                              const f = (p.key === 'todefine'
                                ? 'todefine'
                                : p.key) as DayFilter
                              const on = dayFilter === f
                              return (
                                <button
                                  key={p.key}
                                  type='button'
                                  className={`day-filter f-${p.key}${on ? ' on' : ''}`}
                                  aria-pressed={on}
                                  title={`${on ? 'Tout afficher' : `N'afficher que : ${p.label}`} (${formatDuration(p.minutes)})`}
                                  onClick={() =>
                                    setDayFilters((all) => ({
                                      ...all,
                                      [date]: toggleDayFilter(all[date], f),
                                    }))
                                  }
                                >
                                  <i className={p.key} />
                                  {p.label}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })()}
                </div>
                <div className='plan-col-main'>
                  <div className='plan-col-body' inert={veiled}>
                    {dayCards.length === 0 && (
                      <p className='plan-empty'>
                        {dayFilter
                          ? 'Aucune entrée pour ce filtre'
                          : hiddenSources.length && dayAll.length
                            ? 'Entrées masquées par les filtres de source'
                          : future
                            ? 'Rien de prévu'
                            : 'Aucune entrée'}
                      </p>
                    )}
                    {dayCards.map((c) => (
                      <PlanCard
                        key={c.key}
                        card={c}
                        referential={referential}
                        labelFor={labelFor}
                        openRequest={
                          openRequest?.key === c.key ? openRequest : null
                        }
                        onOpen={() => requestPicker(c)}
                        onAssign={(p, a) => c.draft && assign(c.draft, p, a)}
                        onNavigate={() => {
                          const nav = c.draft && planNavigation(c.draft)
                          if (nav) onNavigate(nav)
                        }}
                        onIgnore={
                          c.calendarEventId
                            ? () => {
                                const id = c.calendarEventId!
                                if (!ignoredEvents.includes(id))
                                  onIgnoredEvents([...ignoredEvents, id])
                              }
                            : undefined
                        }
                        onRemove={
                          c.draft?.id.startsWith('manual-fill:')
                            ? () => removeManualFill(c.draft!.id)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                  {veiled && (
                    <div className={`plan-complete${veil === 'kimai' ? ' in-kimai' : ''}`}>
                      <span className='plan-complete-label'>
                        <svg
                          width='16'
                          height='16'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          strokeWidth='2'
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          aria-hidden
                        >
                          <circle cx='12' cy='12' r='9' />
                          <path d='M8.5 12.2l2.4 2.4 4.6-4.9' />
                        </svg>
                        {veil === 'kimai' ? 'Renseigné sur Kimai' : 'Complété'}
                      </span>
                      {veil === 'kimai' ? (
                        <div className='plan-complete-actions'>
                          <button
                            type='button'
                            className='plan-complete-edit'
                            onClick={() => setUnlocked((u) => [...u, date])}
                          >
                            Voir le détail
                          </button>
                          <button
                            type='button'
                            className='plan-complete-edit'
                            title='Ouvre les temps de ce jour dans Kimai'
                            onClick={() => void openUrl(kimaiDayUrl(settings.kimaiUrl, date))}
                          >
                            Modifier sur Kimai ↗
                          </button>
                        </div>
                      ) : (
                        <button
                          type='button'
                          className='plan-complete-edit'
                          onClick={() => setUnlocked((u) => [...u, date])}
                        >
                          Modifier
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

      </LoadingOverlay>
    </section>
  )
}

/** Carte d'une entrée : horaire + durée (+ ⋯), titre sur une ligne, puis Projet › Activité. */
function PlanCard({
  card: c,
  referential,
  labelFor,
  openRequest,
  onOpen,
  onAssign,
  onNavigate,
  onIgnore,
  onRemove,
}: {
  card: Card
  referential: Referential | null
  labelFor: (p?: number, a?: number) => string
  openRequest: { target: Missing; n: number } | null
  onOpen: () => void
  onAssign: (projectId?: number, activityId?: number) => void
  onNavigate: () => void
  onIgnore?: () => void
  onRemove?: () => void
}) {
  const end = minutesToTime(timeToMinutes(c.start) + c.minutes)
  const locked = c.source === 'kimai'
  /** GitHub / Agenda : résumé seulement, un clic ouvre la page source au bon endroit. */
  const linked = !locked && !editableInPlanning(c.source)
  const incomplete = c.missing.length > 0
  const goTo = linked
    ? `Voir dans ${c.source === 'github' ? 'le Rapport GitHub' : "l'Agenda"}`
    : undefined
  return (
    <div
      data-card={c.key}
      className={`plan-card src-${c.source}${locked ? ' locked' : ''}${linked ? ' linked' : ''}${incomplete ? ' incomplete' : ''}`}
      role={linked ? 'link' : undefined}
      tabIndex={linked ? 0 : undefined}
      title={goTo}
      onKeyDown={(e) => {
        if (
          linked &&
          (e.key === 'Enter' || e.key === ' ') &&
          e.target === e.currentTarget
        ) {
          e.preventDefault()
          onNavigate()
        }
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, input, a')) return
        if (linked) return onNavigate()
        // Clic sur une carte incomplète : ouvre directement le choix manquant.
        if (incomplete) onOpen()
      }}
    >
      <div className='plan-card-line'>
        <span className='plan-card-source' title={SOURCE_LABEL[c.source]}>
          <SourceIcon source={c.source} />
        </span>
        <span className='plan-card-time'>
          {c.start} – {end}
        </span>
        <span className='plan-card-duration'>
          {formatShortDuration(c.minutes)}
        </span>
        {incomplete && (
          <span
            className='plan-card-warn'
            title={c.missing.map((m) => MISSING_LABEL[m]).join(' · ')}
            aria-label={c.missing.map((m) => MISSING_LABEL[m]).join(', ')}
          >
            <WarningIcon size={14} />
          </span>
        )}
        {(onIgnore || onRemove) && !linked && (
          <MenuButton
            items={[
              ...(onIgnore ? [{ label: 'Ignorer cette réunion', onSelect: onIgnore }] : []),
              ...(onRemove ? [{ label: 'Supprimer ce complément', onSelect: onRemove }] : []),
            ]}
          />
        )}
      </div>
      <div
        className='plan-card-title'
        title={`${c.title}\n${SOURCE_LABEL[c.source]}`}
      >
        {c.title}
      </div>
      {locked || linked ? (
        <div
          className={`plan-card-dest${incomplete ? ' todo' : ''}`}
          title={labelFor(c.projectId, c.activityId)}
        >
          {incomplete ? 'À définir' : labelFor(c.projectId, c.activityId)}
        </div>
      ) : (
        <div className='plan-card-picker'>
          <ProjectActivityPicker
            referential={referential}
            projectId={c.projectId}
            activityId={c.activityId}
            chain
            openProjectKey={
              openRequest?.target === 'project' ? openRequest.n : undefined
            }
            openActivityKey={
              openRequest?.target === 'activity' ? openRequest.n : undefined
            }
            onChange={onAssign}
          />
        </div>
      )}
    </div>
  )
}
