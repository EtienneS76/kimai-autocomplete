import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AgendaView from './components/AgendaView'
import { ConnectionsContext } from './components/ConnectionStatus'
import { openUrl } from '@tauri-apps/plugin-opener'
import NavIcon, { type NavIconName } from './components/NavIcon'
import GithubView from './components/GithubView'
import PreferencesView from './components/PreferencesView'
import { useConnections, type Service } from './components/useConnections'
import { useTheme } from './components/useTheme'
import { APPEARANCE_LABEL, nextAppearance } from './lib/theme'
import WeekView from './components/WeekView'
import PatternsView from './components/PatternsView'
import SettingsView from './components/SettingsView'
import SettingsModal, {
  type SettingsCategory,
} from './components/SettingsModal'
import { PickerPrefsContext, type PickerPrefs } from './components/PickerPrefs'
import {
  findDefaultAbsence,
  isPreviousDefaultAbsenceProject,
} from './lib/absences'
import { startOfWeek, toIsoDate } from './lib/dates'
import type { GithubMapping, IssueOverrides } from './lib/allocation'
import {
  loadAbsences,
  loadCalendarOverrides,
  loadCalendarRules,
  loadFavoriteActivities,
  loadGithubMapping,
  loadIssueOverrides,
  loadEntryOverrides,
  loadManualFills,
  saveEntryOverrides,
  saveManualFills,
  loadSendChoices,
  saveSendChoices,
  loadPinnedThemes,
  loadIgnoredCalendarEvents,
  loadPatterns,
  loadProjectCustomerFilter,
  loadProjectGroupFilter,
  loadReferential,
  loadSettings,
  saveAbsences,
  saveCalendarOverrides,
  saveCalendarRules,
  saveFavoriteActivities,
  saveGithubMapping,
  saveIssueOverrides,
  savePinnedThemes,
  saveIgnoredCalendarEvents,
  savePatterns,
  saveProjectCustomerFilter,
  saveProjectGroupFilter,
  saveReferential,
  saveSettings,
} from './lib/storage'
import type { CalendarOverrides, CalendarRule } from './lib/calendarRules'
import type { EntryOverrides, PlanNavigation, SendChoices } from './lib/planning'
import { ONBOARDING_KEY, shouldShowTour } from './lib/onboarding'
import { disconnectSettings } from './lib/connection'
import { clearCache } from './lib/weekCache'
import GuidedTour from './components/GuidedTour'
import UpdateModal from './components/UpdateModal'
import { useUpdater } from './components/useUpdater'
import {
  IGNORED_UPDATE_KEY,
  shouldAutoShowUpdate,
  formatVersion,
  updateButtonLabel,
  type IgnoredUpdate,
} from './lib/updates'
import {
  defaultFavoriteActivityIds,
  type ProjectGroupFilter,
  type Referential,
} from './lib/referential'
import type { ManualFill, Pattern, Settings } from './lib/types'
import './App.css'

type Tab = 'week' | 'patterns' | 'agenda' | 'github'

/** Navigation principale (Réglages est à part, en bas du menu). */
const AUTHOR_URL = 'https://github.com/EtienneS76'

const TABS: { id: Tab; label: string; icon: NavIconName }[] = [
  { id: 'week', label: 'Récapitulatif', icon: 'planning' },
  { id: 'github', label: 'GitHub', icon: 'github' },
  { id: 'agenda', label: 'Agenda', icon: 'agenda' },
  { id: 'patterns', label: 'Patterns', icon: 'patterns' },
]

export default function App() {
  const [tab, setTab] = useState<Tab>('week')
  /** Navigation depuis le récap du Planning vers la page source (Rapport GitHub ou Agenda). */
  const [navTarget, setNavTarget] = useState<
    (PlanNavigation & { n: number }) | null
  >(null)
  const navigateTo = (t: PlanNavigation) => {
    setNavTarget((prev) => ({ ...t, n: (prev?.n ?? 0) + 1 }))
    setTab(t.page === 'github' ? 'github' : 'agenda')
  }
  // Semaine affichée, partagée entre Planning, Agenda et GitHub.
  const [monday, setMonday] = useState(() => startOfWeek(new Date()))
  /** Section des Réglages à mettre en avant (clic sur un état de connexion). */
  const [settingsFocus, setSettingsFocus] = useState<Service | null>(null)
  /** Modale Paramètres (Préférences + Connexions), ouverte sur une catégorie ; la dernière est mémorisée. */
  const [modalOpen, setModalOpen] = useState(false)
  const [category, setCategory] = useState<SettingsCategory>(
    () =>
      (localStorage.getItem(
        'kimai-settings-category',
      ) as SettingsCategory | null) ?? 'settings-appearance',
  )
  const openSettings = useCallback(
    (c: SettingsCategory, focus: Service | null = null) => {
      setCategory(c)
      try {
        localStorage.setItem('kimai-settings-category', c)
      } catch {
        /* sans conséquence */
      }
      setSettingsFocus(focus)
      setModalOpen(true)
    },
    [],
  )
  const openConnection = useCallback(
    (service: Service) =>
      openSettings(`settings-${service}` as SettingsCategory, service),
    [openSettings],
  )
  const clearSettingsFocus = useCallback(() => setSettingsFocus(null), [])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [patterns, setPatterns] = useState<Pattern[] | null>(null)
  const [referential, setReferential] = useState<Referential | null>(null)
  const [calendarRules, setCalendarRules] = useState<CalendarRule[]>([])
  const [ignoredEvents, setIgnoredEvents] = useState<string[]>([])
  const [favoriteActivities, setFavoriteActivities] = useState<number[] | null>(
    null,
  )
  const [projectGroupFilter, setProjectGroupFilter] =
    useState<ProjectGroupFilter>({ kind: 'all' })
  const [absences, setAbsences] = useState<string[]>([])
  const [projectCustomerFilter, setProjectCustomerFilter] = useState<
    number | null
  >(null)
  const [githubMapping, setGithubMapping] = useState<GithubMapping>({})
  const [pinnedThemes, setPinnedThemes] = useState<string[]>([])
  const [issueOverrides, setIssueOverrides] = useState<IssueOverrides>({})
  const [entryOverrides, setEntryOverrides] = useState<EntryOverrides>({})
  const [manualFills, setManualFills] = useState<ManualFill[]>([])
  /** Visite guidée : ouverte au premier lancement (aucune clé, jamais vue) ou à la demande. */
  const update = useUpdater()
  const [updateOpen, setUpdateOpen] = useState(false)
  /** À l'ouverture : modale automatique si une nouvelle version existe (sauf reportée aujourd'hui ou guide en cours). */
  const autoShown = useRef<string | null>(null)
  const readIgnored = (): IgnoredUpdate | null => {
    try {
      return JSON.parse(localStorage.getItem(IGNORED_UPDATE_KEY) ?? 'null') as IgnoredUpdate | null
    } catch {
      return null
    }
  }
  const postponeUpdate = () => {
    setUpdateOpen(false)
    if (!update) return
    try {
      localStorage.setItem(
        IGNORED_UPDATE_KEY,
        JSON.stringify({ version: update.version, date: toIsoDate(new Date()) }),
      )
    } catch {
      /* sans conséquence */
    }
  }
  const [tourOpen, setTourOpen] = useState(false)
  const tourChecked = useRef(false)
  /** Jours à envoyer, par semaine (choix explicites seulement, mémorisés). */
  const [sendChoices, setSendChoices] = useState<Record<string, SendChoices>>({})
  const [calendarOverrides, setCalendarOverrides] = useState<CalendarOverrides>(
    {},
  )

  useEffect(() => {
    Promise.all([
      loadSettings(),
      loadPatterns(),
      loadReferential(),
      loadCalendarRules(),
      loadIgnoredCalendarEvents(),
      loadFavoriteActivities(),
      loadProjectGroupFilter(),
      loadAbsences(),
      loadProjectCustomerFilter(),
      loadGithubMapping(),
      loadPinnedThemes(),
      loadIssueOverrides(),
      loadCalendarOverrides(),
      loadEntryOverrides(),
      loadManualFills(),
      loadSendChoices(),
    ]).then(
      ([
        loaded,
        p,
        r,
        c,
        i,
        fav,
        groupFilter,
        abs,
        customerFilter,
        ghMapping,
        pinned,
        overrides,
        calOverrides,
        entryOv,
        manual,
        sendCh,
      ]) => {
        setEntryOverrides(entryOv)
        setManualFills(manual)
        setSendChoices(sendCh)
        setCalendarOverrides(calOverrides)
        setIssueOverrides(overrides)
        setPinnedThemes(pinned)
        setProjectCustomerFilter(customerFilter)
        setGithubMapping(ghMapping)
        const s = r ? withDefaultAbsence(loaded, r) : loaded
        if (s !== loaded) void saveSettings(s)
        setSettings(s)
        setAbsences(abs)
        setPatterns(p)
        setReferential(r)
        setCalendarRules(c)
        setIgnoredEvents(i)
        setProjectGroupFilter(groupFilter)
        // Favoris par défaut (Développement, Conception, Rituel…) au premier chargement du référentiel.
        if (fav === null && r) {
          const defaults = defaultFavoriteActivityIds(r.activities)
          setFavoriteActivities(defaults)
          void saveFavoriteActivities(defaults)
        } else {
          setFavoriteActivities(fav)
        }
      },
    )
  }, [])

  const pickerPrefs = useMemo<PickerPrefs>(
    () => ({
      favoriteActivities: favoriteActivities ?? [],
      toggleFavoriteActivity: (id) => {
        const current = favoriteActivities ?? []
        const next = current.includes(id)
          ? current.filter((x) => x !== id)
          : [...current, id]
        setFavoriteActivities(next)
        void saveFavoriteActivities(next)
      },
      projectGroupFilter,
      setProjectGroupFilter: (f) => {
        setProjectGroupFilter(f)
        void saveProjectGroupFilter(f)
      },
      projectCustomerFilter,
      setProjectCustomerFilter: (id) => {
        setProjectCustomerFilter(id)
        void saveProjectCustomerFilter(id)
      },
      pinnedThemes,
      togglePinnedTheme: (theme) => {
        const key = theme.toLowerCase()
        const next = pinnedThemes.some((t) => t.toLowerCase() === key)
          ? pinnedThemes.filter((t) => t.toLowerCase() !== key)
          : [...pinnedThemes, theme]
        setPinnedThemes(next)
        void savePinnedThemes(next)
      },
      usedProjectIds: [
        ...(patterns ?? []).map((p) => p.kimaiProjectId),
        ...calendarRules.map((r) => r.kimaiProjectId),
        ...Object.values(githubMapping).map((m) => m.kimaiProjectId),
        ...Object.values(issueOverrides).map((m) => m.kimaiProjectId),
        ...Object.values(calendarOverrides).map((m) => m.kimaiProjectId),
        ...Object.values(entryOverrides).map((m) => m.kimaiProjectId),
        settings?.absenceProjectId,
      ].filter((id): id is number => id !== undefined),
    }),
    [
      favoriteActivities,
      projectGroupFilter,
      projectCustomerFilter,
      pinnedThemes,
      patterns,
      calendarRules,
      githubMapping,
      issueOverrides,
      calendarOverrides,
      entryOverrides,
      settings,
    ],
  )

  const { connections, recheck } = useConnections(settings)
  useEffect(() => {
    if (!settings || tourChecked.current) return
    tourChecked.current = true
    let done = false
    try {
      done = localStorage.getItem(ONBOARDING_KEY) === '1'
    } catch {
      /* sans conséquence */
    }
    if (shouldShowTour(settings, done)) setTourOpen(true)
  }, [settings])
  /** Déconnexion d'une source : secret supprimé, données en mémoire effacées ; la connexion est retestée. */
  const disconnect = (service: Service) => {
    if (!settings) return
    updateSettings(disconnectSettings(settings, service))
    if (service !== 'kimai') clearCache(service)
  }
  useEffect(() => {
    if (!update || autoShown.current === update.version) return
    if (
      shouldAutoShowUpdate({
        version: update.version,
        ignored: readIgnored(),
        today: toIsoDate(new Date()),
        tourOpen,
      })
    ) {
      autoShown.current = update.version
      setUpdateOpen(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update, tourOpen])
  const finishTour = () => {
    setTourOpen(false)
    try {
      localStorage.setItem(ONBOARDING_KEY, '1')
    } catch {
      /* sans conséquence */
    }
    void recheck('kimai')
    void recheck('github')
    void recheck('agenda')
  }
  const connectionsCtx = useMemo(
    () => ({ connections, openConnection }),
    [connections, openConnection],
  )
  const theme = useTheme(settings?.appearance)

  // Cmd+, (comme les apps macOS) : ouvre les Paramètres sur la dernière catégorie.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault()
        openSettings(category)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [category, openSettings])

  if (!settings || !patterns) return <div className='loading'>Chargement…</div>

  const updateSettings = (s: Settings) => {
    setSettings(s)
    void saveSettings(s)
  }
  const updatePatterns = (p: Pattern[]) => {
    setPatterns(p)
    void savePatterns(p)
  }
  const updateCalendarRules = (r: CalendarRule[]) => {
    setCalendarRules(r)
    void saveCalendarRules(r)
  }
  const updateIgnoredEvents = (ids: string[]) => {
    setIgnoredEvents(ids)
    void saveIgnoredCalendarEvents(ids)
  }
  const updateGithubMapping = (m: GithubMapping) => {
    setGithubMapping(m)
    void saveGithubMapping(m)
  }
  const updateCalendarOverrides = (o: CalendarOverrides) => {
    setCalendarOverrides(o)
    void saveCalendarOverrides(o)
  }
  const updateSendChoices = (week: string, c: SendChoices) => {
    setSendChoices((all) => {
      const next = { ...all, [week]: c }
      void saveSendChoices(next)
      return next
    })
  }
  const updateEntryOverrides = (o: EntryOverrides) => {
    setEntryOverrides(o)
    void saveEntryOverrides(o)
  }
  const updateManualFills = (fills: ManualFill[]) => {
    setManualFills(fills)
    void saveManualFills(fills)
  }
  const updateIssueOverrides = (o: IssueOverrides) => {
    setIssueOverrides(o)
    void saveIssueOverrides(o)
  }
  const updateAbsences = (dates: string[]) => {
    setAbsences(dates)
    void saveAbsences(dates)
  }
  const updateReferential = (r: Referential) => {
    setReferential(r)
    void saveReferential(r)
    const s = withDefaultAbsence(settings, r)
    if (s !== settings) updateSettings(s)
    if (favoriteActivities === null) {
      const defaults = defaultFavoriteActivityIds(r.activities)
      setFavoriteActivities(defaults)
      void saveFavoriteActivities(defaults)
    }
  }

  return (
    <PickerPrefsContext.Provider value={pickerPrefs}>
      <ConnectionsContext.Provider value={connectionsCtx}>
        <div className='layout'>
          <nav className='sidebar'>
            <div className='brand-row'>
              <h1 className='brand'>
                <img src='/favicon.svg' alt='' width={30} height={30} />
                <span>
                  Kim<span className='brand-ai'>AI</span> <em>AutoComplete</em>
                </span>
              </h1>
            </div>
            <div className='nav-main'>
              {TABS.map((t) => {
                return (
                  <div key={t.id} className='nav-row'>
                    <button
                      className={tab === t.id ? 'nav-item active' : 'nav-item'}
                      onClick={() => setTab(t.id)}
                      aria-current={tab === t.id ? 'page' : undefined}
                    >
                      <NavIcon name={t.icon} />
                      {t.label}
                    </button>
                  </div>
                )
              })}
            </div>
            <div className='nav-footer'>
              <hr className='nav-sep' />
              {update && (
                <button
                  type='button'
                  className='nav-item nav-update'
                  title={`Nouvelle version ${formatVersion(update.version)} disponible`}
                  onClick={() => setUpdateOpen(true)}
                >
                  <NavIcon name='download' />
                  {updateButtonLabel(update.version)}
                </button>
              )}
              <div className='nav-bottom'>
                <button
                  className={`nav-item${modalOpen && category.startsWith('prefs') ? ' active' : ''}`}
                  onClick={() => openSettings('prefs-week')}
                  aria-haspopup='dialog'
                >
                  <NavIcon name='preferences' />
                  Réglages
                </button>
                <button
                  className='theme-toggle'
                  data-theme-now={theme}
                  title={`Apparence : ${APPEARANCE_LABEL[settings.appearance ?? 'auto']} — cliquer pour passer à « ${APPEARANCE_LABEL[nextAppearance(settings.appearance)]} »`}
                  aria-label={`Apparence : ${APPEARANCE_LABEL[settings.appearance ?? 'auto']}`}
                  onClick={() =>
                    updateSettings({
                      ...settings,
                      appearance: nextAppearance(settings.appearance),
                    })
                  }
                >
                  <NavIcon name={appearanceIcon(settings.appearance)} />
                </button>
              </div>
              <hr className='nav-sep' />
              <a
                className='made-with'
                href={AUTHOR_URL}
                target='_blank'
                rel='noopener noreferrer'
                title="Ouvrir le GitHub d'Etienne"
                onClick={(e) => {
                  e.preventDefault()
                  void openUrl(AUTHOR_URL)
                }}
              >
                Craft with{' '}
                <span className='heart' aria-label='amour'>
                  ❤️
                </span>{' '}
                by Etienne
              </a>
            </div>
          </nav>
          <main className='content'>
            {tab === 'week' && (
              <WeekView
                settings={settings}
                patterns={patterns}
                referential={referential}
                calendarRules={calendarRules}
                ignoredEvents={ignoredEvents}
                onIgnoredEvents={updateIgnoredEvents}
                absences={absences}
                onAbsences={updateAbsences}
                githubMapping={githubMapping}
                issueOverrides={issueOverrides}
                onIssueOverrides={updateIssueOverrides}
                onGithubMapping={updateGithubMapping}
                calendarOverrides={calendarOverrides}
                onCalendarOverrides={updateCalendarOverrides}
                entryOverrides={entryOverrides}
                onEntryOverrides={updateEntryOverrides}
                manualFills={manualFills}
                onManualFills={updateManualFills}
                onNavigate={navigateTo}
              sendChoices={sendChoices[toIsoDate(monday)] ?? {}}
              onSendChoices={(c) => updateSendChoices(toIsoDate(monday), c)}
                monday={monday}
                onMonday={setMonday}
              />
            )}
            {tab === 'patterns' && (
              <PatternsView
                patterns={patterns}
                referential={referential}
                dailyTargetHours={settings.dailyTargetHours}
                onChange={updatePatterns}
              />
            )}
            {tab === 'agenda' && (
              <AgendaView
                focus={navTarget?.page === 'agenda' ? navTarget : null}
                absences={absences}
                settings={settings}
                referential={referential}
                rules={calendarRules}
                ignoredEvents={ignoredEvents}
                calendarOverrides={calendarOverrides}
                onCalendarOverrides={updateCalendarOverrides}
                monday={monday}
                onMonday={setMonday}
                onOpenSettings={() => openSettings('settings-agenda')}
                onRules={updateCalendarRules}
                onIgnoredEvents={updateIgnoredEvents}
              />
            )}
            {tab === 'github' && (
              <GithubView
                focus={navTarget?.page === 'github' ? navTarget : null}
                settings={settings}
                referential={referential}
                mapping={githubMapping}
                onMapping={updateGithubMapping}
                issueOverrides={issueOverrides}
                onIssueOverrides={updateIssueOverrides}
                patterns={patterns}
                manualFills={manualFills}
                calendarRules={calendarRules}
                ignoredEvents={ignoredEvents}
                calendarOverrides={calendarOverrides}
                absences={absences}
                monday={monday}
                onMonday={setMonday}
                onOpenSettings={() => openSettings('settings-github')}
              />
            )}
          </main>
          <SettingsModal
            open={modalOpen}
            category={category}
            onCategory={(c) => openSettings(c)}
            onClose={() => setModalOpen(false)}
            connections={connections}
            onTour={() => {
              setModalOpen(false)
              setTourOpen(true)
            }}
          >
            {category.startsWith('prefs') ? (
              <PreferencesView
                settings={settings}
                referential={referential}
                onChange={updateSettings}
                only={category}
              />
            ) : (
              <SettingsView
                settings={settings}
                referential={referential}
                onChange={updateSettings}
                onReferential={updateReferential}
                connections={connections}
                onRecheck={(service) => void recheck(service)}
                onDisconnect={disconnect}
                focus={settingsFocus}
                onFocused={clearSettingsFocus}
                only={category}
              />
            )}
          </SettingsModal>
          {updateOpen && update && (
            <UpdateModal update={update} onClose={postponeUpdate} />
          )}
          {tourOpen && (
            <GuidedTour
              kimaiUrl={settings.kimaiUrl}
              connections={connections}
              onFinish={finishTour}
              renderFields={(step) => (
                <SettingsView
                  settings={settings}
                  referential={referential}
                  onChange={updateSettings}
                  onReferential={updateReferential}
                  connections={connections}
                  onRecheck={(service) => void recheck(service)}
                  onDisconnect={disconnect}
                  focus={null}
                  onFocused={clearSettingsFocus}
                  only={`settings-${step}`}
                />
              )}
            />
          )}
        </div>
      </ConnectionsContext.Provider>
    </PickerPrefsContext.Provider>
  )
}

/** Au premier chargement : projet « Absence » et activité « Congés/Absences ». */
function withDefaultAbsence(s: Settings, r: Referential): Settings {
  const { projectId, activityId } = findDefaultAbsence(r)
  const previousProject = r.projects.find((p) => p.id === s.absenceProjectId)
  if (s.absenceDefaultsApplied) {
    if (
      projectId !== undefined &&
      previousProject &&
      isPreviousDefaultAbsenceProject(previousProject.name)
    ) {
      return {
        ...s,
        absenceProjectId: projectId,
        absenceActivityId: s.absenceActivityId ?? activityId,
      }
    }
    return s
  }
  return {
    ...s,
    absenceProjectId: s.absenceProjectId ?? projectId,
    absenceActivityId: s.absenceActivityId ?? activityId,
    absenceDefaultsApplied: true,
  }
}

/** Icône du mode d'apparence choisi : soleil (Jour), lune (Nuit), écran (Auto). */
export function appearanceIcon(
  a: 'light' | 'dark' | 'auto' | undefined,
): 'sun' | 'moon' | 'monitor' {
  return a === 'light' ? 'sun' : a === 'dark' ? 'moon' : 'monitor'
}
