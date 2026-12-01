/**
 * Validasi status Surat Keterangan Bebas Pustaka (SBP) & Generator PDF resmi.
 * Terintegrasi otomatis dengan Pengaturan Identitas & Kop Surat Sekolah Dinamis (`school_settings`),
 * termasuk logo instansi, logo sekolah, tanda tangan PNG transparan, dan stempel perpustakaan.
 */
import {
  calculateLoanFine,
  FINE_PER_DAY_RP,
  formatIndonesianDate,
  formatRupiah
} from '../services/whatsappService.js';
import {
  buildSchoolLetterheadConfig,
  DEFAULT_SCHOOL_SETTINGS
} from './schoolSettingsUtils.js';
import { prepareImageForPdf } from './ktaUtils.js';

export const ROMAN_MONTHS = [
  'I', 'II', 'III', 'IV', 'V', 'VI',
  'VII', 'VIII', 'IX', 'X', 'XI', 'XII'
];

export const SCHOOL_LETTERHEAD_DEFAULTS = buildSchoolLetterheadConfig(DEFAULT_SCHOOL_SETTINGS);

/**
 * Bangun nomor surat otomatis resmi, contoh: 421.3/001/SBP-PERPUS/XII/2026
 */
export function formatClearanceLetterNumber(sequence = 1, date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const seq = String(Math.max(1, Number(sequence) || 1)).padStart(3, '0');
  const romanMonth = ROMAN_MONTHS[d.getMonth()] || 'I';
  const year = d.getFullYear();
  return `421.3/${seq}/SBP-PERPUS/${romanMonth}/${year}`;
}

/**
 * Evaluasi kelayakan bebas pustaka untuk seorang anggota berdasarkan riwayat peminjamannya.
 */
export function evaluateMemberClearance(
  member,
  memberLoans = [],
  now = new Date(),
  finePerDay = FINE_PER_DAY_RP
) {
  const safeLoans = Array.isArray(memberLoans) ? memberLoans : [];

  const activeLoans = [];
  const pendingLoans = [];
  const unpaidFineLoans = [];

  for (const loan of safeLoans) {
    const dbStatus = String(loan.dbStatus || loan.status || '').toUpperCase();
    const fine = calculateLoanFine(loan, now, finePerDay);

    if (dbStatus === 'ACTIVE' || dbStatus === 'OVERDUE' || dbStatus === 'APPROVED') {
      activeLoans.push({
        id: loan.id,
        bookId: loan.bookId,
        kodeBuku: loan.kodeBuku || loan.book?.kode_buku || '-',
        bookTitle: loan.bookTitle || loan.book?.judul || 'Buku Perpustakaan',
        quantity: Number(loan.quantity ?? loan.jumlah_eksemplar ?? 1),
        borrowedDate: loan.borrowedDate || formatIndonesianDate(loan.tanggal_pinjam, 'short'),
        dueDate: loan.dueDate || loan.jatuh_tempo || null,
        dueDateFormatted: formatIndonesianDate(loan.dueDate || loan.jatuh_tempo, 'short'),
        overdueDays: fine.overdueDays,
        fineAmount: fine.amount,
        formattedFine: fine.formattedAmount
      });
    } else if (dbStatus === 'PENDING') {
      pendingLoans.push({
        id: loan.id,
        bookId: loan.bookId,
        kodeBuku: loan.kodeBuku || loan.book?.kode_buku || '-',
        bookTitle: loan.bookTitle || loan.book?.judul || 'Buku Perpustakaan',
        quantity: Number(loan.quantity ?? loan.jumlah_eksemplar ?? 1),
        borrowedDate: loan.borrowedDate || formatIndonesianDate(loan.tanggal_pinjam, 'short')
      });
    } else if (dbStatus === 'RETURNED' && fine.unpaidAmount > 0) {
      unpaidFineLoans.push({
        id: loan.id,
        bookId: loan.bookId,
        kodeBuku: loan.kodeBuku || loan.book?.kode_buku || '-',
        bookTitle: loan.bookTitle || loan.book?.judul || 'Buku Perpustakaan',
        returnedAt: loan.returnedAt || loan.tanggal_kembali || null,
        returnedFormatted: formatIndonesianDate(loan.returnedAt || loan.tanggal_kembali, 'short'),
        overdueDays: fine.overdueDays,
        unpaidAmount: fine.unpaidAmount,
        formattedFine: fine.formattedUnpaid
      });
    }
  }

  const activeOverdueFineTotal = activeLoans.reduce((sum, l) => sum + l.fineAmount, 0);
  const recordedUnpaidFineTotal = unpaidFineLoans.reduce((sum, l) => sum + l.unpaidAmount, 0);
  const totalUnpaidFine = activeOverdueFineTotal + recordedUnpaidFineTotal;
  const totalActiveBooks = activeLoans.reduce((sum, l) => sum + l.quantity, 0);
  const totalReturnedLoans = safeLoans.filter(
    (l) => String(l.dbStatus || l.status || '').toUpperCase() === 'RETURNED'
  ).length;

  const eligible =
    activeLoans.length === 0 &&
    pendingLoans.length === 0 &&
    totalUnpaidFine === 0;

  return {
    eligible,
    member: member || null,
    activeLoans,
    pendingLoans,
    unpaidFineLoans,
    totalActiveBooks,
    totalReturnedLoans,
    activeOverdueFineTotal,
    recordedUnpaidFineTotal,
    totalUnpaidFine,
    formattedTotalUnpaidFine: formatRupiah(totalUnpaidFine),
    finePerDay,
    checkedAt: (now instanceof Date ? now : new Date(now)).toISOString()
  };
}

/**
 * Bangun URL verifikasi keaslian Surat Bebas Pustaka yang ditanamkan ke QR Code surat.
 */
export function buildClearanceVerifyUrl(verifyCode, origin = '') {
  const cleanCode = encodeURIComponent(String(verifyCode || '').trim());
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}` : '');
  if (!baseOrigin) return `VERIFY-SBP:${verifyCode}`;
  const cleanBase = baseOrigin.replace(/\?.*$/, '');
  return `${cleanBase}?verify-sbp=${cleanCode}`;
}

/**
 * Generate & unduh dokumen PDF resmi Surat Keterangan Bebas Pustaka (A4 siap cetak)
 * dengan Kop Surat Sekolah dinamis, Logo Instansi/Sekolah, Tanda Tangan & Stempel PNG.
 */
export async function downloadClearanceCertificatePdf({
  certificate,
  member,
  schoolSettings,
  school,
  verifyUrl
}) {
  const [{ jsPDF }, QRCodeMod] = await Promise.all([
    import('jspdf'),
    import('qrcode')
  ]);
  const QRCode = QRCodeMod.default || QRCodeMod;

  const letterhead = schoolSettings
    ? buildSchoolLetterheadConfig(schoolSettings)
    : school && school.schoolName
      ? { ...SCHOOL_LETTERHEAD_DEFAULTS, ...school }
      : SCHOOL_LETTERHEAD_DEFAULTS;

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = 210;
  const marginX = 20;
  const contentW = pageWidth - marginX * 2;

  const letterNumber =
    certificate?.nomor_surat ||
    certificate?.letterNumber ||
    formatClearanceLetterNumber(1, new Date());
  const verifyCode =
    certificate?.kode_verifikasi ||
    certificate?.verifyCode ||
    `SBP-${Date.now().toString(36).toUpperCase()}`;
  const issuedDate = certificate?.tanggal_terbit || certificate?.issuedAt || new Date();
  const formattedIssuedDate = formatIndonesianDate(issuedDate, 'long');
  const finalVerifyUrl = verifyUrl || buildClearanceVerifyUrl(verifyCode);

  const [qrDataUrl, logoInstansiAsset, logoSekolahAsset, signatureAsset, stampAsset] =
    await Promise.all([
      QRCode.toDataURL(finalVerifyUrl, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#0F172A', light: '#FFFFFF' }
      }),
      letterhead.logoInstansi ? prepareImageForPdf(letterhead.logoInstansi) : Promise.resolve(null),
      letterhead.logoSekolah ? prepareImageForPdf(letterhead.logoSekolah) : Promise.resolve(null),
      letterhead.signatureImage
        ? prepareImageForPdf(letterhead.signatureImage)
        : Promise.resolve(null),
      letterhead.stampImage ? prepareImageForPdf(letterhead.stampImage) : Promise.resolve(null)
    ]);

  // 1. KOP SURAT SEKOLAH RESMI (DINAMIS)
  const hasBothLogos = Boolean(logoInstansiAsset && logoSekolahAsset);
  const hasLeftOnly = Boolean((logoInstansiAsset && !logoSekolahAsset) || (!logoInstansiAsset && logoSekolahAsset));

  if (hasBothLogos) {
    // Logo Instansi di sisi kiri, Logo Sekolah di sisi kanan
    try {
      doc.addImage(logoInstansiAsset.dataUrl, logoInstansiAsset.format, marginX, 13, 21, 21);
    } catch {}
    try {
      doc.addImage(
        logoSekolahAsset.dataUrl,
        logoSekolahAsset.format,
        pageWidth - marginX - 21,
        13,
        21,
        21
      );
    } catch {}
  } else if (hasLeftOnly) {
    const singleLogo = logoSekolahAsset || logoInstansiAsset;
    try {
      doc.addImage(singleLogo.dataUrl, singleLogo.format, marginX, 13, 22, 22);
    } catch {}
  } else {
    // Emblem placeholder rapi bila admin belum mengunggah logo
    doc.setDrawColor(30, 41, 59);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(marginX, 14, 22, 22, 3, 3, 'FD');
    doc.setDrawColor(180, 142, 42);
    doc.setLineWidth(0.5);
    doc.roundedRect(marginX + 1.5, 15.5, 19, 19, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text('LOGO', marginX + 11, 24, { align: 'center' });
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('SEKOLAH', marginX + 11, 28.5, { align: 'center' });
  }

  // Teks Kop Surat tengah
  const centerX = hasBothLogos ? pageWidth / 2 : pageWidth / 2 + 8;
  const maxKopWidth = hasBothLogos ? contentW - 48 : contentW - 28;

  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const foundationLine =
    doc.splitTextToSize(String(letterhead.foundation || '').toUpperCase(), maxKopWidth)[0] || '';
  doc.text(foundationLine, centerX, 17.5, { align: 'center' });

  doc.setFontSize(14.5);
  doc.setTextColor(15, 23, 42);
  const schoolLine =
    doc.splitTextToSize(String(letterhead.schoolName || '').toUpperCase(), maxKopWidth)[0] || '';
  doc.text(schoolLine, centerX, 23.5, { align: 'center' });

  doc.setFontSize(9.2);
  doc.setTextColor(37, 99, 235);
  const libLine =
    doc.splitTextToSize(String(letterhead.libraryName || '').toUpperCase(), maxKopWidth)[0] || '';
  doc.text(libLine, centerX, 28.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  const addrLine = doc.splitTextToSize(String(letterhead.address || ''), maxKopWidth)[0] || '';
  doc.text(addrLine, centerX, 33, { align: 'center' });

  if (letterhead.contact) {
    doc.setFontSize(7.4);
    const contactLine = doc.splitTextToSize(String(letterhead.contact), maxKopWidth)[0] || '';
    doc.text(contactLine, centerX, 36.8, { align: 'center' });
  }

  // Garis ganda kop surat resmi
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.95);
  doc.line(marginX, 40, pageWidth - marginX, 40);
  doc.setLineWidth(0.28);
  doc.line(marginX, 41.4, pageWidth - marginX, 41.4);

  // 2. JUDUL SURAT & NOMOR SURAT
  let y = 52;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  const titleText = 'SURAT KETERANGAN BEBAS PUSTAKA';
  doc.text(titleText, pageWidth / 2, y, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setLineWidth(0.45);
  doc.line(pageWidth / 2 - titleWidth / 2, y + 1.5, pageWidth / 2 + titleWidth / 2, y + 1.5);

  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  doc.text(`Nomor: ${letterNumber}`, pageWidth / 2, y, { align: 'center' });

  // 3. PARAGRAF PEMBUKA
  y += 13;
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const intro =
    `Yang bertanda tangan di bawah ini, Kepala Perpustakaan ${letterhead.schoolName}, menerangkan dengan sesungguhnya bahwa peserta didik / anggota perpustakaan berikut:`;
  const introLines = doc.splitTextToSize(intro, contentW);
  doc.text(introLines, marginX, y);
  y += introLines.length * 5.6 + 5;

  // 4. KOTAK IDENTITAS SISWA
  const studentName = member?.name || member?.nama || '-';
  const studentNisn = member?.nisn || '-';
  const studentCard = member?.cardCode || member?.guildId || member?.username || '-';
  const studentClass =
    member?.className ||
    member?.classLabel ||
    `${member?.jenjang || 'SMK'} Kelas ${member?.kelas || '-'}`;
  const studentMajor =
    member?.jurusan && member.jurusan !== 'Semua Jurusan'
      ? member.jurusan
      : member?.jenjang || 'Reguler';

  const identityRows = [
    ['Nama Lengkap', studentName],
    ['NISN', studentNisn],
    ['ID Kartu Anggota', studentCard],
    ['Jenjang / Kelas', studentClass],
    ['Jurusan / Program', studentMajor],
    ['Status Keanggotaan', 'Aktif Terdaftar']
  ];

  const boxHeight = identityRows.length * 7.8 + 8;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, boxHeight, 2.5, 2.5, 'FD');

  let rowY = y + 7.8;
  identityRows.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(label, marginX + 6, rowY);
    doc.text(':', marginX + 50, rowY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(String(val), marginX + 54, rowY);
    rowY += 7.8;
  });

  y += boxHeight + 9;

  // 5. PERNYATAAN BEBAS TANGGUNGAN
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const statement1 =
    'Berdasarkan verifikasi otomatis pada sistem pangkalan data sirkulasi perpustakaan per tanggal diterbitkannya surat ini, yang bersangkutan dinyatakan:';
  const stmt1Lines = doc.splitTextToSize(statement1, contentW);
  doc.text(stmt1Lines, marginX, y);
  y += stmt1Lines.length * 5.6 + 4;

  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.5);
  doc.roundedRect(marginX, y, contentW, 20, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(4, 120, 87);
  doc.text('BEBAS TANGGUNGAN PERPUSTAKAAN', pageWidth / 2, y + 8.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(6, 95, 70);
  doc.text(
    'Pinjaman Buku Aktif: 0 Eksemplar   •   Tunggakan Denda Keterlambatan: Rp 0',
    pageWidth / 2,
    y + 15,
    { align: 'center' }
  );

  y += 27;

  const closing =
    'Demikian Surat Keterangan Bebas Pustaka ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya (keperluan kelulusan, pengambilan ijazah/SKL, mutasi sekolah, maupun administrasi akademik lainnya).';
  const closingLines = doc.splitTextToSize(closing, contentW);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(closingLines, marginX, y);

  // 6. AREA BAWAH: QR VALIDASI (KIRI) & TANDA TANGAN + STEMPEL KEPALA PERPUSTAKAAN (KANAN)
  const footerY = Math.max(y + closingLines.length * 5.6 + 12, 210);

  // Kiri: QR Code Validasi Keaslian
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, footerY, 72, 44, 2.5, 2.5, 'FD');
  doc.addImage(qrDataUrl, 'PNG', marginX + 3.5, footerY + 4, 26, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text('VALIDASI KEASLIAN', marginX + 32, footerY + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  const qrNote = doc.splitTextToSize(
    'Pindai QR Code ini untuk memverifikasi keaslian surat pada sistem perpustakaan.',
    37
  );
  doc.text(qrNote, marginX + 32, footerY + 13.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(37, 99, 235);
  doc.text(`Kode: ${verifyCode}`, marginX + 3.5, footerY + 35.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Terbit: ${formattedIssuedDate}`, marginX + 3.5, footerY + 40.2);

  // Kanan: Kolom Tanda Tangan & Stempel Kepala Perpustakaan
  const sigX = pageWidth - marginX - 72;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`${letterhead.city}, ${formattedIssuedDate}`, sigX, footerY + 4);
  doc.text('Kepala Perpustakaan,', sigX, footerY + 10);

  // Stempel PNG transparan (overlay sisi kiri tanda tangan)
  if (stampAsset?.dataUrl) {
    try {
      doc.addImage(stampAsset.dataUrl, stampAsset.format, sigX - 7, footerY + 11, 25, 25);
    } catch {}
  }

  // Tanda tangan PNG transparan Kepala Perpustakaan
  if (signatureAsset?.dataUrl) {
    try {
      doc.addImage(signatureAsset.dataUrl, signatureAsset.format, sigX + 6, footerY + 12, 44, 20);
    } catch {}
  }

  // Garis bawah tanda tangan
  doc.setDrawColor(148, 163, 184);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(sigX, footerY + 34, sigX + 68, footerY + 34);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(letterhead.headLibrarianName, sigX, footerY + 39.2);
  if (letterhead.headLibrarianNip) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(letterhead.headLibrarianNip, sigX, footerY + 44.2);
  }

  // Footer garis bawah halaman
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(marginX, 280, pageWidth - marginX, 280);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Dokumen ini diterbitkan secara otomatis oleh ${letterhead.schoolName} (${letterhead.libraryName}) • Nomor: ${letterNumber}`,
    pageWidth / 2,
    285,
    { align: 'center' }
  );

  const safeName = String(studentName || 'Siswa')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const safeId = String(studentNisn !== '-' ? studentNisn : studentCard).replace(
    /[^a-zA-Z0-9_-]+/g,
    ''
  );
  doc.save(`Surat_Bebas_Pustaka_${safeId}_${safeName}.pdf`);
}
