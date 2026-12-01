/**
 * Utilitas agregasi statistik Buku Tamu / Presensi Pengunjung Perpustakaan.
 * Dipakai oleh halaman Kiosk Presensi, Backend API, dan Dashboard Statistik Admin.
 */

export const VISITOR_PURPOSES = [
  'Membaca di Tempat',
  'Meminjam / Mengembalikan Buku',
  'Mengerjakan Tugas',
  'Belajar Kelompok',
  'Lainnya'
];

export const VISITOR_CATEGORIES = [
  { id: 'SISWA', label: 'Siswa' },
  { id: 'GURU', label: 'Guru' },
  { id: 'TAMU_UMUM', label: 'Tamu Umum' },
  { id: 'ADMIN', label: 'Staf / Pustakawan' }
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

function toLocalDateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalMonthKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatShortDayLabel(dateKey) {
  const parts = String(dateKey || '').split('-').map(Number);
  if (parts.length !== 3) return dateKey;
  return `${String(parts[2]).padStart(2, '0')} ${SHORT_MONTHS[parts[1] - 1] || ''}`;
}

function formatShortMonthLabel(monthKey) {
  const parts = String(monthKey || '').split('-').map(Number);
  if (parts.length !== 2) return monthKey;
  return `${SHORT_MONTHS[parts[1] - 1] || ''} ${parts[0]}`;
}

export function getCategoryLabel(category = '') {
  const upper = String(category || '').toUpperCase();
  const match = VISITOR_CATEGORIES.find((c) => c.id === upper);
  return match ? match.label : upper || 'Pengunjung';
}

export function formatVisitTimeID(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[d.getMonth()] || '';
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm}`;
}

/**
 * Filter dan agregasi log kunjungan menjadi dataset grafik harian, bulanan,
 * per kelas/tingkatan, tujuan kunjungan, dan kategori pengunjung.
 */
export function buildVisitorAnalytics(logs = [], options = {}) {
  const now = options.now instanceof Date ? options.now : new Date();
  const todayKey = toLocalDateKey(now);
  const currentMonthKey = toLocalMonthKey(now);

  const safeLogs = Array.isArray(logs) ? logs : [];
  const uniqueKeys = new Set();
  let todayVisits = 0;
  let thisMonthVisits = 0;
  let memberVisits = 0;
  let guestVisits = 0;
  let qrVisits = 0;

  const dailyMap = new Map();
  const monthlyMap = new Map();
  const classMap = new Map();
  const levelMap = new Map();
  const purposeMap = new Map();
  const categoryMap = new Map();

  for (const log of safeLogs) {
    const visitTime = log.waktu_kunjungan || log.visitedAt || log.createdAt;
    const dayKey = toLocalDateKey(visitTime);
    const monthKey = toLocalMonthKey(visitTime);

    const uniqueId =
      log.userId ||
      log.nisn_atau_id ||
      `${String(log.nama_pengunjung || '').toLowerCase()}|${String(log.kelas_label || '').toLowerCase()}`;
    if (uniqueId) uniqueKeys.add(uniqueId);

    if (dayKey === todayKey) todayVisits += 1;
    if (monthKey === currentMonthKey) thisMonthVisits += 1;

    const cat = String(log.kategori_pengunjung || 'SISWA').toUpperCase();
    if (log.userId || cat === 'SISWA') {
      memberVisits += 1;
    } else {
      guestVisits += 1;
    }

    if (String(log.metode_checkin || '').toUpperCase() === 'QR_SCAN') {
      qrVisits += 1;
    }

    if (dayKey) {
      dailyMap.set(dayKey, (dailyMap.get(dayKey) || 0) + 1);
    }
    if (monthKey) {
      monthlyMap.set(monthKey, (monthlyMap.get(monthKey) || 0) + 1);
    }

    const classLabel =
      log.kelas_label ||
      (log.jenjang && log.kelas ? `${log.jenjang} Kelas ${log.kelas}` : getCategoryLabel(cat));
    classMap.set(classLabel, (classMap.get(classLabel) || 0) + 1);

    let levelLabel = getCategoryLabel(cat);
    if (cat === 'SISWA') {
      if (log.jenjang && log.kelas) {
        levelLabel = `${log.jenjang} Kelas ${log.kelas}`;
      } else if (log.jenjang) {
        levelLabel = log.jenjang;
      } else {
        levelLabel = 'Siswa';
      }
    }
    levelMap.set(levelLabel, (levelMap.get(levelLabel) || 0) + 1);

    const purpose = String(log.tujuan || 'Lainnya').trim() || 'Lainnya';
    purposeMap.set(purpose, (purposeMap.get(purpose) || 0) + 1);

    categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
  }

  // Bangun seri harian terurut (minimal 7-14 hari terakhir atau sesuai rentang data)
  const dailyDays = Math.max(7, Math.min(31, Number(options.dailyDays) || 14));
  const dailySeries = [];
  if (options.fromDate && options.toDate) {
    const start = new Date(`${options.fromDate}T00:00:00`);
    const end = new Date(`${options.toDate}T00:00:00`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && start <= end) {
      const span = Math.min(45, Math.round((end - start) / 86400000) + 1);
      for (let i = 0; i < span; i += 1) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        const key = toLocalDateKey(d);
        dailySeries.push({
          key,
          label: formatShortDayLabel(key),
          count: dailyMap.get(key) || 0
        });
      }
    }
  }
  if (dailySeries.length === 0) {
    for (let i = dailyDays - 1; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = toLocalDateKey(d);
      dailySeries.push({
        key,
        label: formatShortDayLabel(key),
        count: dailyMap.get(key) || 0
      });
    }
  }

  // Bangun seri bulanan (6 bulan terakhir atau mencakup bulan pada log)
  const monthlyCount = Math.max(6, Math.min(12, Number(options.months) || 6));
  const monthlySeries = [];
  for (let i = monthlyCount - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = toLocalMonthKey(d);
    monthlySeries.push({
      key,
      label: formatShortMonthLabel(key),
      count: monthlyMap.get(key) || 0
    });
  }

  const totalVisits = safeLogs.length;
  const toSortedList = (map, labelTransform = (k) => k) =>
    [...map.entries()]
      .map(([key, count]) => ({
        key,
        label: labelTransform(key),
        count,
        percent: totalVisits > 0 ? Math.round((count / totalVisits) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return {
    totalVisits,
    uniqueVisitors: uniqueKeys.size,
    todayVisits,
    thisMonthVisits,
    memberVisits,
    guestVisits,
    qrVisits,
    dailySeries,
    monthlySeries,
    classBreakdown: toSortedList(classMap),
    levelBreakdown: toSortedList(levelMap),
    purposeBreakdown: toSortedList(purposeMap),
    categoryBreakdown: toSortedList(categoryMap, getCategoryLabel)
  };
}
