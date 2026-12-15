let dateFormatter: Intl.DateTimeFormat | undefined
let currentLocale: string | undefined

export function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  const locale = document.documentElement.lang || 'en'
  if (!dateFormatter || currentLocale !== locale) {
    dateFormatter = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    currentLocale = locale
  }
  return dateFormatter.format(date)
}

export function toApiDateTime(value: string): string | null {
  if (!value) return null
  return new Date(value).toISOString()
}

export function toInputDateTime(value: Date): string {
  const offset = value.getTimezoneOffset()
  const local = new Date(value.getTime() - offset * 60_000)
  return local.toISOString().slice(0, 16)
}

export function humanize(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
