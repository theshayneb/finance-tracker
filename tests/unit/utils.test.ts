import { describe, it, expect, vi, afterEach } from 'vitest'
import { tagKey, stepMonth, isAfterCurrentMonth, formatAmount, validateTag, formatHeroAmount, formatMobileHeroAmount, dateToYearMonth, dateToMonthDay, parseTagList } from '../../src/utils'

// ── stepMonth ─────────────────────────────────────────────────────────────────

describe('stepMonth', () => {
  it('advances one month', () => {
    expect(stepMonth('2026-01', 1)).toBe('2026-02')
  })

  it('rolls over year boundary forward', () => {
    expect(stepMonth('2026-12', 1)).toBe('2027-01')
  })

  it('rolls back year boundary backward', () => {
    expect(stepMonth('2026-01', -1)).toBe('2025-12')
  })

  it('advances multiple months', () => {
    expect(stepMonth('2026-01', 3)).toBe('2026-04')
  })

  it('delta 0 returns same month', () => {
    expect(stepMonth('2026-06', 0)).toBe('2026-06')
  })
})

// ── isAfterCurrentMonth ───────────────────────────────────────────────────────

describe('isAfterCurrentMonth', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns true for a future month', () => {
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026)
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(2) // March (0-indexed)
    expect(isAfterCurrentMonth('2026-04')).toBe(true)
  })

  it('returns false for the current month', () => {
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026)
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(2) // March
    expect(isAfterCurrentMonth('2026-03')).toBe(false)
  })

  it('returns false for a past month', () => {
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026)
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(2) // March
    expect(isAfterCurrentMonth('2025-12')).toBe(false)
  })
})

// ── formatAmount ──────────────────────────────────────────────────────────────

describe('formatAmount', () => {
  it('formats an integer with no decimals', () => {
    const result = formatAmount(1234, 0)
    // Locale may or may not add thousands separator; core digits must be present
    expect(result.replace(/[,\s.]/g, '')).toBe('1234')
  })

  it('formats zero', () => {
    expect(formatAmount(0, 0)).toBe('0')
  })

  it('formats with 2 decimal places', () => {
    const result = formatAmount(1234.5, 2)
    expect(result).toMatch(/[.,]50$/)
  })

  it('rounds correctly to 2 decimal places', () => {
    const result = formatAmount(9.999, 2)
    // 9.999 rounds to 10.00
    expect(result).toMatch(/^10[.,]00$/)
  })

  it('default dp is 0', () => {
    const result = formatAmount(500)
    expect(result.replace(/[,\s]/g, '')).toBe('500')
  })
})

// ── dateToYearMonth / dateToMonthDay ──────────────────────────────────────────

describe('currentYearMonth', () => {
  it('returns a string in YYYY-MM format', async () => {
    const { currentYearMonth } = await import('../../src/utils')
    expect(currentYearMonth()).toMatch(/^\d{4}-\d{2}$/)
  })
})

describe('dateToYearMonth', () => {
  it('extracts yyyy-mm from a full date string', () => {
    expect(dateToYearMonth('2026-04-03')).toBe('2026-04')
  })

  it('works for december', () => {
    expect(dateToYearMonth('2025-12-31')).toBe('2025-12')
  })
})

describe('dateToMonthDay', () => {
  it('extracts MM/DD from a full date string', () => {
    expect(dateToMonthDay('2026-04-03')).toBe('04/03')
  })

  it('works for single-digit month and day', () => {
    expect(dateToMonthDay('2026-01-09')).toBe('01/09')
  })
})

// ── validateTag ───────────────────────────────────────────────────────────────

describe('validateTag', () => {
  it('accepts short ASCII tag', () => {
    expect(validateTag('food')).toBe(true)
  })
  it('accepts underscored tag longer than 10 chars', () => {
    expect(validateTag('friends_family')).toBe(true)
  })
  it('accepts 30-char ASCII tag', () => {
    expect(validateTag('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBe(true)
  })
  it('rejects 31-char ASCII tag', () => {
    expect(validateTag('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBe(false)
  })
  it('accepts 5-char CJK tag', () => {
    expect(validateTag('日常通勤飲')).toBe(true)      // 5 chars → true
  })
  it('rejects 6-char CJK tag', () => {
    expect(validateTag('日常通勤飲食')).toBe(false)
  })
  it('rejects empty string', () => {
    expect(validateTag('')).toBe(false)
  })
  it('rejects tag with comma', () => {
    expect(validateTag('foo,bar')).toBe(false)
  })
  it('rejects tag with pipe', () => {
    expect(validateTag('foo|bar')).toBe(false)
  })
  it('rejects whitespace-only tag', () => {
    expect(validateTag('  ')).toBe(false)
  })
})

describe('formatHeroAmount', () => {
  it('returns "0" for empty string', () => {
    expect(formatHeroAmount('')).toBe('0')
  })

  it('returns "0" for "0"', () => {
    expect(formatHeroAmount('0')).toBe('0')
  })

  it('formats integer with thousand separators', () => {
    expect(formatHeroAmount('1234')).toBe('1,234')
  })

  it('formats large integer with multiple separators', () => {
    expect(formatHeroAmount('1234567')).toBe('1,234,567')
  })

  it('preserves trailing dot mid-input', () => {
    expect(formatHeroAmount('1234.')).toBe('1,234.')
  })

  it('preserves single decimal digit', () => {
    expect(formatHeroAmount('1234.5')).toBe('1,234.5')
  })

  it('preserves trailing zero in decimal', () => {
    expect(formatHeroAmount('1234.50')).toBe('1,234.50')
  })

  it('formats decimals less than 1', () => {
    expect(formatHeroAmount('0.05')).toBe('0.05')
  })

  it('handles "0." mid-input', () => {
    expect(formatHeroAmount('0.')).toBe('0.')
  })
})

describe('formatMobileHeroAmount', () => {
  it('puts refund plus before currency symbol', () => {
    expect(formatMobileHeroAmount('123', true)).toBe('+ $123')
  })
})

describe('tagKey', () => {
  it('treats case, "#", "-" and "_" as the same tag', () => {
    expect(tagKey('Follow-Up')).toBe(tagKey('follow_up'))
    expect(tagKey('#follow_up')).toBe('follow_up')
  })
  it('keeps other tags distinct', () => {
    expect(tagKey('follow_up')).not.toBe(tagKey('followup'))
  })
})

describe('parseTagList', () => {
  it('splits on commas and spaces and strips #', () => {
    expect(parseTagList('#travel, food  trip_2026')).toEqual(['travel', 'food', 'trip_2026'])
  })

  it('drops duplicates (- and _ match), empties and invalid tags', () => {
    expect(parseTagList('follow_up,follow-up,,|bad,' + 'x'.repeat(31))).toEqual(['follow_up'])
  })
})

import { isLastPeriod, stepPeriod } from '../../src/utils'

describe('header period stepping', () => {
  const now = '2027-03'
  it('steps a month', () => {
    expect(stepPeriod('2027-01', 1, false, now)).toBe('2027-02')
    expect(isLastPeriod('2027-03', false, now)).toBe(true)
    expect(isLastPeriod('2027-02', false, now)).toBe(false)
  })

  it('steps a year in year mode, never past this month', () => {
    expect(stepPeriod('2026-12', -1, true, now)).toBe('2025-12')
    expect(stepPeriod('2026-12', 1, true, now)).toBe('2027-03')
    expect(stepPeriod('2026-02', 1, true, now)).toBe('2027-02')
    expect(isLastPeriod('2027-01', true, now)).toBe(true)
    expect(isLastPeriod('2026-12', true, now)).toBe(false)
  })
})
