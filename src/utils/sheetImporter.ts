import * as XLSX from 'xlsx'
import type {
  ConfirmStatus,
  Gender,
  HighlightType,
  NoticeRestriction,
  ParsedImportNotice,
  ParsedImportReservation,
  Reservation,
  SheetParseSummary,
  TreatmentStatus,
} from '@/types'
import { formatPhoneNumber } from '@/utils/dates'

interface ColumnMap {
  dateCols: number[]
  timeCols: number[]
  referrerCols: number[]
  nameCols: number[]
  genderCols: number[]
  birthCols: number[]
  phoneCols: number[]
  notesCols: number[]
  paymentCols: number[]
  treatmentCols: number[]
  confirmCols: number[]
  statusCols: number[]
}

function detectYearFromSheetName(sheetName: string): number {
  const fullYear = sheetName.match(/(20\d{2})/)
  if (fullYear) return parseInt(fullYear[1], 10)
  const shortYear = sheetName.match(/^(\d{2})\s*[.\-/년]/)
  if (shortYear) return 2000 + parseInt(shortYear[1], 10)
  return new Date().getFullYear()
}

function detectMonthFromSheetName(sheetName: string): number | null {
  const m = sheetName.match(/(\d{1,2})\s*월/)
  if (m) {
    const val = parseInt(m[1], 10)
    if (val >= 1 && val <= 12) return val
  }
  return null
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return ''
  if (val instanceof Date) {
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  return String(val).trim()
}

function parseExcelDate(val: unknown, fallbackYear: number, fallbackMonth: number | null): string | null {
  if (val === null || val === undefined || val === '') return null

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear()
    const m = String(val.getMonth() + 1).padStart(2, '0')
    const d = String(val.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  if (typeof val === 'number' && val > 30000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val)
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
    }
  }

  const str = String(val).trim()
  if (!str) return null

  // 2026. 3. 3 or 2026-03-03 or 2026/3/3
  const ymd = str.match(/^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/)
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`
  }

  // 2/2 or 12/1 or 3.23
  const md = str.match(/^(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/)
  if (md) {
    const month = parseInt(md[1], 10)
    const day = parseInt(md[2], 10)
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${fallbackYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  // 3월 23일
  const koMd = str.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일?/)
  if (koMd) {
    const month = parseInt(koMd[1], 10)
    const day = parseInt(koMd[2], 10)
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${fallbackYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  // Single day number when month is known from tab name
  if (fallbackMonth && /^\d{1,2}$/.test(str)) {
    const day = parseInt(str, 10)
    if (day >= 1 && day <= 31) {
      return `${fallbackYear}-${String(fallbackMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  return null
}

function parseExcelTime(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const hh = String(val.getHours()).padStart(2, '0')
    const mm = String(val.getMinutes()).padStart(2, '0')
    return `${hh}:${mm}`
  }

  if (typeof val === 'number' && val >= 0 && val < 1) {
    const totalMinutes = Math.round(val * 24 * 60)
    const hh = Math.floor(totalMinutes / 60) % 24
    const mm = totalMinutes % 60
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }

  const str = String(val).trim()
  if (!str) return null

  const match = str.match(/(오전|오후|AM|PM)?\s*(\d{1,2})\s*:\s*(\d{2})/i)
  if (match) {
    const meridiem = (match[1] || '').toUpperCase()
    let hh = parseInt(match[2], 10)
    const mm = parseInt(match[3], 10)
    if ((meridiem === '오후' || meridiem === 'PM') && hh < 12) hh += 12
    if ((meridiem === '오전' || meridiem === 'AM') && hh === 12) hh = 0
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    }
  }

  return null
}

function parseGender(val: string): Gender {
  const s = val.trim()
  if (s.startsWith('여') || s.toUpperCase() === 'F') return '여'
  if (s.startsWith('남') || s.toUpperCase() === 'M') return '남'
  return ''
}

function parseConfirmStatus(val: string): ConfirmStatus {
  const s = val.trim().toLowerCase()
  if (!s) return 'pending'
  if (s.includes('취소') || s === 'x' || s === 'cancel') return 'cancelled'
  if (s === 'v' || s === 'o' || s === '○' || s === '✓' || s === '✔' || s.includes('확정') || s.includes('완료')) {
    return 'confirmed'
  }
  return 'pending'
}

function parseTreatmentStatus(val: string): TreatmentStatus {
  const s = val.trim().toLowerCase()
  if (!s) return 'pending'
  if (s.includes('취소') || s === 'x' || s === 'cancel') return 'cancelled'
  if (s === 'v' || s === 'o' || s === '○' || s === '✓' || s === '✔' || s.includes('완료') || s.includes('시술')) {
    return 'completed'
  }
  return 'pending'
}

function inferHighlight(notes: string, treatment: string, patientName: string): HighlightType {
  const text = `${notes} ${treatment} ${patientName}`.toLowerCase()
  if (text.includes('로얄') || text.includes('골드') || text.includes('플래티늄') || text.includes('royal')) {
    return 'royal'
  }
  if (text.includes('vip') || text.includes('단장') || text.includes('총장') || text.includes('의원') || text.includes('이사')) {
    return 'vip'
  }
  if (text.includes('데모') || text.includes('직원') || text.includes('어머님') || text.includes('협력')) {
    return 'staff'
  }
  return 'none'
}

function inferPrepaid(paymentNote: string, notes: string): boolean {
  const text = `${paymentNote} ${notes}`
  return /선결제|티켓|패키지|결제완료/.test(text) && !/미결제|당일결제/.test(text)
}

function inferNoticeRestriction(content: string): NoticeRestriction {
  if (/휴진|휴원|쉽니다/.test(content) && !/선생님\s*휴무/.test(content)) return 'closed'
  if (/오전\s*진료만|오전만/.test(content)) return 'morning_only'
  if (/오후\s*진료만|오후만/.test(content)) return 'afternoon_only'
  return 'none'
}

function getPreferredCellValue(row: unknown[], cols: number[]): string {
  // 뒤쪽(오른쪽)의 가시 컬럼을 우선하되, 값이 있는 셀 선택
  for (let i = cols.length - 1; i >= 0; i--) {
    const val = cellToString(row[cols[i]])
    if (val) return val
  }
  return ''
}

function getPreferredRawValue(row: unknown[], cols: number[]): unknown {
  for (let i = cols.length - 1; i >= 0; i--) {
    const v = row[cols[i]]
    if (v !== null && v !== undefined && String(v).trim() !== '') return v
  }
  return ''
}

function expandMergedValues(sheet: XLSX.WorkSheet, grid: unknown[][]) {
  const merges = sheet['!merges'] || []
  for (const merge of merges) {
    const topLeftVal = grid[merge.s.r]?.[merge.s.c]
    if (topLeftVal === undefined || topLeftVal === null || topLeftVal === '') continue
    // 날짜/요일 등 세로 병합은 모든 행에 전파, 가로 병합은 첫 셀 유지(공지 배너 오인 방지)
    if (merge.s.c === merge.e.c && merge.e.r > merge.s.r) {
      for (let r = merge.s.r + 1; r <= merge.e.r; r++) {
        if (!grid[r]) grid[r] = []
        if (grid[r][merge.s.c] === undefined || grid[r][merge.s.c] === '') {
          grid[r][merge.s.c] = topLeftVal
        }
      }
    }
  }
}

function detectHeaderAndColumns(grid: unknown[][]): { headerRowIdx: number; map: ColumnMap } | null {
  const maxScan = Math.min(grid.length, 25)
  let headerRowIdx = -1

  for (let r = 0; r < maxScan; r++) {
    const row = grid[r] || []
    const joined = row.map((c) => cellToString(c)).join(' ')
    if (joined.includes('고객명') && (joined.includes('연락처') || joined.includes('시술내용'))) {
      headerRowIdx = r
      break
    }
  }

  if (headerRowIdx === -1) return null

  const map: ColumnMap = {
    dateCols: [],
    timeCols: [],
    referrerCols: [],
    nameCols: [],
    genderCols: [],
    birthCols: [],
    phoneCols: [],
    notesCols: [],
    paymentCols: [],
    treatmentCols: [],
    confirmCols: [],
    statusCols: [],
  }

  // 헤더가 2줄 병합(9행~10행)이므로 직전 행과 현재 행을 모두 확인
  const rowsToInspect = headerRowIdx > 0 ? [headerRowIdx - 1, headerRowIdx] : [headerRowIdx]
  const maxCols = Math.max(
    ...rowsToInspect.map((idx) => (grid[idx] ? grid[idx].length : 0)),
    15,
  )

  for (let c = 0; c < maxCols; c++) {
    const topText = headerRowIdx > 0 ? cellToString(grid[headerRowIdx - 1]?.[c]) : ''
    const mainText = cellToString(grid[headerRowIdx]?.[c])
    const combined = `${topText} ${mainText}`.replace(/\s+/g, '').toLowerCase()

    if (combined === 'date' || combined.includes('날짜') || combined.includes('일자')) {
      map.dateCols.push(c)
    } else if (combined === 'time' || combined.includes('시간')) {
      map.timeCols.push(c)
    } else if (combined.includes('예약자') || combined.includes('소개자')) {
      map.referrerCols.push(c)
    } else if (combined.includes('고객명') || combined === '이름' || combined === '성명') {
      map.nameCols.push(c)
    } else if (combined.includes('성별')) {
      map.genderCols.push(c)
    } else if (combined.includes('생년월일') || combined.includes('생년')) {
      map.birthCols.push(c)
    } else if (combined.includes('연락처') || combined.includes('전화')) {
      map.phoneCols.push(c)
    } else if (combined.includes('참고사항') || combined === '참고') {
      map.notesCols.push(c)
    } else if (combined.includes('비고') || combined.includes('결제')) {
      map.paymentCols.push(c)
    } else if (combined.includes('시술내용') || combined.includes('시술명')) {
      map.treatmentCols.push(c)
    } else if (combined.includes('예약확정') || combined === '확정') {
      map.confirmCols.push(c)
    } else if (combined.includes('시술여부') || combined.includes('시술완료')) {
      map.statusCols.push(c)
    }
  }

  // 기본 위치 보정
  if (map.dateCols.length === 0) map.dateCols.push(1)
  if (map.timeCols.length === 0) map.timeCols.push(2)

  return { headerRowIdx, map }
}

export interface WorkbookParseResult {
  summaries: SheetParseSummary[]
  reservations: ParsedImportReservation[]
  notices: ParsedImportNotice[]
}

export async function parseClinicWorkbook(
  file: File,
  existingReservations: Reservation[] = [],
): Promise<WorkbookParseResult> {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false })

  const existingKeys = new Set(
    existingReservations.map(
      (r) => `${r.reservation_date}|${r.time_slot}|${r.patient_name.trim()}`,
    ),
  )

  const summaries: SheetParseSummary[] = []
  const allReservations: ParsedImportReservation[] = []
  const allNotices: ParsedImportNotice[] = []

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue

    const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
    })

    expandMergedValues(sheet, grid)

    const detected = detectHeaderAndColumns(grid)
    const detectedYear = detectYearFromSheetName(sheetName)
    const detectedMonth = detectMonthFromSheetName(sheetName)

    if (!detected) {
      summaries.push({
        sheetName,
        selected: false,
        reservationCount: 0,
        noticeCount: 0,
        skippedRows: grid.length,
        detectedYear,
        warnings: ['예약표 헤더(고객명/연락처/시술내용)를 찾지 못했습니다.'],
      })
      continue
    }

    const { headerRowIdx, map } = detected
    let currentDate: string | null = null
    let lastTime = '09:30'
    let resCount = 0
    let noticeCount = 0
    let skippedRows = 0
    const warnings: string[] = []

    for (let r = headerRowIdx + 1; r < grid.length; r++) {
      const row = grid[r] || []

      // 1. 날짜 갱신
      const dateRaw = getPreferredRawValue(row, map.dateCols)
      const parsedDate = parseExcelDate(dateRaw, detectedYear, detectedMonth)
      if (parsedDate) {
        currentDate = parsedDate
      }

      // 2. 시간 갱신
      const timeRaw = getPreferredRawValue(row, map.timeCols)
      const parsedTime = parseExcelTime(timeRaw)
      if (parsedTime) {
        lastTime = parsedTime
      }

      if (!currentDate) {
        skippedRows++
        continue
      }

      const referrer = getPreferredCellValue(row, map.referrerCols)
      const patientName = getPreferredCellValue(row, map.nameCols)
      const gender = parseGender(getPreferredCellValue(row, map.genderCols))
      const birthDate = getPreferredCellValue(row, map.birthCols)
      const phone = formatPhoneNumber(getPreferredCellValue(row, map.phoneCols))
      const notes = getPreferredCellValue(row, map.notesCols)
      const paymentNote = getPreferredCellValue(row, map.paymentCols)
      const treatment = getPreferredCellValue(row, map.treatmentCols)
      const confirmRaw = getPreferredCellValue(row, map.confirmCols)
      const statusRaw = getPreferredCellValue(row, map.statusCols)

      // 완전히 빈 슬롯 스킵
      if (!patientName && !referrer && !treatment && !notes && !paymentNote) {
        skippedRows++
        continue
      }

      // 3. 공지 배너 행 판별 (예: "첨단재생 실사로 오전진료만 합니다.", "김민경 선생님 휴무입니다.")
      const combinedInfo = [referrer, patientName, notes, paymentNote, treatment]
        .filter(Boolean)
        .join(' ')
      const looksLikeNotice =
        !phone &&
        !gender &&
        !confirmRaw &&
        !statusRaw &&
        /(휴무|휴진|오전\s*진료만|오후\s*진료만|잡지\s*마세요|실사로)/.test(combinedInfo) &&
        combinedInfo.length >= 6

      if (looksLikeNotice) {
        allNotices.push({
          sheetName,
          rowNumber: r + 1,
          notice_date: currentDate,
          content: combinedInfo,
          restriction: inferNoticeRestriction(combinedInfo),
        })
        noticeCount++
        continue
      }

      // 고객명이 비어있지만 시술내용/참고사항만 있는 경우(이름 미기입 메모 등) 처리
      const finalName = patientName || (treatment ? '(고객명 미기입)' : '')
      if (!finalName) {
        skippedRows++
        continue
      }

      const timeSlot = parsedTime || lastTime || '09:30'
      const confirmStatus = parseConfirmStatus(confirmRaw)
      const treatmentStatus = parseTreatmentStatus(statusRaw)
      const highlightType = inferHighlight(notes, treatment, finalName)
      const isPrepaid = inferPrepaid(paymentNote, notes)

      const dupKey = `${currentDate}|${timeSlot}|${finalName}`

      allReservations.push({
        sheetName,
        rowNumber: r + 1,
        reservation_date: currentDate,
        time_slot: timeSlot,
        referrer,
        patient_name: finalName,
        gender,
        birth_date: birthDate,
        phone,
        notes,
        payment_note: paymentNote,
        is_prepaid: isPrepaid,
        treatment,
        highlight_type: highlightType,
        confirm_status: confirmStatus,
        treatment_status: treatmentStatus,
        isDuplicate: existingKeys.has(dupKey),
      })
      resCount++
    }

    if (sheetName.includes('숨김')) {
      warnings.push('숨김 표시된 탭입니다. 필요 시에만 선택하세요.')
    }

    summaries.push({
      sheetName,
      selected: resCount > 0 && !sheetName.includes('숨김'),
      reservationCount: resCount,
      noticeCount,
      skippedRows,
      detectedYear,
      warnings,
    })
  }

  return {
    summaries,
    reservations: allReservations,
    notices: allNotices,
  }
}
