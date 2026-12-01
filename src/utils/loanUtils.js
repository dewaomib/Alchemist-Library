/**
 * Aturan sirkulasi, status jatuh tempo, dan pengingat WhatsApp.
 * Semua tanggal diperlakukan sebagai tanggal lokal (bukan UTC) agar
 * status H-1 / terlambat tidak bergeser satu hari di zona waktu Indonesia.
 */

import {
  buildLoanReminderTemplate,
  buildWhatsAppDirectLink,
  calculateLoanFine,
  FINE_PER_DAY_RP,
  formatRupiah,
  getDueStatusIndicator,
  normalizeWhatsAppPhone as normalizeWaPhoneCore
} from '../services/whatsappService.js';

export const LIBRARY_NAME = 'Perpustakaan SMA Nusantara';
export const LIBRARY_TAGLINE = 'The Grand Alchemist\u2019s Archive';
export { FINE_PER_DAY_RP, formatRupiah, calculateLoanFine };

export const STUDENT_LOAN_DAYS = 7;
export const TEACHER_LOAN_DAYS_OPTIONS = [14, 21, 30];
export const DEFAULT_TEACHER_LOAN_DAYS = 14;

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des'
];

const LONG_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

const MONTH_LOOKUP = {
  jan: 0,
  januari: 0,
  feb: 1,
  februari: 1,
  mar: 2,
  maret: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  jul: 6,
  juli: 6,
  agu: 7,
  ags: 7,
  agustus: 7,
  aug: 7,
  sep: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  nov: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11
};

export function startOfDay(value = new Date()) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(value, amount) {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  date.setDate(date.getDate() + Number(amount || 0));
  return date;
}

export function toISODate(value) {
  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateValue(value) {
  if (!value) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  const text = String(value).trim();
  if (!text) return null;

  // ISO: 2026-11-17 atau 2026-11-17T08:30:00Z
  let match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  // 17 Nov 2026 / 17 November 2026
  match = text.match(/^(\d{1,2})\s+([A-Za-z\u00C0-\u024F]+)\s+(\d{4})$/);
  if (match) {
    const monthIndex = MONTH_LOOKUP[match[2].toLowerCase()];
    if (monthIndex !== undefined) {
      return new Date(Number(match[3]), monthIndex, Number(match[1]));
    }
  }

  // 17/11/2026 atau 17-11-2026
  match = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (match) {
    return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function formatDateID(value, variant = 'short') {
  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date) return '-';
  const months = variant === 'long' ? LONG_MONTHS : SHORT_MONTHS;
  return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatDateFullID(value) {
  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date) return '-';
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return `${dayNames[date.getDay()]}, ${formatDateID(date, 'long')}`;
}

export function getDaysBetween(fromValue, toValue) {
  const from = parseDateValue(fromValue);
  const to = parseDateValue(toValue);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

export function getDaysUntil(dueDate, fromDate = new Date()) {
  return getDaysBetween(startOfDay(fromDate), dueDate);
}

export function getLoanDurationDays(role = 'siswa', requestedDays) {
  if (role === 'guru') {
    const numeric = Number(requestedDays);
    return TEACHER_LOAN_DAYS_OPTIONS.includes(numeric)
      ? numeric
      : DEFAULT_TEACHER_LOAN_DAYS;
  }
  return STUDENT_LOAN_DAYS;
}

export function getReturnedLateDays(loan) {
  if (!loan || (!loan.returnedAt && !loan.returned_at)) return 0;
  const returned = loan.returnedAt || loan.returned_at;
  const due = loan.dueDate || loan.due_date;
  if (!returned || !due) return 0;
  return Math.max(0, getDaysBetween(due, returned));
}

/**
 * Status otomatis untuk tampilan & laporan.
 * tone: emerald (aktif), amber (H-1 / menunggu), rose (terlambat / ditolak),
 * slate (selesai).
 */
export function getLoanTiming(loan, now = new Date()) {
  return getDueStatusIndicator(loan, now, FINE_PER_DAY_RP);
}

export function getLoanStatusPriority(loan) {
  const timing = getLoanTiming(loan);
  if (timing.key === 'overdue') return 0;
  if (timing.key === 'due_soon') return 1;
  if (timing.key === 'active') return 2;
  if (timing.key === 'pending') return 3;
  return 4;
}

export function normalizeWhatsAppPhone(phone) {
  return normalizeWaPhoneCore(phone);
}

export function getContactOptions(loan, member) {
  const studentPhone = normalizeWhatsAppPhone(
    loan?.borrowerPhone || loan?.borrower_phone || member?.phone
  );
  const guardianPhone = normalizeWhatsAppPhone(
    loan?.guardianPhone || loan?.guardian_phone || member?.guardianPhone
  );
  const homeroomPhone = normalizeWhatsAppPhone(
    loan?.homeroomPhone || loan?.homeroom_phone || member?.homeroomPhone
  );

  return [
    {
      id: 'student',
      label: 'Siswa / Peminjam',
      name: member?.name || loan?.borrowerName || loan?.requesterName || 'Peminjam',
      phone: studentPhone,
      description: studentPhone ? `+${studentPhone}` : 'Nomor belum tersedia'
    },
    {
      id: 'guardian',
      label: 'Orang Tua / Wali',
      name:
        loan?.guardianName ||
        member?.guardianName ||
        'Orang Tua / Wali',
      phone: guardianPhone,
      description: guardianPhone ? `+${guardianPhone}` : 'Nomor belum tersedia'
    },
    {
      id: 'homeroom',
      label: 'Wali Kelas',
      name:
        loan?.homeroomName ||
        member?.homeroomName ||
        'Wali Kelas',
      phone: homeroomPhone,
      description: homeroomPhone ? `+${homeroomPhone}` : 'Nomor belum tersedia'
    }
  ].filter((option) => option.phone);
}

export function buildReminderMessage({
  loan,
  book,
  member,
  recipient = 'student',
  libraryName = LIBRARY_NAME
}) {
  return buildLoanReminderTemplate({
    loan,
    book,
    member,
    recipient,
    libraryName,
    finePerDay: FINE_PER_DAY_RP
  });
}

export function buildWhatsAppUrl(phone, message) {
  return buildWhatsAppDirectLink(phone, message);
}

export function getClassLevel(className = '') {
  const value = String(className).toUpperCase();
  if (/\bXII\b/.test(value)) return 'XII';
  if (/\bXI\b/.test(value)) return 'XI';
  if (/\bX\b/.test(value)) return 'X';
  if (/GURU|MENTOR|FAKULTAS|DEWAN/.test(value)) return 'Guru';
  return 'Lainnya';
}

export function getMonthKey(value) {
  const date = value instanceof Date ? value : parseDateValue(value);
  if (!date) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthID(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return 'Semua Periode';
  const [year, month] = monthKey.split('-').map(Number);
  return `${LONG_MONTHS[month - 1]} ${year}`;
}

export function getMonthOptions(count = 18) {
  const now = new Date();
  const options = [];
  for (let index = 0; index < count; index += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    options.push({ key, label: formatMonthID(key) });
  }
  return options;
}

export function isLoanInMonth(loan, monthKey) {
  if (!monthKey) return true;
  const borrowed = loan?.borrowedDateISO || loan?.borrowed_date || loan?.borrowedDate;
  return getMonthKey(borrowed) === monthKey;
}

export function sortLoansByUrgency(loans = []) {
  return [...loans].sort((a, b) => {
    const priority = getLoanStatusPriority(a) - getLoanStatusPriority(b);
    if (priority !== 0) return priority;
    return String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
  });
}
