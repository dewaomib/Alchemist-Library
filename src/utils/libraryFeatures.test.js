import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeKtaValidity,
  extractMemberCodeFromScan,
  getMemberInitials,
  getMemberQrValue
} from './ktaUtils.js';
import { buildVisitorAnalytics } from './visitorUtils.js';
import {
  buildClearanceVerifyUrl,
  evaluateMemberClearance,
  formatClearanceLetterNumber
} from './clearanceUtils.js';
import {
  buildLoanReminderTemplate,
  buildWhatsAppDirectLink,
  calculateLoanFine,
  createWhatsAppDispatcher,
  getDueStatusIndicator,
  normalizeWhatsAppPhone
} from '../services/whatsappService.js';

// =========================================================================
// 1. KTA DIGITAL & QR CODE TESTS
// =========================================================================
test('getMemberQrValue prioritizes NISN text, then cardCode, then username', () => {
  assert.equal(
    getMemberQrValue({ nisn: '0061234501', cardCode: 'ARC-089', username: 'arya' }),
    '0061234501'
  );
  assert.equal(
    getMemberQrValue({ nisn: '', cardCode: 'GURU-01', username: 'hendra' }),
    'GURU-01'
  );
  assert.equal(getMemberQrValue({ username: 'admin' }), 'admin');
});

test('extractMemberCodeFromScan parses plain NISN, structured KTA string, and JSON QR', () => {
  assert.equal(extractMemberCodeFromScan('0081234567'), '0081234567');
  assert.equal(extractMemberCodeFromScan('KTA|NISN:0061234501|ID:ARC-089'), '0061234501');
  assert.equal(extractMemberCodeFromScan('{"nisn":"0051234505","id":"u1"}'), '0051234505');
  assert.equal(extractMemberCodeFromScan('  ARC-2026-089  '), 'ARC-2026-089');
});

test('computeKtaValidity computes grade-based expiry and getMemberInitials extracts 2 letters', () => {
  const ref = new Date(2026, 7, 15); // Agustus 2026 (TA 2026/2027)
  assert.equal(computeKtaValidity({ role: 'siswa', kelas: '10' }, ref).validUntilISO, '2029-06-30');
  assert.equal(computeKtaValidity({ role: 'siswa', kelas: '11' }, ref).validUntilISO, '2028-06-30');
  assert.equal(computeKtaValidity({ role: 'siswa', kelas: '12' }, ref).validUntilISO, '2027-06-30');
  assert.equal(getMemberInitials('Arya Pendragon'), 'AP');
  assert.equal(getMemberInitials('Nadia Putri Lestari'), 'NL');
});

// =========================================================================
// 2. BUKU TAMU / VISITOR ANALYTICS TESTS
// =========================================================================
test('buildVisitorAnalytics aggregates daily, monthly, class, purpose, and QR share', () => {
  const now = new Date(2026, 11, 1, 10, 0, 0); // 1 Des 2026
  const logs = [
    {
      id: 'v1',
      userId: 'u1',
      nama_pengunjung: 'Arya',
      kategori_pengunjung: 'SISWA',
      jenjang: 'SMK',
      kelas: '10',
      kelas_label: 'SMK Kelas 10 TKJ 1',
      tujuan: 'Membaca di Tempat',
      metode_checkin: 'QR_SCAN',
      waktu_kunjungan: '2026-12-01T08:15:00'
    },
    {
      id: 'v2',
      userId: 'u2',
      nama_pengunjung: 'Nadia',
      kategori_pengunjung: 'SISWA',
      jenjang: 'SMK',
      kelas: '10',
      kelas_label: 'SMK Kelas 10 TKJ 1',
      tujuan: 'Mengerjakan Tugas',
      metode_checkin: 'MANUAL',
      waktu_kunjungan: '2026-12-01T09:00:00'
    },
    {
      id: 'v3',
      userId: null,
      nama_pengunjung: 'Bapak Pengawas',
      kategori_pengunjung: 'TAMU_UMUM',
      kelas_label: 'Dinas Pendidikan',
      tujuan: 'Lainnya',
      metode_checkin: 'GUEST_FORM',
      waktu_kunjungan: '2026-11-28T11:00:00'
    }
  ];

  const stats = buildVisitorAnalytics(logs, { now, dailyDays: 7, months: 6 });
  assert.equal(stats.totalVisits, 3);
  assert.equal(stats.uniqueVisitors, 3);
  assert.equal(stats.todayVisits, 2);
  assert.equal(stats.qrVisits, 1);
  assert.equal(stats.guestVisits, 1);
  assert.equal(stats.classBreakdown[0].label, 'SMK Kelas 10 TKJ 1');
  assert.equal(stats.classBreakdown[0].count, 2);
  assert.equal(stats.dailySeries.length, 7);
  assert.equal(stats.monthlySeries.length, 6);
});

// =========================================================================
// 3. SURAT BEBAS PUSTAKA VALIDATION TESTS
// =========================================================================
test('evaluateMemberClearance allows clearance only when zero active loans and zero unpaid fines', () => {
  const now = new Date(2026, 11, 1);
  const student = { id: 'u1', name: 'Arya Pendragon', nisn: '0061234501' };

  // Eligible: all returned & paid
  const okEval = evaluateMemberClearance(
    student,
    [
      {
        id: 'l1',
        status: 'returned',
        dbStatus: 'RETURNED',
        dueDate: '2026-11-20',
        returnedAt: '2026-11-19',
        denda_nominal: 0,
        denda_lunas: true
      }
    ],
    now
  );
  assert.equal(okEval.eligible, true);
  assert.equal(okEval.totalUnpaidFine, 0);

  // Blocked by active overdue loan
  const blockedActive = evaluateMemberClearance(
    student,
    [
      {
        id: 'l2',
        status: 'approved',
        dbStatus: 'ACTIVE',
        bookTitle: 'Jaringan Komputer',
        dueDate: '2026-11-28',
        quantity: 1
      }
    ],
    now
  );
  assert.equal(blockedActive.eligible, false);
  assert.equal(blockedActive.activeLoans.length, 1);
  assert.equal(blockedActive.totalUnpaidFine, 3000); // 3 days * Rp 1.000

  // Blocked by returned late unpaid fine
  const blockedFine = evaluateMemberClearance(
    student,
    [
      {
        id: 'l3',
        status: 'returned',
        dbStatus: 'RETURNED',
        bookTitle: 'Fisika Dasar',
        dueDate: '2026-11-10',
        returnedAt: '2026-11-15',
        denda_nominal: 5000,
        denda_lunas: false
      }
    ],
    now
  );
  assert.equal(blockedFine.eligible, false);
  assert.equal(blockedFine.unpaidFineLoans.length, 1);
  assert.equal(blockedFine.totalUnpaidFine, 5000);
});

test('formatClearanceLetterNumber & buildClearanceVerifyUrl produce valid formats', () => {
  assert.equal(
    formatClearanceLetterNumber(7, new Date(2026, 11, 1)),
    '421.3/007/SBP-PERPUS/XII/2026'
  );
  assert.equal(
    buildClearanceVerifyUrl('SBP-2026-A1B2C3', 'https://perpus.school.id/'),
    'https://perpus.school.id/?verify-sbp=SBP-2026-A1B2C3'
  );
});

// =========================================================================
// 4. WHATSAPP REMINDER SERVICE & FINE CALCULATION TESTS
// =========================================================================
test('normalizeWhatsAppPhone standardizes Indonesian numbers to 628xxx', () => {
  assert.equal(normalizeWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('81234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('62081234567890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone(''), '');
});

test('WhatsApp reminder template includes student, book, borrow date, due date, and overdue fine', async () => {
  const now = new Date(2026, 11, 5); // 5 Des 2026
  const loan = {
    id: 'loan-99',
    borrowerName: 'Arya Pendragon',
    className: 'SMK Kelas 10 TKJ 1',
    bookTitle: 'Administrasi Infrastruktur Jaringan',
    kodeBuku: 'BK-TKJ-111',
    borrowedDateISO: '2026-11-24',
    dueDate: '2026-12-01',
    status: 'approved'
  };

  const fine = calculateLoanFine(loan, now);
  assert.equal(fine.overdueDays, 4);
  assert.equal(fine.amount, 4000);

  const indicator = getDueStatusIndicator(loan, now);
  assert.equal(indicator.key, 'overdue');
  assert.equal(indicator.fineAmount, 4000);

  const message = buildLoanReminderTemplate({ loan, now });
  assert.match(message, /Arya Pendragon/);
  assert.match(message, /Administrasi Infrastruktur Jaringan/);
  assert.match(message, /24 November 2026/);
  assert.match(message, /01 Desember 2026/);
  assert.match(message, /Estimasi Denda Keterlambatan.*Rp 4\.000/);

  const link = buildWhatsAppDirectLink('081234567801', message);
  assert.ok(link.startsWith('https://wa.me/6281234567801?text='));

  const dispatcher = createWhatsAppDispatcher({ provider: 'wa_me' });
  const dispatched = await dispatcher.sendReminder({
    phone: '081234567801',
    message,
    openInBrowser: false
  });
  assert.equal(dispatched.ok, true);
  assert.equal(dispatched.phone, '6281234567801');
  assert.equal(dispatched.url, link);
});
