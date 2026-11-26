import { useState } from 'react'
import type { CalendarEvent } from '../lib/calendar'
import type { CalendarAssignment } from '../lib/calendarRules'
import { shortDayLabel } from '../lib/dates'
import type { Referential } from '../lib/referential'
import DurationField from './DurationField'
import Popover from './Popover'
import ProjectActivityPicker from './ProjectActivityPicker'

interface Props {
  anchor: HTMLElement | null
  event: CalendarEvent
  current?: CalendarAssignment
  referential: Referential | null
  onClose: () => void
  /** Affecte cette réunion seulement. */
  onAssign: (a: CalendarAssignment) => void
  /** Crée une règle « Ranger dans » pour toutes les réunions de ce titre. */
  onCreateRule: (a: CalendarAssignment) => void
}

/** Popover « À définir » : projet, activité et durée pour CETTE réunion (ou une règle si on le demande). */
export default function AssignMeeting({
  anchor,
  event,
  current,
  referential,
  onClose,
  onAssign,
  onCreateRule,
}: Props) {
  const [projectId, setProjectId] = useState(current?.kimaiProjectId)
  const [activityId, setActivityId] = useState(current?.kimaiActivityId)
  const [duration, setDuration] = useState(current?.durationMinutes)
  const [asRule, setAsRule] = useState(false)
  const ready = projectId !== undefined && activityId !== undefined

  const submit = () => {
    if (!ready) return
    const a = {
      kimaiProjectId: projectId,
      kimaiActivityId: activityId,
      durationMinutes: duration,
    }
    if (asRule) onCreateRule(a)
    else onAssign(a)
    onClose()
  }

  return (
    <Popover
      anchor={anchor}
      open
      onClose={onClose}
      minWidth={460}
      maxWidth={560}
      className='assign-popover'
    >
      <div className='assign'>
        <div className='assign-head'>
          <strong>{event.title}</strong>
          <span className='hint'>
            {shortDayLabel(event.date)} · {event.start}
          </span>
        </div>
        <ProjectActivityPicker
          referential={referential}
          projectId={projectId}
          activityId={activityId}
          onChange={(p, a) => {
            setProjectId(p)
            setActivityId(a)
          }}
        />
        <DurationField
          value={duration}
          meetingMinutes={event.durationMinutes}
          onChange={setDuration}
        />
        <label className='checkbox-inline'>
          <input
            type='checkbox'
            checked={asRule}
            onChange={(e) => setAsRule(e.target.checked)}
          />
          Toujours ranger ainsi les réunions intitulées « {event.title} »
        </label>
        <p className='hint small'>
          {asRule
            ? 'Une règle sera créée pour toutes les réunions de ce titre'
            : "Ne s'applique qu'à cette réunion, sans créer de règle."}
        </p>
        <div className='assign-actions'>
          <button onClick={onClose}>Annuler</button>
          <button className='primary' disabled={!ready} onClick={submit}>
            Valider
          </button>
        </div>
      </div>
    </Popover>
  )
}
