import type { CalendarFormat } from '../../utils/calendar'
import { Badge } from '../Badge'
import { DeadlineBadge } from '../DeadlineBadge'
import type { Subject, Task } from '../../types'

interface CalendarTaskCardProps {
  task: Task
  subject?: Subject
  isPastDate?: boolean
  format: CalendarFormat
}

export function CalendarTaskCard({
  task,
  subject,
  isPastDate = false,
  format,
}: CalendarTaskCardProps) {
  const deadline = task.deadline ? new Date(task.deadline) : null
  const validDeadline = deadline && !Number.isNaN(deadline.getTime()) ? deadline : null
  const isOverdue = isPastDate && task.status !== 'accepted'

  return (
    <article className={`calendar-task${isOverdue ? ' calendar-task--overdue' : ''}`}>
      <div className="calendar-task__heading">
        <span
          className="calendar-task__subject-dot"
          style={{ backgroundColor: subject?.color ?? 'var(--text-faint)' }}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <h3 className="calendar-task__title">{task.title}</h3>
          <p className="calendar-task__subject">{subject?.name ?? format.t('calendar.unknownSubject')}</p>
        </div>
        {validDeadline ? (
          <time className="calendar-task__time" dateTime={task.deadline ?? undefined}>
            {format.time.format(validDeadline)}
          </time>
        ) : null}
      </div>

      {task.description ? <p className="calendar-task__description">{task.description}</p> : null}

      <div className="calendar-task__meta">
        <Badge language={format.language} value={task.status} variant="status" />
        <Badge language={format.language} value={task.priority} variant="priority" />
        <Badge language={format.language} value={task.type} variant="type" />
        <DeadlineBadge language={format.language} deadline={task.deadline} status={task.status} />
        {task.estimated_hours !== null ? <span className="meta-pill">{format.hours.format(task.estimated_hours)}</span> : null}
      </div>
    </article>
  )
}
