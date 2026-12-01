/**
 * Utilitas integrasi Katalog Resmi SIBI Kemendikdasmen (Kurikulum Merdeka, Buku Nonteks, K-13)
 * serta Batch Import Link PDF / Google Drive untuk pengisian cepat koleksi E-Book sekolah.
 */
import {
  normalizeJenjang,
  normalizeJurusan,
  normalizeKelas
} from './libraryUtils.js';

export const SIBI_API_BASE = 'https://api.buku.kemendikdasmen.go.id/api/catalogue';
export const SIBI_STATIC_CDN_HOST = 'static-sc.cloudapp.web.id';

export const SIBI_SOURCES = [
  {
    id: 'merdeka',
    endpoint: 'getPenggerakTextBooks',
    label: 'Kurikulum Merdeka (Buku Teks)',
    desc: 'Buku Siswa & Panduan Guru resmi Kurikulum Merdeka SMP, SMA, dan SMK'
  },
  {
    id: 'nonteks',
    endpoint: 'getNonTextBooks',
    label: 'Buku Nonteks & Bacaan Literasi',
    desc: 'Koleksi buku pengayaan, sastra, referensi, dan bacaan literasi sekolah'
  },
  {
    id: 'k13',
    endpoint: 'getTextBooks',
    label: 'Kurikulum 2013 (BTP)',
    desc: 'Arsip buku teks pelajaran Kurikulum 2013 resmi Pusbuk'
  }
];

/**
 * Normalisasi URL aset SIBI (cover & PDF):
 * Domain lama `static.buku.kemdikbud.go.id` / `static.buku.kemendikdasmen.go.id`
 * otomatis diarahkan ke CDN statis resmi aktif `static-sc.cloudapp.web.id`.
 */
export function normalizeSibiAssetUrl(rawUrl) {
  const str = String(rawUrl || '').trim();
  if (!str) return '';
  try {
    const parsed = new URL(str);
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'static.buku.kemdikbud.go.id' ||
      host === 'static.buku.kemendikdasmen.go.id'
    ) {
      parsed.hostname = SIBI_STATIC_CDN_HOST;
      parsed.protocol = 'https:';
      return parsed.toString();
    }
    return str;
  } catch {
    return str;
  }
}

/**
 * Deteksi kategori pustaka (Schools of Lore) otomatis berdasarkan judul & mapel SIBI.
 */
export function inferBookCategory(title = '', subject = '') {
  const hay = `${title} ${subject}`.toLowerCase();
  if (
    /(koding|informatika|komputer|jaringan|tkj|kecerdasan artifisial|otomotif|tkr|teknik|mesin|elektro|rekayasa|prakarya|desain komunikasi|animasi|busana|kuliner|perhotelan)/.test(
      hay
    )
  ) {
    return 'Artificers Craft';
  }
  if (/(matematika|fisika|kimia|biologi|ipa|ilmu pengetahuan alam|sains|astronomi)/.test(hay)) {
    return 'Alchemy';
  }
  if (
    /(sejarah|ips|ilmu pengetahuan sosial|geografi|pancasila|ppkn|kewarganegaraan|antropologi)/.test(
      hay
    )
  ) {
    return 'Ancient Lore';
  }
  if (
    /(bahasa|sastra|seni|musik|tari|rupa|teater|cerita|novel|dongeng|puisi|bacaan|komik)/.test(hay)
  ) {
    return 'Bards Tales';
  }
  return 'Philosophy';
}

/**
 * Deteksi jurusan SMK otomatis dari judul/mapel buku SIBI.
 */
export function inferSmkJurusan(title = '', subject = '', jenjang = 'SMK') {
  if (jenjang !== 'SMK') return 'Semua Jurusan';
  const hay = `${title} ${subject}`.toLowerCase();
  if (/(jaringan|tkj|tjkt|komputer|informatika|koding|rekayasa perangkat lunak|rpl|pplg|sistem informasi)/.test(hay)) {
    return 'TKJ';
  }
  if (/(otomotif|tkr|kendaraan ringan|sepeda motor|mesin|pengelasan|alat berat)/.test(hay)) {
    return 'TKR/TR';
  }
  if (/(akuntansi|bisnis|manajemen perkantoran|pemasaran|ekonomi|keuangan|perkantoran|mplb|akl|bdp)/.test(hay)) {
    return 'BM';
  }
  return 'Semua Jurusan';
}

/**
 * Normalisasi jenjang SIBI ("SMP/MTS", "SMA/MA/SMK/MAK", "SMK/MAK", "SMA/MA", "SD/MI").
 */
export function mapSibiLevelToJenjang(rawLevel = '', preferredJenjang = 'ALL') {
  const upper = String(rawLevel || '').toUpperCase();
  const pref = String(preferredJenjang || '').toUpperCase();

  if (pref === 'SMK' && upper.includes('SMK')) return 'SMK';
  if (pref === 'SMA' && upper.includes('SMA')) return 'SMA';
  if (pref === 'SMP' && upper.includes('SMP')) return 'SMP';

  if (upper.includes('SMK') && !upper.includes('SMA')) return 'SMK';
  if (upper.includes('SMA') && !upper.includes('SMK')) return 'SMA';
  if (upper.includes('SMA') && upper.includes('SMK')) return pref === 'SMA' ? 'SMA' : 'SMK';
  if (upper.includes('SMP')) return 'SMP';
  return 'Umum';
}

/**
 * Ekstrak tahun terbit valid dari metadata SIBI.
 */
export function extractSibiYear(raw = {}) {
  const candidates = [raw.published_year, raw.curriculum, raw.created_at];
  for (const val of candidates) {
    const match = String(val || '').match(/\b(20[0-3]\d|19[89]\d)\b/);
    if (match) return Number(match[1]);
  }
  return 2024;
}

/**
 * Petakan 1 objek buku JSON dari API SIBI Kemendikdasmen menjadi payload siap simpan database kita.
 */
export function mapSibiBookToLibraryPayload(raw = {}, options = {}) {
  const preferredJenjang = options.preferredJenjang || 'ALL';
  const defaultStock = Math.max(0, Number(options.defaultStock ?? 0));
  const source = options.source || 'merdeka';

  const title = String(raw.title || '').trim() || 'Buku Kemendikdasmen';
  const sibiId = String(raw.id || '').trim() || Math.random().toString(36).slice(2, 8).toUpperCase();
  const kodeBuku = `SIBI-${sibiId}`;
  const writer = String(raw.writer || '').trim() || 'Tim Penulis Pusat Perbukuan';
  const publisher = String(raw.publisher || '').trim() || 'Pusat Perbukuan Kemendikdasmen';
  const jenjang = mapSibiLevelToJenjang(raw.level, preferredJenjang);
  const rawClassDigits = String(raw.class || '').replace(/[^0-9]/g, '');
  const kelas = rawClassDigits
    ? normalizeKelas(rawClassDigits, jenjang)
    : jenjang === 'Umum'
      ? 'Semua'
      : normalizeKelas('', jenjang);
  const jurusan = inferSmkJurusan(title, raw.subject, jenjang);

  const bookTypeRaw = String(raw.book_type || '').toLowerCase();
  let jenisBuku = 'Buku Paket Wajib';
  if (source === 'nonteks') {
    jenisBuku = /(cerita|novel|dongeng|sastra|puisi)/i.test(title) ? 'Fiksi / Novel' : 'Referensi';
  } else if (bookTypeRaw.includes('guru') || /panduan guru/i.test(title)) {
    jenisBuku = 'Referensi';
  } else if (/praktik|modul|koding/i.test(title)) {
    jenisBuku = 'Modul Praktik';
  }

  const category = inferBookCategory(title, raw.subject);
  const year = extractSibiYear(raw);
  const isbn = String(raw.isbn || '').trim();
  const coverUrl = normalizeSibiAssetUrl(raw.image || '');
  const pdfUrl = normalizeSibiAssetUrl(raw.attachment || '');

  const cleanDesc = String(raw.description || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const synopsis =
    cleanDesc ||
    `${title} — publikasi resmi ${publisher} (${jenjang}${
      kelas && kelas !== 'Semua' ? ` Kelas ${kelas}` : ''
    }). Penulis: ${writer}. Sumber: SIBI Kemendikdasmen.`;

  return {
    sibiId,
    slug: raw.slug || '',
    kodeBuku,
    kode_buku: kodeBuku,
    title,
    judul: title,
    subtitle: `${jenisBuku} • ${jenjang}${kelas && kelas !== 'Semua' ? ` Kelas ${kelas}` : ''} (SIBI Kemendikdasmen)`,
    author: writer,
    penulis: writer,
    publisher,
    penerbit: publisher,
    publicationYear: year,
    tahun_terbit: year,
    jenjang,
    kelas,
    jurusan,
    jenisBuku,
    jenis_buku: jenisBuku,
    category,
    totalStock: defaultStock,
    availableStock: defaultStock,
    stok_fisik: defaultStock,
    total_stok: defaultStock,
    coverUrl,
    link_cover: coverUrl,
    pdfUrl,
    link_pdf: pdfUrl,
    isbn,
    shelf: `E-Book SIBI • ${jenjang}${kelas && kelas !== 'Semua' ? ` Kls ${kelas}` : ''}`,
    pages: 200,
    xpReward: 120,
    synopsis,
    sibiLevel: raw.level || '',
    sibiBookType: raw.book_type || '',
    sibiSubject: raw.subject || ''
  };
}

/**
 * Parse teks daftar banyak URL PDF / Google Drive (1 baris = 1 buku, mendukung format `Judul | URL` atau URL saja)
 * untuk import massal e-book dalam satu tempelan.
 */
export function parseBatchPdfUrls(rawText = '', defaults = {}) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const defaultJenjang = normalizeJenjang(defaults.jenjang || 'SMK');
  const defaultKelas = normalizeKelas(defaults.kelas || '10', defaultJenjang);
  const defaultJurusan = normalizeJurusan(defaults.jurusan || 'Semua Jurusan', defaultJenjang);
  const defaultJenis = defaults.jenisBuku || 'Buku Paket Wajib';
  const defaultStock = Math.max(0, Number(defaults.defaultStock ?? 0));
  const defaultPublisher = String(defaults.publisher || 'Pustaka Digital Sekolah').trim();

  const seenUrls = new Set();
  const parsed = [];

  lines.forEach((line, idx) => {
    let customTitle = '';
    let urlPart = line;

    // Mendukung format "Judul Buku | https://..." atau "Judul Buku ; https://..."
    const sepMatch = line.match(/^(.+?)\s*[|;]\s*(https?:\/\/\S+)$/i);
    if (sepMatch) {
      customTitle = sepMatch[1].trim();
      urlPart = sepMatch[2].trim();
    } else {
      const urlOnly = line.match(/(https?:\/\/\S+)/i);
      if (!urlOnly) {
        parsed.push({
          lineNumber: idx + 1,
          rawLine: line,
          isValid: false,
          error: 'Tidak ditemukan tautan http:// atau https:// yang valid.'
        });
        return;
      }
      urlPart = urlOnly[1].trim();
      customTitle = line.replace(urlPart, '').replace(/[-–:|]+$/g, '').trim();
    }

    const normalizedPdf = normalizeSibiAssetUrl(urlPart);
    let urlObj;
    try {
      urlObj = new URL(normalizedPdf);
    } catch {
      parsed.push({
        lineNumber: idx + 1,
        rawLine: line,
        isValid: false,
        error: 'Format URL tidak valid.'
      });
      return;
    }

    if (seenUrls.has(normalizedPdf.toLowerCase())) {
      parsed.push({
        lineNumber: idx + 1,
        rawLine: line,
        isValid: false,
        error: 'URL duplikat di dalam daftar.'
      });
      return;
    }
    seenUrls.add(normalizedPdf.toLowerCase());

    // Tebak judul bersih dari nama file jika tidak ditulis manual
    let inferredTitle = customTitle;
    if (!inferredTitle) {
      const pathname = decodeURIComponent(urlObj.pathname || '');
      const lastSegment = pathname.split('/').filter(Boolean).pop() || '';
      const cleanName = lastSegment
        .replace(/\.pdf$/i, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      inferredTitle =
        cleanName && cleanName.length >= 3 && !/^(view|edit|preview|file|download|uc)$/i.test(cleanName)
          ? cleanName
          : `E-Book Digital #${idx + 1}`;
    }

    // Deteksi jenjang & kelas otomatis dari judul/URL jika ada
    const hay = `${inferredTitle} ${urlObj.pathname}`.toUpperCase();
    let jenjang = defaultJenjang;
    if (/\bSMP\b/.test(hay)) jenjang = 'SMP';
    else if (/\bSMK\b/.test(hay)) jenjang = 'SMK';
    else if (/\bSMA\b/.test(hay)) jenjang = 'SMA';

    let kelas = defaultKelas;
    const kelasMatch = hay.match(/(?:KLS|KELAS|CLASS)[\s_-]*(12|11|10|9|8|7|XII|XI|X|IX|VIII|VII)\b/);
    if (kelasMatch) {
      const token = kelasMatch[1];
      const romanMap = { VII: '7', VIII: '8', IX: '9', X: '10', XI: '11', XII: '12' };
      kelas = romanMap[token] || token;
    }

    const jurusan =
      jenjang === 'SMK'
        ? defaultJurusan !== 'Semua Jurusan'
          ? defaultJurusan
          : inferSmkJurusan(inferredTitle, '', 'SMK')
        : 'Semua Jurusan';
    const category = inferBookCategory(inferredTitle);

    // Buat kode buku deterministik singkat
    let hash = 0;
    for (let i = 0; i < normalizedPdf.length; i += 1) {
      hash = (hash * 31 + normalizedPdf.charCodeAt(i)) >>> 0;
    }
    const kodeBuku = `EBK-${jenjang}-${hash.toString(36).toUpperCase().slice(0, 6)}`;

    parsed.push({
      lineNumber: idx + 1,
      isValid: true,
      error: '',
      kodeBuku,
      kode_buku: kodeBuku,
      title: inferredTitle,
      judul: inferredTitle,
      author: 'Tim Penyusun Kurikulum',
      penulis: 'Tim Penyusun Kurikulum',
      publisher: defaultPublisher,
      penerbit: defaultPublisher,
      publicationYear: new Date().getFullYear(),
      tahun_terbit: new Date().getFullYear(),
      jenjang,
      kelas,
      jurusan,
      jenisBuku: defaultJenis,
      jenis_buku: defaultJenis,
      category,
      totalStock: defaultStock,
      availableStock: defaultStock,
      stok_fisik: defaultStock,
      total_stok: defaultStock,
      coverUrl: '',
      link_cover: '',
      pdfUrl: normalizedPdf,
      link_pdf: normalizedPdf,
      shelf: `E-Book Digital • ${jenjang} Kls ${kelas}`,
      synopsis: `${inferredTitle} — koleksi e-book digital perpustakaan (${jenjang} Kelas ${kelas}).`
    });
  });

  return parsed;
}
