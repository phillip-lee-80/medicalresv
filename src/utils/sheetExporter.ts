import * as XLSX from 'xlsx'
import type { Reservation } from '@/types'
import { formatShortDate, getKoreanWeekday } from '@/utils/dates'

function statusToSheetSymbol(val: string): string {
  if (val === 'confirmed' || val === 'completed') return 'V'
  if (val === 'cancelled') return '취소'
  return ''
}

export function exportReservationsToExcel(reservations: Reservation[], label: string) {
  const sorted = [...reservations].sort((a, b) => {
    if (a.reservation_date !== b.reservation_date) {
      return a.reservation_date.localeCompare(b.reservation_date)
    }
    return a.time_slot.localeCompare(b.time_slot)
  })

  const rows = [
    ['봄드림_항노화센터 방문예약 LIST', '', '', '', '', '', '', '', '', '', '', '', ''],
    [
      '요일',
      'Date',
      'Time',
      '예약자(소개자)',
      '고객명',
      '성별',
      '생년월일',
      '연락처',
      '참고사항',
      '비고(결제)',
      '시술내용',
      '예약확정',
      '시술여부',
    ],
    ...sorted.map((r) => [
      getKoreanWeekday(r.reservation_date),
      formatShortDate(r.reservation_date),
      r.time_slot,
      r.referrer,
      r.patient_name,
      r.gender,
      r.birth_date,
      r.phone,
      r.notes,
      r.payment_note,
      r.treatment,
      statusToSheetSymbol(r.confirm_status),
      statusToSheetSymbol(r.treatment_status),
    ]),
  ]

  const worksheet = XLSX.utils.aoa_to_sheet(rows)
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 8 },
    { wch: 8 },
    { wch: 14 },
    { wch: 12 },
    { wch: 6 },
    { wch: 12 },
    { wch: 15 },
    { wch: 20 },
    { wch: 22 },
    { wch: 36 },
    { wch: 10 },
    { wch: 10 },
  ]

  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, label.slice(0, 31) || '예약리스트')
  XLSX.writeFile(workbook, `봄드림_방문예약_${label}.xlsx`)
}
