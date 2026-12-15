import type { Language, TaskStatus } from '../types'
import { translate } from '../utils/i18n'

type DeadlineSignal = {
  label: string
  tone: 'overdue' | 'today' | 'soon'
}

interface DeadlineBadgeProps {
  language?: Language
  deadline: string | null
  status: TaskStatus
}

let relativeTime: Intl.RelativeTimeFormat | undefined
let relativeLanguage: Language | undefined

function formatDays(language: Language, days: number): string {
  if (language === 'en') return `Due in ${days}d`
  if (!relativeTime || relativeLanguage !== language) {
    relativeTime = new Intl.RelativeTimeFormat(language, { style: 'short' })
    relativeLanguage = language
  }
  return relativeTime.format(days, 'day')
}

function localDayIndex(value: Date): number {
  return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86_400_000
}

export function getDeadlineSignal(
  deadline: string | null,
  status: TaskStatus,
  now = new Date(),
  language: Language = 'en',
): DeadlineSignal | null {
  if (!deadline || status === 'accepted') return null

  const due = new Date(deadline)
  if (Number.isNaN(due.getTime())) return null

  const daysUntilDue = localDayIndex(due) - localDayIndex(now)
  if (daysUntilDue < 0) return { label: translate(language, 'calendar.overdue'), tone: 'overdue' }
  if (daysUntilDue === 0) return { label: translate(language, 'calendar.dueToday'), tone: 'today' }
  if (daysUntilDue <= 3) {
    return { label: formatDays(language, daysUntilDue), tone: 'soon' }
  }
  return null
}

export function DeadlineBadge({ deadline, status, language }: DeadlineBadgeProps) {
  const signal = getDeadlineSignal(deadline, status, new Date(), language)
  if (!signal) return null

  return (
    <span className={`deadline-badge deadline-badge--${signal.tone}`}>
      {signal.label}
    </span>
  )
}
