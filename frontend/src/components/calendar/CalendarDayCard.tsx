import type { CalendarDayGroup, CalendarFormat } from '../../utils/calendar'
import type { Subject } from '../../types'
import { CalendarTaskCard } from './CalendarTaskCard'

interface CalendarDayCardProps {
  group: CalendarDayGroup
  subjectById: ReadonlyMap<number, Subject>
  format: CalendarFormat
}

export function CalendarDayCard({ group, subjectById, format }: CalendarDayCardProps) {
  const label = format.day.format(group.date)

  return (
    <section className={`calendar-day calendar-day--${group.period}`} aria-labelledby={`calendar-${group.dateKey}`}>
      <header className="calendar-day__header">
        <time id={`calendar-${group.dateKey}`} dateTime={group.dateKey}>{label}</time>
        <span>{format.t('navTasks')} · {group.tasks.length}</span>
      </header>
      <div className="calendar-day__tasks">
        {group.tasks.map((task) => (
          <CalendarTaskCard
            key={task.id}
            task={task}
            subject={subjectById.get(task.subject_id)}
            isPastDate={group.period === 'overdue'}
            format={format}
          />
        ))}
      </div>
    </section>
  )
}
