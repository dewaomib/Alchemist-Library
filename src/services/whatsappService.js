/**
 * Service terpusat untuk pengingat peminjaman via WhatsApp & kalkulasi denda.
 *
 * Arsitektur dipisahkan dari komponen UI agar saat ini berjalan instan tanpa biaya
 * lewat tautan https://wa.me/{nomor}?text={pesan_encoded}, namun siap disambungkan
 * ke WhatsApp Gateway API otomatis (Fonnte, Wablas, Twilio, atau WA Cloud API)
 * cukup dengan mengganti konfigurasi dispatcher pada file ini.
 */

export const FINE_PER_DAY_RP = 1000;
export const DEFAULT_LIBRARY_NAME = 'Perpustakaan SMA Nusantara';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

const LONG_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function startOfLocalDay(value = new Date()) {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseLocalDate(value) {
  if (!value) return null;
  if (value instanceof Date) return startOfLocalDay(value);
  const str = String(value).trim();
  if (!str) return null;
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  return startOfLocalDay(d);
}

function diffDays(fromVal, toVal) {
  const from = parseLocalDate(fromVal);
  const to = parseLocalDate(toVal);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

export function formatIndonesianDate(value, variant = 'long') {
  const d = parseLocalDate(value);
  if (!d) return '-';
  const months = variant === 'short' ? SHORT_MONTHS : LONG_MONTHS;
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatRupiah(amount = 0) {
  const numeric = Math.max(0, Math.round(Number(amount) || 0));
  return `Rp ${numeric.toLocaleString('id-ID')}`;
}

/**
 * Normalisasi nomor WhatsApp ke format standar internasional Indonesia `628xxx`.
 * Contoh:
 * - "0812-3456-7890" -> "6281234567890"
 * - "+62 812 3456 7890" -> "6281234567890"
 * - "81234567890" -> "6281234567890"
 */
export function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('620')) return `62${digits.slice(3)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function isValidWhatsAppPhone(rawPhone) {
  const normalized = normalizeWhatsAppPhone(rawPhone);
  return /^628\d{7,13}$/.test(normalized) || /^62\d{8,14}$/.test(normalized);
}

export function formatDisplayWhatsApp(rawPhone) {
  const normalized = normalizeWhatsAppPhone(rawPhone);
  if (!normalized) return '-';
  return `+${normalized}`;
}

/**
 * Hitung keterlambatan dan estimasi / nominal denda sebuah peminjaman.
 */
export function calculateLoanFine(loan, now = new Date(), finePerDay = FINE_PER_DAY_RP) {
  if (!loan) {
    return {
      overdueDays: 0,
      finePerDay,
      amount: 0,
      unpaidAmount: 0,
      isPaid: true,
      formattedAmount: formatRupiah(0),
      formattedUnpaid: formatRupiah(0)
    };
  }

  const rawStatus = String(loan.dbStatus || loan.status || '').toUpperCase();
  const isReturned = rawStatus === 'RETURNED' || rawStatus === 'RECALLED';
  const isRejected = rawStatus === 'REJECTED';
  const isPending = rawStatus === 'PENDING';

  if (isRejected || isPending) {
    return {
      overdueDays: 0,
      finePerDay,
      amount: 0,
      unpaidAmount: 0,
      isPaid: true,
      formattedAmount: formatRupiah(0),
      formattedUnpaid: formatRupiah(0)
    };
  }

  const due = loan.dueDate || loan.jatuh_tempo || loan.due_date;

  if (isReturned) {
    const returned = loan.returnedAt || loan.tanggal_kembali || loan.returned_at;
    const lateDays = due && returned ? Math.max(0, diffDays(due, returned)) : 0;
    const recordedAmount =
      loan.fineAmount != null || loan.denda_nominal != null
        ? Math.max(0, Number(loan.fineAmount ?? loan.denda_nominal) || 0)
        : lateDays * finePerDay;
    const isPaid =
      recordedAmount === 0
        ? true
        : loan.finePaid != null || loan.denda_lunas != null
          ? Boolean(loan.finePaid ?? loan.denda_lunas)
          : true;
    const unpaidAmount = isPaid ? 0 : recordedAmount;

    return {
      overdueDays: lateDays,
      finePerDay,
      amount: recordedAmount,
      unpaidAmount,
      isPaid,
      formattedAmount: formatRupiah(recordedAmount),
      formattedUnpaid: formatRupiah(unpaidAmount)
    };
  }

  // Active / Approved / Overdue
  const today = startOfLocalDay(now);
  const dueDate = parseLocalDate(due);
  const daysLeft = dueDate ? diffDays(today, dueDate) : Number(loan.daysLeft ?? 0);
  const overdueDays = daysLeft < 0 ? Math.abs(daysLeft) : 0;
  const amount = overdueDays * finePerDay;

  return {
    overdueDays,
    finePerDay,
    amount,
    unpaidAmount: amount,
    isPaid: amount === 0,
    formattedAmount: formatRupiah(amount),
    formattedUnpaid: formatRupiah(amount)
  };
}

/**
 * Indikator status jatuh tempo lengkap untuk tabel Sirkulasi Admin & pengingat WA.
 */
export function getDueStatusIndicator(loan, now = new Date(), finePerDay = FINE_PER_DAY_RP) {
  const status = String(loan?.status || 'pending').toLowerCase();
  const fine = calculateLoanFine(loan, now, finePerDay);

  if (status === 'pending') {
    return {
      key: 'pending',
      label: 'Menunggu Persetujuan',
      shortLabel: 'Menunggu',
      tone: 'amber',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      dotClass: 'bg-amber-400',
      daysLeft: null,
      overdueDays: 0,
      isLate: false,
      fineAmount: 0,
      formattedFine: formatRupiah(0)
    };
  }

  if (status === 'rejected') {
    return {
      key: 'rejected',
      label: 'Ditolak',
      shortLabel: 'Ditolak',
      tone: 'rose',
      badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
      dotClass: 'bg-rose-400',
      daysLeft: null,
      overdueDays: 0,
      isLate: false,
      fineAmount: 0,
      formattedFine: formatRupiah(0)
    };
  }

  if (status === 'returned' || status === 'recalled') {
    return {
      key: fine.overdueDays > 0 ? 'returned_late' : 'returned',
      label:
        fine.overdueDays > 0
          ? `Dikembalikan • Telat ${fine.overdueDays} hari`
          : 'Sudah Dikembalikan',
      shortLabel: fine.overdueDays > 0 ? `Telat ${fine.overdueDays} hr` : 'Selesai',
      tone: fine.overdueDays > 0 ? 'rose' : 'slate',
      badgeClass:
        fine.overdueDays > 0
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
          : 'bg-slate-500/15 text-slate-300 border-slate-500/40',
      dotClass: fine.overdueDays > 0 ? 'bg-rose-400' : 'bg-slate-400',
      daysLeft: null,
      overdueDays: fine.overdueDays,
      isLate: fine.overdueDays > 0,
      fineAmount: fine.amount,
      unpaidFine: fine.unpaidAmount,
      finePaid: fine.isPaid,
      formattedFine: fine.formattedAmount
    };
  }

  const due = parseLocalDate(loan?.dueDate || loan?.jatuh_tempo || loan?.due_date);
  const today = startOfLocalDay(now);
  const daysLeft = due ? diffDays(today, due) : Number(loan?.daysLeft ?? 0);

  if (daysLeft < 0) {
    const overdueDays = Math.abs(daysLeft);
    return {
      key: 'overdue',
      label: `Terlambat ${overdueDays} hari`,
      shortLabel: `Terlambat ${overdueDays} hr`,
      tone: 'rose',
      badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
      dotClass: 'bg-rose-400',
      daysLeft,
      overdueDays,
      isLate: true,
      fineAmount: fine.amount,
      unpaidFine: fine.unpaidAmount,
      finePaid: false,
      formattedFine: fine.formattedAmount
    };
  }

  if (daysLeft <= 2) {
    const shortLabel =
      daysLeft === 0 ? 'Jatuh Tempo Hari Ini' : `Mendekati (H-${daysLeft})`;
    const label =
      daysLeft === 0
        ? 'Mendekati Jatuh Tempo • Hari Ini'
        : `Mendekati Jatuh Tempo • H-${daysLeft}`;
    return {
      key: 'due_soon',
      label,
      shortLabel,
      tone: 'amber',
      badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
      dotClass: 'bg-amber-400',
      daysLeft,
      overdueDays: 0,
      isLate: false,
      fineAmount: 0,
      unpaidFine: 0,
      finePaid: true,
      formattedFine: formatRupiah(0)
    };
  }

  return {
    key: 'active',
    label: `Aktif • ${daysLeft} hari lagi`,
    shortLabel: `${daysLeft} hari lagi`,
    tone: 'emerald',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    dotClass: 'bg-emerald-400',
    daysLeft,
    overdueDays: 0,
    isLate: false,
    fineAmount: 0,
    unpaidFine: 0,
    finePaid: true,
    formattedFine: formatRupiah(0)
  };
}

/**
 * Bangun template pesan WhatsApp pengingat peminjaman secara otomatis.
 * Memuat lengkap: Nama Siswa, Judul Buku, Tanggal Pinjam, Tanggal Jatuh Tempo,
 * dan Estimasi Denda (jika terlambat).
 */
export function buildLoanReminderTemplate({
  loan,
  book,
  member,
  recipient = 'student',
  libraryName = DEFAULT_LIBRARY_NAME,
  finePerDay = FINE_PER_DAY_RP,
  now = new Date()
}) {
  const indicator = getDueStatusIndicator(loan, now, finePerDay);
  const studentName =
    member?.name || member?.nama || loan?.borrowerName || loan?.requesterName || 'Peminjam';
  const className = member?.className || member?.classLabel || loan?.className || '-';
  const title = book?.title || book?.judul || loan?.bookTitle || 'Buku Perpustakaan';
  const code = book?.kodeBuku || book?.kode_buku || loan?.kodeBuku || '-';
  const borrowDateText = formatIndonesianDate(
    loan?.borrowedDateISO || loan?.tanggal_pinjam || loan?.borrowedDate,
    'long'
  );
  const dueDateText = formatIndonesianDate(
    loan?.dueDate || loan?.jatuh_tempo || loan?.due_date,
    'long'
  );

  let greeting = `Halo ${studentName},`;
  if (recipient === 'guardian') {
    const guardian = member?.guardianName || loan?.guardianName || 'Bapak/Ibu Orang Tua/Wali';
    greeting = `Yth. ${guardian},`;
  } else if (recipient === 'homeroom') {
    const homeroom = member?.homeroomName || loan?.homeroomName || 'Bapak/Ibu Wali Kelas';
    greeting = `Yth. ${homeroom},`;
  }

  let statusLine = `📌 Status: *Aktif* (Jatuh tempo ${dueDateText})`;
  if (indicator.key === 'overdue') {
    statusLine = `⚠️ Status: *TERLAMBAT ${indicator.overdueDays} HARI*`;
  } else if (indicator.key === 'due_soon') {
    statusLine =
      indicator.daysLeft === 0
        ? `⏰ Status: *JATUH TEMPO HARI INI* (${dueDateText})`
        : `⏰ Status: *MENDEKATI JATUH TEMPO (H-${indicator.daysLeft})*`;
  }

  const lines = [
    `*PENGINGAT PEMINJAMAN PERPUSTAKAAN*`,
    libraryName,
    '',
    greeting,
    'Kami menginformasikan rincian peminjaman buku perpustakaan berikut:',
    '',
    `👤 Nama Siswa: *${studentName}*`,
    `🏫 Kelas: ${className}`,
    `📚 Judul Buku: *${title}* (${code})`,
    `📅 Tanggal Pinjam: ${borrowDateText}`,
    `🗓️ Tanggal Jatuh Tempo: *${dueDateText}*`,
    statusLine
  ];

  if (indicator.isLate && indicator.fineAmount > 0) {
    lines.push(
      `💰 Estimasi Denda Keterlambatan: *${indicator.formattedFine}* (${indicator.overdueDays} hari × ${formatRupiah(finePerDay)}/hari)`
    );
  }

  lines.push(
    '',
    indicator.isLate
      ? 'Mohon segera mengembalikan buku tersebut ke meja sirkulasi perpustakaan agar denda tidak terus bertambah.'
      : 'Mohon mengembalikan buku tepat waktu ke perpustakaan agar dapat dimanfaatkan oleh anggota lain.',
    'Terima kasih atas perhatian dan kerja samanya. 🙏'
  );

  return lines.join('\n');
}

/**
 * Bangun tautan langsung https://wa.me/{nomor}?text={pesan_encoded}
 */
export function buildWhatsAppDirectLink(phone, message) {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return '';
  return `https://wa.me/${normalized}?text=${encodeURIComponent(String(message || ''))}`;
}

/**
 * Dispatcher khusus pengiriman WhatsApp.
 * Memisahkan transport agar mudah diganti ke API WhatsApp Gateway otomatis di masa depan.
 */
export function createWhatsAppDispatcher(config = {}) {
  const {
    provider = 'wa_me', // 'wa_me' | 'gateway_api'
    apiEndpoint = null,
    apiKey = null,
    fetchImpl = typeof fetch !== 'undefined' ? fetch : null
  } = config;

  return {
    provider,

    async sendReminder({ phone, message, metadata = {}, openInBrowser = true }) {
      const normalizedPhone = normalizeWhatsAppPhone(phone);
      if (!normalizedPhone) {
        return {
          ok: false,
          provider,
          error: 'Nomor WhatsApp penerima belum tersedia atau tidak valid.'
        };
      }

      if (provider === 'gateway_api' && apiEndpoint && fetchImpl) {
        const res = await fetchImpl(apiEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
          },
          body: JSON.stringify({
            to: normalizedPhone,
            message,
            metadata
          })
        });
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          return {
            ok: false,
            provider,
            phone: normalizedPhone,
            error: text || `Gateway WhatsApp gagal (${res.status}).`
          };
        }
        return {
          ok: true,
          provider,
          phone: normalizedPhone,
          sentAt: new Date().toISOString()
        };
      }

      // Default: wa.me direct link (zero-cost, zero API key)
      const url = buildWhatsAppDirectLink(normalizedPhone, message);
      if (openInBrowser && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      return {
        ok: true,
        provider: 'wa_me',
        phone: normalizedPhone,
        url,
        sentAt: new Date().toISOString()
      };
    }
  };
}

export const whatsappService = createWhatsAppDispatcher({ provider: 'wa_me' });
