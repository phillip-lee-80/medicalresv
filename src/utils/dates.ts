const KO_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

export function formatDateISO(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getTodayISO(): string {
  return formatDateISO(new Date())
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function getKoreanWeekday(iso: string): string {
  return KO_WEEKDAYS[parseISODate(iso).getDay()]
}

export function isSunday(iso: string): boolean {
  return parseISODate(iso).getDay() === 0
}

export function isSaturday(iso: string): boolean {
  return parseISODate(iso).getDay() === 6
}

export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${m}/${d}`
}

export function formatMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseISODate(iso)
  dt.setDate(dt.getDate() + days)
  return formatDateISO(dt)
}

export function getWeekStartMonday(iso: string): string {
  const dt = parseISODate(iso)
  const day = dt.getDay()
  const diff = day === 0 ? -6 : 1 - day
  dt.setDate(dt.getDate() + diff)
  return formatDateISO(dt)
}

export function getWeekDatesMonToSat(anchorISO: string): string[] {
  const monday = getWeekStartMonday(anchorISO)
  return Array.from({ length: 6 }, (_, i) => addDaysISO(monday, i))
}

export function getMonthDates(year: number, month: number, includeSundays = false): string[] {
  const dates: string[] = []
  const lastDay = new Date(year, month, 0).getDate()
  for (let d = 1; d <= lastDay; d++) {
    const dt = new Date(year, month - 1, d)
    if (!includeSundays && dt.getDay() === 0) continue
    dates.push(formatDateISO(dt))
  }
  return dates
}

export function getCalendarGridDates(year: number, month: number): { date: string; inMonth: boolean }[] {
  const firstDay = new Date(year, month - 1, 1)
  const startDow = firstDay.getDay() // 0=Sun
  const startDate = new Date(year, month - 1, 1 - startDow)

  const cells: { date: string; inMonth: boolean }[] = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(startDate)
    dt.setDate(startDate.getDate() + i)
    cells.push({
      date: formatDateISO(dt),
      inMonth: dt.getMonth() === month - 1,
    })
  }
  return cells
}

export function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`
  }
  if (digits.length === 10) {
    if (digits.startsWith('02')) {
      return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`
    }
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  return raw.trim()
}

export function isMorningSlot(timeSlot: string): boolean {
  const hour = parseInt(timeSlot.split(':')[0] || '0', 10)
  return hour < 13
}

export function normalizeTimeSlot(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return '09:30'
  const match = trimmed.match(/(\d{1,2}):(\d{2})/)
  if (!match) return '09:30'
  let hour = parseInt(match[1], 10)
  const minute = match[2]
  if (trimmed.includes('오후') && hour < 12) {
    hour += 12
  }
  return `${String(hour).padStart(2, '0')}:${minute}`
}
