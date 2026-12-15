import { useCallback, useEffect, useMemo, useState } from 'react'
import { getSubjects } from '../api/subjects'
import { getTasks } from '../api/tasks'
import { CalendarDayCard } from '../components/calendar/CalendarDayCard'
import { CalendarTaskCard } from '../components/calendar/CalendarTaskCard'
import { EmptyState } from '../components/EmptyState'
import { PageHeader } from '../components/PageHeader'
import { useSettings } from '../context/SettingsContext'
import type { Subject, Task } from '../types'
import { createCalendarFormat, groupTasksByLocalDeadline } from '../utils/calendar'
import { getErrorMessage } from '../utils/errors'

export function CalendarPage() {
  const { settings } = useSettings()
  const [tasks, setTasks] = useState<Task[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const language = settings?.language ?? 'en'
  const format = useMemo(() => createCalendarFormat(language), [language])
  const { t } = format

  const loadCalendar = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const [taskData, subjectData] = await Promise.all([getTasks(), getSubjects()])
      setTasks(taskData)
      setSubjects(subjectData)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadCalendar()
  }, [loadCalendar])

  const groups = useMemo(() => groupTasksByLocalDeadline(tasks), [tasks])
  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  )
  let overdueCount = 0
  for (const group of groups.overdue) {
    for (const task of group.tasks) {
      if (task.status !== 'accepted') overdueCount++
    }
  }
  const upcomingCount = groups.upcoming.reduce((count, group) => count + group.tasks.length, 0)

  return (
    <section className="calendar-page">
      <PageHeader
        title={t('calendar')}
        subtitle={t('calendarSubtitle')}
      />

      {error ? (
        <div className="app-error-panel mb-4" role="alert">
          <p>{error}</p>
          <button className="btn-secondary" type="button" onClick={() => void loadCalendar()}>
            {t('calendar.retry')}
          </button>
        </div>
      ) : null}

      <div className="calendar-summary" aria-label={t('calendar.summary')}>
        <div><span>{t('calendar.overdue')}</span><strong>{overdueCount}</strong></div>
        <div><span>{t('calendar.dueToday')}</span><strong>{groups.today?.tasks.length ?? 0}</strong></div>
        <div><span>{t('calendar.upcoming')}</span><strong>{upcomingCount}</strong></div>
        <div><span>{t('calendar.noDeadline')}</span><strong>{groups.noDeadline.length}</strong></div>
      </div>

      {isLoading ? (
        <div className="card app-muted p-6 text-sm" role="status">{t('calendar.loading')}</div>
      ) : !tasks.length ? (
        <EmptyState text={t('calendar.empty')} />
      ) : (
        <div className="calendar-sections">
          <section className="calendar-period" aria-labelledby="calendar-past-title">
            <div className="calendar-period__heading">
              <div>
                <p className="calendar-period__eyebrow">{t('calendar.review')}</p>
                <h2 id="calendar-past-title">{t('calendar.past')}</h2>
              </div>
              <span>{t('calendar.overdue')} · {overdueCount}</span>
            </div>
            {groups.overdue.length ? groups.overdue.map((group) => (
              <CalendarDayCard key={group.dateKey} group={group} subjectById={subjectById} format={format} />
            )) : <EmptyState text={t('calendar.noPast')} />}
          </section>

          <section className="calendar-period calendar-period--today" aria-labelledby="calendar-today-title">
            <div className="calendar-period__heading">
              <div>
                <p className="calendar-period__eyebrow">{t('calendar.focus')}</p>
                <h2 id="calendar-today-title">{t('calendar.today')}</h2>
              </div>
              <span>{t('calendar.dueToday')} · {groups.today?.tasks.length ?? 0}</span>
            </div>
            {groups.today ? (
              <CalendarDayCard group={groups.today} subjectById={subjectById} format={format} />
            ) : <EmptyState text={t('calendar.noToday')} />}
          </section>

          <section className="calendar-period" aria-labelledby="calendar-upcoming-title">
            <div className="calendar-period__heading">
              <div>
                <p className="calendar-period__eyebrow">{t('calendar.plan')}</p>
                <h2 id="calendar-upcoming-title">{t('calendar.upcoming')}</h2>
              </div>
              <span>{t('calendar.upcoming')} · {upcomingCount}</span>
            </div>
            {groups.upcoming.length ? groups.upcoming.map((group) => (
              <CalendarDayCard key={group.dateKey} group={group} subjectById={subjectById} format={format} />
            )) : <EmptyState text={t('calendar.noUpcoming')} />}
          </section>

          <section className="calendar-period" aria-labelledby="calendar-unscheduled-title">
            <div className="calendar-period__heading">
              <div>
                <p className="calendar-period__eyebrow">{t('calendar.inbox')}</p>
                <h2 id="calendar-unscheduled-title">{t('calendar.unscheduled')}</h2>
              </div>
              <span>{t('calendar.noDeadline')} · {groups.noDeadline.length}</span>
            </div>
            {groups.noDeadline.length ? (
              <div className="calendar-day__tasks">
                {groups.noDeadline.map((task) => (
                  <CalendarTaskCard
                    key={task.id}
                    task={task}
                    subject={subjectById.get(task.subject_id)}
                    format={format}
                  />
                ))}
              </div>
            ) : <EmptyState text={t('calendar.allScheduled')} />}
          </section>
        </div>
      )}
    </section>
  )
}
