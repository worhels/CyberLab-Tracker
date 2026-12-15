import { describe, expect, it, vi } from 'vitest'
import { formatDate, toApiDateTime, toInputDateTime } from '../utils/format'

describe('date formatting', () => {
  it('keeps a local date-time stable when converting to and from the API format', () => {
    const localInput = '2026-07-15T14:30'
    const apiValue = toApiDateTime(localInput)

    expect(apiValue).toBe(new Date(2026, 6, 15, 14, 30).toISOString())
    expect(toInputDateTime(new Date(apiValue as string))).toBe(localInput)
  })

  it('uses null-safe fallbacks for optional deadlines', () => {
    expect(toApiDateTime('')).toBeNull()
    expect(formatDate(null)).toBe('—')
    expect(formatDate('invalid')).toBe('—')
  })

  it('reuses one formatter for a list of deadlines in the same language', () => {
    const previous = document.documentElement.lang
    const NativeFormatter = Intl.DateTimeFormat
    const formatter = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      function (locale, options) { return new NativeFormatter(locale, options) },
    )
    try {
      document.documentElement.lang = 'ja'
      for (let day = 10; day < 30; day++) formatDate(`2026-07-${day}T12:30:00Z`)
      expect(formatter).toHaveBeenCalledTimes(1)
    } finally {
      formatter.mockRestore()
      document.documentElement.lang = previous
    }
  })

  it('uses the new locale after switching languages', () => {
    const previous = document.documentElement.lang
    const value = '2026-07-15T12:30:00Z'
    try {
      document.documentElement.lang = 'en'
      const english = formatDate(value)
      document.documentElement.lang = 'uk'
      expect(formatDate(value)).not.toBe(english)
      document.documentElement.lang = 'en'
      expect(formatDate(value)).toBe(english)
    } finally {
      document.documentElement.lang = previous
    }
  })

  it('formats offset timestamps as the same instant in the current timezone', () => {
    const value = '2026-07-15T12:30:00+03:00'
    const expected = new Intl.DateTimeFormat(document.documentElement.lang || 'en', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value))

    expect(formatDate(value)).toBe(expected)
  })
})
