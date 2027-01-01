export function currentYearMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function stepMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function isAfterCurrentMonth(ym: string): boolean {
  return ym > currentYearMonth()
}

/**
 * The header's ‹ › step from `ym`: a month, or a year with `yearOnly`. A year
 * step never lands on a month that hasn't come yet: it lands on `now` instead.
 */
export function stepPeriod(ym: string, delta: number, yearOnly: boolean, now: string = currentYearMonth()): string {
  const next = stepMonth(ym, yearOnly ? delta * 12 : delta)
  return yearOnly && next > now ? now : next
}

/** Whether › is off: the next month (or, with `yearOnly`, the next year) hasn't come yet. */
export function isLastPeriod(ym: string, yearOnly: boolean, now: string = currentYearMonth()): boolean {
  return yearOnly ? ym.slice(0, 4) >= now.slice(0, 4) : stepMonth(ym, 1) > now
}

export function formatAmount(n: number, dp: 0 | 2 = 0): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })
}

// CJK Unified Ideographs (Traditional/Simplified Chinese)
const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/

export const TAG_MAX_LEN_CJK = 5
export const TAG_MAX_LEN = 30

export function tagMaxLength(tag: string): number {
  return CJK_RE.test(tag) ? TAG_MAX_LEN_CJK : TAG_MAX_LEN
}

export function validateTag(tag: string): boolean {
  if (!tag.trim()) return false
  if (tag.includes(',') || tag.includes('|')) return false
  return [...tag].length <= tagMaxLength(tag)
}

export function formatHeroAmount(raw: string): string {
  if (!raw) return '0'
  const dotIdx = raw.indexOf('.')
  const intPart = dotIdx === -1 ? raw : raw.slice(0, dotIdx)
  const decPart = dotIdx === -1 ? null : raw.slice(dotIdx + 1)

  const intNum = intPart === '' ? 0 : Number(intPart)
  const intStr = Number.isFinite(intNum)
    ? intNum.toLocaleString('en-US')
    : intPart

  if (dotIdx === -1) return intStr
  return `${intStr}.${decPart}`
}

export function formatMobileHeroAmount(raw: string, isRefund: boolean): string {
  const amount = `$${formatHeroAmount(raw)}`
  return isRefund && raw !== '' ? `+ ${amount}` : amount
}

export function dateToYearMonth(date: string): string {
  return date.substring(0, 7)
}

export function dateToMonthDay(date: string): string {
  return date.substring(5).replace('-', '/')
}

/** Tag comparison key: case-insensitive, and "-" / "_" count as the same (follow-up = follow_up). */
export function tagKey(tag: string): string {
  return tag.trim().replace(/^#/, '').toLowerCase().replace(/-/g, '_')
}

/** Tags from a comma- or space-separated list such as "#travel, food"; invalid and duplicate tags are dropped. */
export function parseTagList(list: string): string[] {
  const tags: string[] = []
  const seen = new Set<string>()
  for (const raw of list.split(/[,\s]+/)) {
    const tag = raw.trim().replace(/^#/, '')
    if (!validateTag(tag) || seen.has(tagKey(tag))) continue
    seen.add(tagKey(tag))
    tags.push(tag)
  }
  return tags
}

/** Text as it reads back from a month file's table cell: one line, trimmed, with \| as |. */
export function cellText(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/g, ' ').replace(/\\\|/g, '|').trim()
}
