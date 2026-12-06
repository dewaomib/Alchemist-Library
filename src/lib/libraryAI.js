import { getDigitalTomeContent } from '../data/digitalTomesContent.js';

// ============================================================================
// DUAL-AI LIBRARY SERVICE ("THE ARCHIVIST'S ORACLE" & "THE ASTRAL LIBRARIAN")
// Supports Google Gemini API (gemini-2.5-flash) with automatic Smart Fallback
// powered by real live library state (books, loans, quests, digitalPages).
// ============================================================================

export const GEMINI_MODEL = 'gemini-2.5-flash';

export const VALID_BOOK_CATEGORIES = [
  'Alchemy',
  'Ancient Lore',
  'Bards Tales',
  'Artificers Craft',
  'Philosophy'
];

export const VALID_INGREDIENT_IDS = [
  'shadow',
  'spark',
  'wind',
  'wisdom',
  'ember',
  'craft'
];

const CATEGORY_LABELS = {
  Alchemy: 'Sains & Alam',
  'Ancient Lore': 'Sejarah & Peradaban',
  'Bards Tales': 'Fiksi, Sastra & Bahasa',
  'Artificers Craft': 'Teknologi, Koding & Vokasi',
  Philosophy: 'Filsafat, Ekonomi & Budi Pekerti'
};

const TERM_GLOSSARY = [
  {
    keys: ['dikotomi kendali', 'stoisisme', 'stoa'],
    term: 'Dikotomi Kendali (Stoisisme)',
    meaning:
      'Prinsip filsafat Stoa (Epictetus & Marcus Aurelius) yang memisahkan hal-hal yang sepenuhnya dapat kita kendalikan (pikiran, sikap, tindakan, integritas) dari hal-hal di luar kendali kita (cuaca, opini orang lain, masa lalu).'
  },
  {
    keys: ['amor fati'],
    term: 'Amor Fati',
    meaning:
      'Ungkapan Latin yang berarti "mencintai takdir"—bukan sekadar pasrah, melainkan menerima setiap kejadian termasuk kegagalan sebagai bahan bakar untuk menempa ketangguhan diri.'
  },
  {
    keys: ['big-o', 'kompleksitas waktu', 'o(n log n)', 'o(n²)', 'o(n2)'],
    term: 'Kompleksitas Waktu Big-O',
    meaning:
      'Notasi matematika dalam ilmu komputer untuk mengukur seberapa cepat waktu eksekusi suatu algoritma tumbuh saat jumlah data membesar. Misalnya O(N log N) jauh lebih efisien daripada O(N²) pada jutaan data.'
  },
  {
    keys: ['single responsibility', 'srp'],
    term: 'Single Responsibility Principle (SRP)',
    meaning:
      'Prinsip arsitektur kode bersih bahwa setiap fungsi atau modul sebaiknya hanya memiliki satu tanggung jawab utama agar mudah dirawat, diuji, dan tidak menimbulkan bug tak terduga.'
  },
  {
    keys: ['algoritma', 'komputasional'],
    term: 'Algoritma & Berpikir Komputasional',
    meaning:
      'Urutan langkah logis yang sistematis dan tidak ambigu untuk memecahkan suatu persoalan secara efisien hingga dapat dijalankan manusia maupun komputer.'
  },
  {
    keys: ['magnum opus', 'transmutasi'],
    term: 'Magnum Opus & Transmutasi',
    meaning:
      'Dalam tradisi alkimia klasik, Magnum Opus berarti "Karya Agung"—simbol pencapaian tertinggi dalam mentransformasi unsur biasa (atau pengetahuan mentah) menjadi kebijaksanaan bernilai tinggi.'
  },
  {
    keys: ['relativitas', 'ruang-waktu', 'gravitasi'],
    term: 'Kelengkungan Ruang-Waktu & Relativitas',
    meaning:
      'Gagasan Albert Einstein bahwa massa benda besar melengkungkan ruang-waktu 4 dimensi di sekitarnya (yang kita rasakan sebagai gravitasi), dan waktu melambat bagi benda yang bergerak sangat cepat mendekati kecepatan cahaya.'
  },
  {
    keys: ['kelembaman', 'newton', 'aksi-reaksi'],
    term: 'Hukum Gerak Newton & Kelembaman',
    meaning:
      'Hukum dasar mekanika klasik: benda cenderung mempertahankan keadaan diam atau gerak lurus beraturannya kecuali dikenai gaya luar, dengan hubungan F = m × a dan setiap aksi menghasilkan reaksi sama besar berlawanan arah.'
  },
  {
    keys: ['archimedes', 'fotosintesis'],
    term: 'Hukum Archimedes & Fotosintesis',
    meaning:
      'Hukum Archimedes menjelaskan gaya apung zat cair pada benda (seperti perahu nelayan), sedangkan fotosintesis adalah proses tumbuhan mengubah cahaya matahari, air, dan CO₂ menjadi energi kimia.'
  },
  {
    keys: ['klan bulan', 'ozon', 'kinetik'],
    term: 'Medan Kinetik & Klan Bulan',
    meaning:
      'Dalam semesta novel fantasi Bumi, Klan Bulan adalah peradaban paralel berteknologi cahaya dan energi kinetik tingkat tinggi yang tersembunyi dari dunia manusia biasa.'
  },
  {
    keys: ['grimoire', 'arkanum', 'artificer'],
    term: 'Grimoire & Artificer',
    meaning:
      'Grimoire adalah istilah kuno untuk kitab koleksi ilmu pengetahuan, sementara Artificer adalah sebutan perajin cendekiawan yang memadukan sains, rekayasa, dan logika terstruktur.'
  }
];

export function getGeminiApiKey() {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY) {
      return String(import.meta.env.VITE_GEMINI_API_KEY).trim();
    }
  } catch {
    // Non-Vite runtime (Node test runner)
  }
  try {
    if (typeof process !== 'undefined' && process.env?.VITE_GEMINI_API_KEY) {
      return String(process.env.VITE_GEMINI_API_KEY).trim();
    }
  } catch {
    // Browser runtime without process
  }
  return '';
}

export function getAIStatus() {
  const apiKey = getGeminiApiKey();
  const hasApiKey = Boolean(apiKey);
  return {
    mode: hasApiKey ? 'gemini' : 'local',
    hasApiKey,
    model: GEMINI_MODEL,
    label: hasApiKey ? 'Gemini 2.5 Flash Aktif' : 'Local Library Engine'
  };
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getStockNumber(book, field = 'available') {
  if (!book) return 0;
  if (field === 'total') {
    return Number(book.totalStock ?? book.total_stok ?? 0) || 0;
  }
  return Number(book.availableStock ?? book.stok_fisik ?? 0) || 0;
}

function getBookDigitalPages(book) {
  if (!book) return [];
  if (Array.isArray(book.digitalPages) && book.digitalPages.length > 0) {
    return book.digitalPages;
  }
  if (Array.isArray(book.digitalContent) && book.digitalContent.length > 0) {
    return book.digitalContent;
  }
  return getDigitalTomeContent(book);
}

function countBorrowsByBook(loans = []) {
  const counts = new Map();
  for (const loan of loans) {
    const bookId = loan?.bookId || loan?.book?.id;
    if (!bookId) continue;
    counts.set(bookId, (counts.get(bookId) || 0) + Math.max(1, Number(loan.quantity) || 1));
  }
  return counts;
}

function toBookCard(book) {
  if (!book) return null;
  const availableStock = getStockNumber(book, 'available');
  const totalStock = getStockNumber(book, 'total');
  return {
    id: book.id,
    kodeBuku: book.kodeBuku || book.kode_buku || '',
    title: book.title || book.judul || 'Tanpa Judul',
    subtitle: book.subtitle || '',
    author: book.author || book.penulis || 'Anonim',
    category: book.category || 'Umum',
    jenjang: book.jenjang || 'Umum',
    kelas: book.kelas || 'Semua',
    jurusan: book.jurusan || 'Semua Jurusan',
    shelf: book.shelf || 'Rak Utama',
    availableStock,
    totalStock,
    rating: Number(book.rating || 0),
    pdfUrl: book.pdfUrl || book.link_pdf || null,
    coverUrl: book.coverUrl || book.link_cover || null,
    isPureDigital: Boolean((book.pdfUrl || book.link_pdf) && totalStock === 0)
  };
}

function findMatchingBooks(query, books = [], limit = 4) {
  const normQuery = normalizeText(query);
  if (!normQuery || !Array.isArray(books) || books.length === 0) return [];

  const stopWords = new Set([
    'apakah',
    'buku',
    'grimoire',
    'masih',
    'ada',
    'di',
    'rak',
    'stok',
    'yang',
    'bisa',
    'untuk',
    'dan',
    'atau',
    'dengan',
    'tentang',
    'carikan',
    'cari',
    'tolong',
    'rekomendasi',
    'rekomendasikan',
    'baca',
    'pinjam',
    'fisik',
    'digital',
    'eksemplar',
    'minimal',
    'kelas',
    'sekolah',
    'saya',
    'aku',
    'hari',
    'ini',
    'seru',
    'populer',
    'apa',
    'saja',
    'bagaimana',
    'cara',
    'mana',
    'tersedia',
    'punya',
    'judul',
    'dong',
    'ya',
    'nya'
  ]);

  const tokens = normQuery
    .split(' ')
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  const scored = books
    .map((book) => {
      const titleNorm = normalizeText(book.title || book.judul);
      const subtitleNorm = normalizeText(book.subtitle);
      const authorNorm = normalizeText(book.author || book.penulis);
      const categoryNorm = normalizeText(
        `${book.category || ''} ${CATEGORY_LABELS[book.category] || ''} ${book.jenisBuku || ''}`
      );
      const curriculumNorm = normalizeText(
        `${book.jenjang || ''} kelas ${book.kelas || ''} ${book.jurusan || ''}`
      );
      const synopsisNorm = normalizeText(book.synopsis);
      const codeNorm = normalizeText(book.kodeBuku || book.kode_buku);

      let score = 0;

      // Direct title mention inside the query (e.g. "Apakah buku Bumi masih ada di rak?")
      if (titleNorm && titleNorm.length >= 3 && normQuery.includes(titleNorm)) {
        score += 120;
      }

      // First word of title exact match when query asks specifically about a book
      const firstTitleWord = titleNorm.split(' ')[0];
      if (firstTitleWord && firstTitleWord.length >= 3 && tokens.includes(firstTitleWord)) {
        score += 45;
      }

      for (const token of tokens) {
        if (titleNorm.includes(token)) score += 30;
        if (codeNorm && codeNorm === token) score += 80;
        if (authorNorm.includes(token)) score += 22;
        if (subtitleNorm.includes(token)) score += 16;
        if (categoryNorm.includes(token)) score += 18;
        if (curriculumNorm.includes(token)) score += 14;
        if (synopsisNorm.includes(token)) score += 8;
      }

      // Domain keyword boosts
      if (
        (normQuery.includes('sains') ||
          normQuery.includes('fisika') ||
          normQuery.includes('kimia') ||
          normQuery.includes('biologi') ||
          normQuery.includes('ipa')) &&
        book.category === 'Alchemy'
      ) {
        score += 28;
      }
      if (
        (normQuery.includes('sejarah') ||
          normQuery.includes('nusantara') ||
          normQuery.includes('ips') ||
          normQuery.includes('peradaban')) &&
        book.category === 'Ancient Lore'
      ) {
        score += 28;
      }
      if (
        (normQuery.includes('koding') ||
          normQuery.includes('coding') ||
          normQuery.includes('teknologi') ||
          normQuery.includes('komputer') ||
          normQuery.includes('tkj') ||
          normQuery.includes('informatika')) &&
        book.category === 'Artificers Craft'
      ) {
        score += 28;
      }
      if (
        (normQuery.includes('novel') ||
          normQuery.includes('fiksi') ||
          normQuery.includes('sastra') ||
          normQuery.includes('cerita') ||
          normQuery.includes('bahasa')) &&
        book.category === 'Bards Tales'
      ) {
        score += 28;
      }
      if (
        (normQuery.includes('filsafat') ||
          normQuery.includes('stoisisme') ||
          normQuery.includes('karakter') ||
          normQuery.includes('ekonomi') ||
          normQuery.includes('agama')) &&
        book.category === 'Philosophy'
      ) {
        score += 28;
      }

      return { book, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (Number(b.book.rating) || 0) - (Number(a.book.rating) || 0));

  return scored.slice(0, limit).map((e) => e.book);
}

function extractRequestedMinStock(query) {
  const match = String(query || '').match(
    /(?:minimal|min\.?|paling sedikit|setidaknya|stok(?:\s+nya|\s+fisik)?(?:\s+minimal)?|sebanyak)\s*(\d+)/i
  );
  if (match) return Math.max(1, Number(match[1]) || 1);
  const eksMatch = String(query || '').match(/(\d+)\s*(?:eksemplar|eks|buah|buku|kopi)/i);
  if (eksMatch) return Math.max(1, Number(eksMatch[1]) || 1);
  return 0;
}

function extractRequestedGrade(query) {
  const norm = normalizeText(query);
  if (/\b(?:kelas\s*x|kelas\s*10|kls\s*10|kls\s*x)\b/i.test(norm)) return '10';
  if (/\b(?:kelas\s*xi|kelas\s*11|kls\s*11|kls\s*xi)\b/i.test(norm)) return '11';
  if (/\b(?:kelas\s*xii|kelas\s*12|kls\s*12|kls\s*xii)\b/i.test(norm)) return '12';
  if (/\b(?:kelas\s*vii|kelas\s*7|kls\s*7)\b/i.test(norm)) return '7';
  if (/\b(?:kelas\s*viii|kelas\s*8|kls\s*8)\b/i.test(norm)) return '8';
  if (/\b(?:kelas\s*ix|kelas\s*9|kls\s*9)\b/i.test(norm)) return '9';
  return null;
}

function extractBooksMentionedInText(responseText, books = [], limit = 4) {
  const normResp = normalizeText(responseText);
  if (!normResp || !Array.isArray(books)) return [];
  const hits = [];
  for (const book of books) {
    const titleNorm = normalizeText(book.title || book.judul);
    const codeNorm = normalizeText(book.kodeBuku || book.kode_buku);
    if (
      (titleNorm && titleNorm.length >= 3 && normResp.includes(titleNorm)) ||
      (codeNorm && codeNorm.length >= 4 && normResp.includes(codeNorm))
    ) {
      hits.push(book);
    }
    if (hits.length >= limit) break;
  }
  return hits;
}

// ============================================================================
// CONTEXT BUILDER FOR GEMINI PROMPTING
// ============================================================================
export function buildLibraryContextSnapshot({
  books = [],
  loans = [],
  quests = [],
  members = [],
  digitalPages = null,
  activeBook = null,
  activeChapter = null,
  schoolSettings = null,
  userRole = 'tamu',
  userQuery = ''
} = {}) {
  const borrowCounts = countBorrowsByBook(loans);
  const compactBooks = books.slice(0, 60).map((b) => ({
    id: b.id,
    kodeBuku: b.kodeBuku || b.kode_buku,
    title: b.title || b.judul,
    author: b.author || b.penulis,
    category: b.category,
    jenjang: b.jenjang,
    kelas: b.kelas,
    jurusan: b.jurusan,
    availableStock: getStockNumber(b, 'available'),
    totalStock: getStockNumber(b, 'total'),
    shelf: b.shelf,
    rating: Number(b.rating || 0),
    hasPdf: Boolean(b.pdfUrl || b.link_pdf),
    borrowCount: borrowCounts.get(b.id) || 0
  }));

  const pendingLoans = loans
    .filter((l) => l.status === 'pending')
    .slice(0, 25)
    .map((l) => ({
      id: l.id,
      requesterName: l.requesterName || l.borrowerName,
      requesterRole: l.requesterRole,
      className: l.className || l.borrowerClass || '-',
      bookId: l.bookId,
      bookTitle: l.bookTitle || l.book?.title,
      quantity: Number(l.quantity || 1),
      durationDays: Number(l.durationDays || 7),
      notes: l.notes || ''
    }));

  const activeLoansCount = loans.filter((l) => l.status === 'approved' || l.status === 'active').length;
  const overdueLoansCount = loans.filter((l) => l.status === 'overdue').length;

  // Resolve digitalPages context (active E-Grimoire book OR relevant books from query)
  let resolvedDigitalContext = null;
  if (activeBook) {
    const pages = Array.isArray(digitalPages) && digitalPages.length > 0
      ? digitalPages
      : getBookDigitalPages(activeBook);
    resolvedDigitalContext = {
      bookTitle: activeBook.title,
      author: activeBook.author,
      category: activeBook.category,
      synopsis: activeBook.synopsis || '',
      activeChapterTitle: activeChapter?.title || pages[0]?.title || '',
      activeChapterContent: (activeChapter?.content || pages[0]?.content || '').slice(0, 2800),
      allChaptersOutline: pages.map((p, idx) => ({
        chapterNumber: p.chapterNumber || idx + 1,
        title: p.title,
        excerpt: String(p.content || '').slice(0, 320)
      }))
    };
  } else if (userQuery) {
    const matched = findMatchingBooks(userQuery, books, 2);
    if (matched.length > 0) {
      resolvedDigitalContext = matched.map((b) => {
        const pages = getBookDigitalPages(b);
        return {
          bookTitle: b.title,
          author: b.author,
          synopsis: b.synopsis || '',
          firstChapterExcerpt: String(pages[0]?.content || '').slice(0, 420)
        };
      });
    }
  }

  return {
    schoolName: schoolSettings?.nama_sekolah || 'Perpustakaan Sekolah',
    libraryName: schoolSettings?.nama_perpustakaan || "The Grand Alchemist's Archive",
    userRole,
    stats: {
      totalBooks: books.length,
      zeroStockBooks: books.filter((b) => getStockNumber(b, 'available') === 0).length,
      lowStockBooks: books.filter((b) => {
        const s = getStockNumber(b, 'available');
        return s > 0 && s <= 2;
      }).length,
      pendingLoansCount: pendingLoans.length,
      activeLoansCount,
      overdueLoansCount,
      totalMembers: members.length
    },
    books: compactBooks,
    pendingLoans,
    quests: (quests || []).map((q) => ({
      title: q.title,
      desc: q.desc,
      xpReward: q.xpReward,
      progress: q.progress,
      target: q.target
    })),
    digitalPages: resolvedDigitalContext
  };
}

// ============================================================================
// GOOGLE GEMINI REST CALLER (gemini-2.5-flash)
// ============================================================================
async function callGeminiAPI({ systemInstruction, prompt, history = [], temperature = 0.65, responseMimeType = null }) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('NO_GEMINI_KEY');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const contents = [];
  for (const msg of history.slice(-6)) {
    if (!msg?.content) continue;
    contents.push({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: String(msg.content).slice(0, 1800) }]
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: prompt }]
  });

  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: 1024,
      ...(responseMimeType ? { responseMimeType } : {})
    }
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 18000) : null;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {})
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`GEMINI_HTTP_${res.status}: ${errText.slice(0, 160)}`);
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('GEMINI_EMPTY_RESPONSE');
    return text;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

// ============================================================================
// SMART FALLBACK #1: THE ARCHIVIST'S ORACLE (ADMIN SPECIALIST)
// ============================================================================
export function runLocalArchivistOracle(message, context = {}) {
  const { books = [], loans = [], members = [] } = context;
  const norm = normalizeText(message);
  const borrowCounts = countBorrowsByBook(loans);

  const zeroPhysical = books.filter(
    (b) => getStockNumber(b, 'total') > 0 && getStockNumber(b, 'available') === 0
  );
  const pureDigital = books.filter(
    (b) => getStockNumber(b, 'total') === 0 && Boolean(b.pdfUrl || b.link_pdf)
  );
  const zeroAll = books.filter((b) => getStockNumber(b, 'available') === 0);
  const lowStock = books
    .filter((b) => {
      const avail = getStockNumber(b, 'available');
      return avail > 0 && avail <= 2;
    })
    .sort((a, b) => getStockNumber(a, 'available') - getStockNumber(b, 'available'));

  const topBorrowed = [...books]
    .map((b) => ({ book: b, borrows: borrowCounts.get(b.id) || 0 }))
    .sort((a, b) => b.borrows - a.borrows || (Number(b.book.rating) || 0) - (Number(a.book.rating) || 0))
    .slice(0, 5);

  const pendingLoans = loans.filter((l) => l.status === 'pending');
  const activeLoans = loans.filter((l) => l.status === 'approved' || l.status === 'active');
  const overdueLoans = loans.filter((l) => l.status === 'overdue');

  // 1) Pending Loan Approval Assistant
  if (
    norm.includes('antrean') ||
    norm.includes('persetujuan') ||
    norm.includes('pending') ||
    norm.includes('pinjaman') ||
    norm.includes('approve') ||
    norm.includes('setuju')
  ) {
    if (pendingLoans.length === 0) {
      return {
        text:
          `✨ **Laporan Antrean Persetujuan — Bersih!**\n\n` +
          `Saat ini ada **0 permintaan peminjaman berstatus pending**.\n` +
          `• Pinjaman aktif di luar rak: **${activeLoans.length} transaksi**\n` +
          `• Peminjaman terlambat (overdue): **${overdueLoans.length} transaksi**\n\n` +
          (overdueLoans.length > 0
            ? `💡 *Saran Prioritas:* Sebaiknya kirim **Pengingat WhatsApp** kepada ${overdueLoans.length} peminjam yang terlambat melalui menu **Sirkulasi Pinjaman Aktif**.`
            : `💡 Semua sirkulasi berjalan terkendali. Anda dapat memantau stok buku menipis atau mengecek laporan bulanan.`),
        recommendedBooks: topBorrowed.slice(0, 2).map((x) => toBookCard(x.book)).filter(Boolean),
        mode: 'local'
      };
    }

    const teacherPending = pendingLoans.filter((l) => l.requesterRole === 'guru');
    const studentPending = pendingLoans.filter((l) => l.requesterRole !== 'guru');
    const lines = [
      `📜 **Ringkasan Antrean Persetujuan (${pendingLoans.length} Permintaan Pending)**`,
      `• Permintaan **Guru / Paket Kelas**: **${teacherPending.length}** (Prioritas Tinggi untuk jadwal KBM)`,
      `• Permintaan **Siswa Reguler**: **${studentPending.length}**`,
      '',
      '**Rekomendasi Prioritas Eksekusi:**'
    ];

    const prioritized = [...teacherPending, ...studentPending].slice(0, 6);
    const involvedBooks = [];

    prioritized.forEach((loan, idx) => {
      const book = books.find((b) => b.id === loan.bookId);
      if (book && !involvedBooks.some((ib) => ib.id === book.id)) involvedBooks.push(book);
      const avail = book ? getStockNumber(book, 'available') : 0;
      const qty = Math.max(1, Number(loan.quantity) || 1);
      const feasible = avail >= qty;
      const roleTag = loan.requesterRole === 'guru' ? 'Guru (Prioritas KBM)' : 'Siswa';
      lines.push(
        `${idx + 1}. **${loan.requesterName || 'Pemohon'}** [${roleTag}] — *"${
          loan.bookTitle || book?.title || 'Buku'
        }"* (${qty} eks.) → ${
          feasible
            ? `✅ **Siap Disetujui** (stok rak ${avail} eks.)`
            : `⚠️ **Stok Kurang** (tersedia ${avail} eks., butuh ${qty} eks. — pertimbangkan arahkan ke E-Book/sesuaikan jumlah)`
        }`
      );
    });

    if (pendingLoans.length > 6) {
      lines.push(`\n...dan ${pendingLoans.length - 6} permintaan lainnya di menu **Antrean Persetujuan**.`);
    }

    return {
      text: lines.join('\n'),
      recommendedBooks: involvedBooks.slice(0, 4).map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 2) Procurement / New Book Recommendation
  if (
    norm.includes('pengadaan') ||
    norm.includes('beli') ||
    norm.includes('tambah buku') ||
    norm.includes('bulan ini') ||
    norm.includes('rekomendasi')
  ) {
    const categoryStats = VALID_BOOK_CATEGORIES.map((cat) => {
      const list = books.filter((b) => b.category === cat);
      const totalCopies = list.reduce((acc, b) => acc + getStockNumber(b, 'total'), 0);
      return { cat, label: CATEGORY_LABELS[cat], count: list.length, totalCopies };
    }).sort((a, b) => a.count - b.count || a.totalCopies - b.totalCopies);

    const weakestCats = categoryStats.slice(0, 2);
    const restockCandidates = [...zeroPhysical, ...lowStock].slice(0, 4);

    const lines = [
      `📊 **Rekomendasi Pengadaan Buku Baru Bulan Ini**`,
      `Berdasarkan audit **${books.length} judul koleksi** dan **${loans.length} riwayat sirkulasi**:`,
      '',
      '**1. Prioritas Restock Eksemplar Fisik (Habis / Menipis):**'
    ];

    if (restockCandidates.length > 0) {
      restockCandidates.forEach((b) => {
        const avail = getStockNumber(b, 'available');
        const tot = getStockNumber(b, 'total');
        lines.push(
          `• **${b.title}** (${b.jenjang || 'Umum'} Kls ${b.kelas || 'Semua'}) — sisa **${avail}/${tot} eks.** (rekomendasi tambah +5 s.d. +10 eksemplar)`
        );
      });
    } else {
      lines.push('• Seluruh koleksi fisik utama masih memiliki stok aman (> 2 eksemplar).');
    }

    lines.push('', '**2. Penyeimbangan Kategori Koleksi yang Masih Minim:**');
    weakestCats.forEach((c) => {
      lines.push(
        `• Cabang **${c.cat} (${c.label})** baru memiliki **${c.count} judul** (${c.totalCopies} total eksemplar). Disarankan menambah buku referensi terbaru atau menarik paket E-Book gratis dari menu **Ambil E-Book Kemendikdasmen**.`
      );
    });

    if (topBorrowed.length > 0 && topBorrowed[0].borrows > 0) {
      lines.push(
        '',
        `**3. Koleksi Terpopuler untuk Eksemplar Cadangan:** *"${topBorrowed[0].book.title}"* (${topBorrowed[0].borrows}x dipinjam).`
      );
    }

    return {
      text: lines.join('\n'),
      recommendedBooks: (restockCandidates.length > 0 ? restockCandidates : topBorrowed.map((x) => x.book))
        .slice(0, 4)
        .map(toBookCard)
        .filter(Boolean),
      mode: 'local'
    };
  }

  // 3) Inventory & Stock Audit (Zero / Low Stock / Most Borrowed)
  if (
    norm.includes('stok') ||
    norm.includes('habis') ||
    norm.includes('menipis') ||
    norm.includes('audit') ||
    norm.includes('inventaris') ||
    norm.includes('sering dipinjam') ||
    norm.includes('populer') ||
    norm.includes('kosong')
  ) {
    const lines = [
      `🔍 **Audit Stok & Inventaris Pustaka Agung**`,
      `Total koleksi terdaftar: **${books.length} judul** (${pureDigital.length} e-book digital murni tanpa stok fisik).`,
      ''
    ];

    lines.push(`**🔴 Stok Fisik Habis (0 eksemplar tersedia): ${zeroPhysical.length} judul**`);
    if (zeroPhysical.length > 0) {
      zeroPhysical.slice(0, 5).forEach((b) => {
        lines.push(
          `• **${b.title}** — Rak *${b.shelf || '-'}* (0/${getStockNumber(b, 'total')} eks.${
            b.pdfUrl ? ' • Versi PDF Digital tersedia' : ''
          })`
        );
      });
    } else if (zeroAll.length > 0 && pureDigital.length === zeroAll.length) {
      lines.push(`• Tidak ada buku fisik yang kehabisan stok (${pureDigital.length} judul berstok 0 merupakan E-Book Digital Murni).`);
    } else {
      lines.push('• Tidak ada buku cetak yang kehabisan stok saat ini.');
    }

    lines.push('', `**🟠 Stok Fisik Menipis (1–2 eksemplar): ${lowStock.length} judul**`);
    if (lowStock.length > 0) {
      lowStock.slice(0, 5).forEach((b) => {
        lines.push(
          `• **${b.title}** — tersisa **${getStockNumber(b, 'available')}/${getStockNumber(b, 'total')} eks.** di *${
            b.shelf || '-'
          }*`
        );
      });
    } else {
      lines.push('• Belum ada buku cetak dengan stok menipis (<= 2 eksemplar).');
    }

    lines.push('', '**🏆 Buku Paling Sering Dipinjam:**');
    const activeTop = topBorrowed.filter((x) => x.borrows > 0).slice(0, 3);
    if (activeTop.length > 0) {
      activeTop.forEach((item, i) => {
        lines.push(
          `${i + 1}. **${item.book.title}** — **${item.borrows} eksemplar** dipinjam (sisa rak: ${getStockNumber(
            item.book,
            'available'
          )} eks.)`
        );
      });
    } else {
      lines.push('• Belum ada transaksi peminjaman tercatat; koleksi dengan rating tertinggi ditampilkan di bawah.');
    }

    const cards = [...zeroPhysical, ...lowStock, ...topBorrowed.map((x) => x.book)]
      .filter((book, idx, arr) => book && arr.findIndex((b) => b.id === book.id) === idx)
      .slice(0, 4)
      .map(toBookCard);

    return {
      text: lines.join('\n'),
      recommendedBooks: cards,
      mode: 'local'
    };
  }

  // 4) Specific book inquiry from Admin
  const matchedBooks = findMatchingBooks(message, books, 3);
  if (matchedBooks.length > 0) {
    const lines = [`📚 **Hasil Cek Inventaris untuk "${message}"**`, ''];
    matchedBooks.forEach((b) => {
      const avail = getStockNumber(b, 'available');
      const total = getStockNumber(b, 'total');
      const borrows = borrowCounts.get(b.id) || 0;
      lines.push(
        `• **${b.title}** (*${b.kodeBuku || '-'}*) — Stok rak: **${avail}/${total} eks.** • Lokasi: *${
          b.shelf || '-'
        }* • Total dipinjam: **${borrows}x**${b.pdfUrl ? ' • PDF Digital Ready' : ''}`
      );
    });
    return {
      text: lines.join('\n'),
      recommendedBooks: matchedBooks.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 5) Executive Daily Overview Fallback
  const totalCopies = books.reduce((sum, b) => sum + getStockNumber(b, 'total'), 0);
  const availCopies = books.reduce((sum, b) => sum + getStockNumber(b, 'available'), 0);
  return {
    text:
      `👑 **Ringkasan Eksekutif — The Archivist's Oracle**\n\n` +
      `• **Total Koleksi:** ${books.length} judul (${availCopies}/${totalCopies} eksemplar fisik tersedia di rak)\n` +
      `• **Perhatian Stok:** ${zeroPhysical.length} habis • ${lowStock.length} menipis (≤ 2 eks.)\n` +
      `• **Sirkulasi:** ${pendingLoans.length} menunggu persetujuan • ${activeLoans.length} aktif • ${overdueLoans.length} terlambat\n` +
      `• **Anggota Terdaftar:** ${members.length} akun siswa & guru\n\n` +
      `Tanyakan detail audit stok, ringkasan antrean pending, atau rekomendasi pengadaan buku baru bulan ini kapan saja!`,
    recommendedBooks: [...zeroPhysical, ...lowStock, ...topBorrowed.map((x) => x.book)]
      .filter((b, i, a) => b && a.findIndex((x) => x.id === b.id) === i)
      .slice(0, 3)
      .map(toBookCard),
    mode: 'local'
  };
}

// ============================================================================
// SMART FALLBACK #2: E-GRIMOIRE DIGITAL READER COMPANION
// ============================================================================
function runLocalEGrimoireCompanion(message, { activeBook, activeChapter, digitalPages = [] }) {
  const norm = normalizeText(message);
  const pages = Array.isArray(digitalPages) && digitalPages.length > 0
    ? digitalPages
    : getBookDigitalPages(activeBook);
  const chapter = activeChapter || pages[0] || {
    chapterNumber: 1,
    title: `Bab I: ${activeBook?.title || 'Naskah Digital'}`,
    content: activeBook?.synopsis || ''
  };

  const chapterText = String(chapter.content || '');
  const paragraphs = chapterText
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const sentences = chapterText
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  // 1) Comprehension Quiz Generator
  if (
    norm.includes('kuis') ||
    norm.includes('soal') ||
    norm.includes('pertanyaan') ||
    norm.includes('latihan') ||
    norm.includes('uji pemahaman')
  ) {
    const keySentence1 = sentences[0] || `Isi utama dari ${chapter.title}.`;
    const keySentence2 =
      sentences[Math.floor(sentences.length / 2)] ||
      activeBook?.synopsis ||
      'Konsep utama yang disampaikan penulis dalam bab ini.';
    const keySentence3 =
      sentences[sentences.length - 1] ||
      'Refleksi atau hikmah penutup dari bacaan.';

    const quizText =
      `🧠 **Kuis Pemahaman Singkat — ${activeBook?.title}**\n` +
      `📖 *Berdasarkan: ${chapter.title}*\n\n` +
      `**1. Pemahaman Alur / Gagasan Pembuka**\n` +
      `Berdasarkan bagian awal bab ini, gagasan atau situasi utama apa yang diperkenalkan oleh **${
        activeBook?.author || 'penulis'
      }**?\n` +
      `*(Petunjuk: perhatikan kalimat pembuka bab)*\n\n` +
      `**2. Analisis Inti Bab**\n` +
      `Mengapa konsep/peristiwa di bagian tengah bab ini penting untuk memahami tema **${
        CATEGORY_LABELS[activeBook?.category] || activeBook?.category || 'bacaan ini'
      }**?\n\n` +
      `**3. Refleksi & Penerapan**\n` +
      `Pelajaran atau aksi nyata apa yang bisa kamu tarik dari penutup bab *"${chapter.title}"* untuk kegiatan belajarmu hari ini?\n\n` +
      `---\n` +
      `🔑 **Kunci Ringkas Referensi Bab:**\n` +
      `• **Poin 1:** ${keySentence1.slice(0, 150)}${keySentence1.length > 150 ? '…' : ''}\n` +
      `• **Poin 2:** ${keySentence2.slice(0, 150)}${keySentence2.length > 150 ? '…' : ''}\n` +
      `• **Poin 3:** ${keySentence3.slice(0, 150)}${keySentence3.length > 150 ? '…' : ''}`;

    return {
      text: quizText,
      recommendedBooks: activeBook ? [toBookCard(activeBook)] : [],
      mode: 'local'
    };
  }

  // 2) Explain Difficult Terms / Concepts
  if (
    norm.includes('istilah') ||
    norm.includes('arti') ||
    norm.includes('makna') ||
    norm.includes('jelaskan') ||
    norm.includes('maksud') ||
    norm.includes('sulit')
  ) {
    const combinedNorm = normalizeText(`${chapter.title} ${chapterText} ${message}`);
    const matchedGlossary = TERM_GLOSSARY.filter((entry) =>
      entry.keys.some((k) => combinedNorm.includes(k))
    ).slice(0, 4);

    if (matchedGlossary.length > 0) {
      const lines = [
        `✨ **Glosarium & Penjelasan Istilah — ${chapter.title}**`,
        ''
      ];
      matchedGlossary.forEach((item, idx) => {
        lines.push(`**${idx + 1}. ${item.term}**`);
        lines.push(`${item.meaning}\n`);
      });
      lines.push(
        `💬 *Masih ada kata tertentu di bab ini yang bikin bingung? Ketik saja kata tersebut di sini!*`
      );
      return {
        text: lines.join('\n'),
        recommendedBooks: [],
        mode: 'local'
      };
    }

    // Dynamic highlight of key capitalized/domain words from the chapter
    const interestingWords = Array.from(
      new Set(
        (chapterText.match(/\b[A-Z][a-zA-Z-]{4,}\b/g) || []).filter(
          (w) => !['Selamat', 'Setiap', 'Namun', 'Ketika', 'Dalam', 'Dengan', 'Untuk'].includes(w)
        )
      )
    ).slice(0, 4);

    return {
      text:
        `✨ **Penjelasan Konsep Utama — ${chapter.title}**\n\n` +
        `Bab ini merupakan bagian dari buku **"${activeBook?.title}"** karya *${activeBook?.author}* (Cabang: **${
          CATEGORY_LABELS[activeBook?.category] || activeBook?.category || 'Pustaka'
        }**).\n\n` +
        (interestingWords.length > 0
          ? `• **Kata Kunci Penting di Bab Ini:** ${interestingWords.map((w) => `**${w}**`).join(', ')}.\n`
          : '') +
        `• **Konteks Inti:** ${paragraphs[0]?.slice(0, 240) || activeBook?.synopsis || ''}${
          (paragraphs[0]?.length || 0) > 240 ? '…' : ''
        }\n\n` +
        `💡 Jika ada kalimat atau istilah spesifik yang ingin dibedah, sebutkan langsung katanya agar aku jelaskan lebih sederhana!`,
      recommendedBooks: [],
      mode: 'local'
    };
  }

  // 3) Chapter / Book Summary (Default for "ringkas", "rangkum", "inti", or general reader question)
  const summaryPoints = paragraphs.slice(0, 3).map((p, idx) => {
    const firstSentence = p.split(/(?<=[.!?])\s+/)[0] || p;
    return `${idx + 1}. ${firstSentence.slice(0, 190)}${firstSentence.length > 190 ? '…' : ''}`;
  });

  // If user asked a specific keyword question inside the chapter, try to match paragraph
  const queryTokens = norm
    .split(' ')
    .filter((w) => w.length >= 4 && !['ringkas', 'rangkum', 'bab', 'buku', 'tentang', 'siapa', 'bagaimana'].includes(w));
  const relevantPara =
    queryTokens.length > 0
      ? paragraphs.find((p) => queryTokens.some((tok) => normalizeText(p).includes(tok)))
      : null;

  if (relevantPara && !norm.includes('ringkas') && !norm.includes('rangkum')) {
    return {
      text:
        `📖 **Jawaban Berdasarkan "${chapter.title}" (${activeBook?.title})**\n\n` +
        `Berdasarkan naskah yang sedang kamu baca:\n` +
        `> "${relevantPara.slice(0, 320)}${relevantPara.length > 320 ? '…' : ''}"\n\n` +
        `✨ Intinya, bagian ini menegaskan tema **${
          CATEGORY_LABELS[activeBook?.category] || activeBook?.category || 'utama buku'
        }** yang ditulis oleh *${activeBook?.author}*. Mau kubuatkan **kuis pemahaman singkat** atau **ringkasan penuh bab ini**?`,
      recommendedBooks: [],
      mode: 'local'
    };
  }

  return {
    text:
      `📖 **Ringkasan ${chapter.title}**\n` +
      `*Buku: ${activeBook?.title} — ${activeBook?.author}*\n\n` +
      (summaryPoints.length > 0
        ? `**Poin-Poin Utama Bab Ini:**\n${summaryPoints.join('\n')}\n\n`
        : `${activeBook?.synopsis || 'Naskah digital siap dipelajari.'}\n\n`) +
      `📚 Total bab digital tersedia di E-Grimoire: **${pages.length} bab**. Kamu juga bisa meminta **"Jelaskan istilah sulit di bab ini"** atau **"Buatkan kuis pemahaman singkat"**!`,
    recommendedBooks: [],
    mode: 'local'
  };
}

// ============================================================================
// SMART FALLBACK #3: THE ASTRAL LIBRARIAN (SISWA, GURU & TAMU SPECIALIST)
// ============================================================================
export function runLocalAstralLibrarian(message, context = {}) {
  const {
    books = [],
    loans = [],
    quests = [],
    role = 'tamu',
    activeBook = null,
    activeChapter = null,
    digitalPages = null,
    schoolSettings = null
  } = context;

  // If opened from inside E-Grimoire Reader with an active book, prioritize Reader Companion!
  if (activeBook) {
    return runLocalEGrimoireCompanion(message, {
      activeBook,
      activeChapter,
      digitalPages
    });
  }

  const norm = normalizeText(message);
  const schoolName = schoolSettings?.nama_sekolah || 'Perpustakaan Sekolah';
  const libraryName = schoolSettings?.nama_perpustakaan || "The Grand Alchemist's Archive";

  // 1) Guest / Operational Guide
  if (
    norm.includes('cara pinjam') ||
    norm.includes('bagaimana cara meminjam') ||
    norm.includes('cara kerja') ||
    norm.includes('jam operasional') ||
    norm.includes('jam buka') ||
    norm.includes('panduan') ||
    norm.includes('tamu')
  ) {
    const popularBooks = [...books]
      .sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))
      .slice(0, 3);

    return {
      text:
        `🧭 **Panduan Layanan ${libraryName} (${schoolName})**\n\n` +
        `**🕒 Jam Operasional Layanan Fisik:**\n` +
        `• Senin – Jumat: **07.00 – 15.30 WIB**\n` +
        `• Sabtu: **07.30 – 12.00 WIB**\n` +
        `• E-Grimoire & Katalog Digital: **Akses 24 Jam Nonstop**\n\n` +
        `**📚 Cara Meminjam Buku di Perpustakaan:**\n` +
        `1. **Mode Tamu** dapat langsung menjelajahi **${books.length} koleksi katalog**, membaca cuplikan buku digital di **E-Grimoire Reader**, dan berkonsultasi dengan AI.\n` +
        `2. Untuk **Pinjam Fisik (bawa pulang)**, klik tombol **Masuk Akun** lalu login menggunakan **Username / NISN** Siswa atau Guru.\n` +
        `3. Pilih buku yang stok fisiknya tersedia → klik **Ajukan Pinjam Fisik** (maks. 4 buku untuk Siswa selama 7 hari; Guru dapat mengajukan **Pinjaman Paket Kelas** sekaligus).\n` +
        `4. Tunjukkan **KTA Digital (QR Code)** di meja pustakawan saat mengambil buku!\n\n` +
        `Berikut beberapa koleksi favorit yang bisa langsung kamu lihat atau baca cuplikan digitalnya:`,
      recommendedBooks: popularBooks.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 2) Teacher Class-Package / High-Stock Book Finder
  const minStockRequested = extractRequestedMinStock(message);
  const gradeRequested = extractRequestedGrade(message);
  const isTeacherBulkQuery =
    minStockRequested >= 2 ||
    norm.includes('satu kelas') ||
    norm.includes('tugas kelas') ||
    norm.includes('paket kelas') ||
    norm.includes('stok banyak') ||
    (role === 'guru' && (norm.includes('stok') || norm.includes('kelas') || norm.includes('paket')));

  if (isTeacherBulkQuery) {
    const minNeeded = minStockRequested >= 2 ? minStockRequested : 3;
    let candidates = books.filter((b) => getStockNumber(b, 'available') >= minNeeded);

    // Apply subject/topic filter if mentioned
    const topicMatches = findMatchingBooks(message, candidates, 10);
    if (topicMatches.length > 0) {
      candidates = topicMatches;
    }

    // Apply grade filter if explicitly mentioned and yields results
    if (gradeRequested) {
      const gradeMatches = candidates.filter(
        (b) => String(b.kelas || '') === gradeRequested || String(b.kelas || '') === 'Semua'
      );
      if (gradeMatches.length > 0) candidates = gradeMatches;
    }

    candidates = [...candidates]
      .sort((a, b) => getStockNumber(b, 'available') - getStockNumber(a, 'available'))
      .slice(0, 4);

    if (candidates.length === 0) {
      const highestAvailable = [...books]
        .filter((b) => getStockNumber(b, 'available') > 0)
        .sort((a, b) => getStockNumber(b, 'available') - getStockNumber(a, 'available'))
        .slice(0, 3);
      return {
        text:
          `📜 **Pencarian Paket Buku Kelas (Minimal ${minNeeded} Eksemplar)**\n\n` +
          `Belum ditemukan buku yang cocok persis dengan stok ≥ **${minNeeded} eksemplar** pada kriteria tersebut. ` +
          `Namun, berikut buku dengan stok fisik terbanyak yang siap dipakai untuk pembelajaran kelas (atau siswa dapat membaca versi E-Grimoire / PDF secara bersamaan tanpa batas eksemplar):`,
        recommendedBooks: highestAvailable.map(toBookCard).filter(Boolean),
        mode: 'local'
      };
    }

    const lines = [
      `📜 **Rekomendasi Buku Siap Pinjam Satu Kelas (Stok ≥ ${minNeeded} Eksemplar${
        gradeRequested ? ` • Kelas ${gradeRequested}` : ''
      })**`,
      ''
    ];
    candidates.forEach((b, idx) => {
      lines.push(
        `${idx + 1}. **${b.title}** — Tersedia **${getStockNumber(b, 'available')} eks.** (dari ${getStockNumber(
          b,
          'total'
        )}) • Rak: *${b.shelf || '-'}* • ${b.jenjang || 'Umum'} Kls ${b.kelas || 'Semua'}`
      );
    });
    lines.push(
      '',
      `💡 *Tip untuk Guru:* Klik kartu buku di bawah untuk membuka detail, lalu pilih **Pinjam Paket Kelas (1 Hari)** atau **Pinjam Reguler Kelas** di *Mentor's Sanctum*.`
    );

    return {
      text: lines.join('\n'),
      recommendedBooks: candidates.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 3) Digital-Ready Books Inquiry ("baca digital sekarang", "ebook", "pdf")
  if (
    norm.includes('baca digital') ||
    norm.includes('e-book') ||
    norm.includes('ebook') ||
    norm.includes('pdf') ||
    norm.includes('online')
  ) {
    const pdfBooks = books.filter((b) => Boolean(b.pdfUrl || b.link_pdf));
    const digitalPicks = (pdfBooks.length > 0 ? pdfBooks : books).slice(0, 4);

    return {
      text:
        `✨ **Koleksi Siap Baca Digital Sekarang!**\n\n` +
        `Seluruh **${books.length} buku** di perpustakaan memiliki akses **E-Grimoire Reader**, dan **${pdfBooks.length} judul** dilengkapi **PDF 3D Flipbook Reader** penuh!\n` +
        `Langsung klik tombol **Baca Digital** pada kartu buku di bawah ini — tanpa antre stok fisik:`,
      recommendedBooks: digitalPicks.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 4) Specific Book Availability & Shelf Check (e.g., "Apakah buku Bumi masih ada di rak?")
  const specificMatches = findMatchingBooks(message, books, 4);
  const looksLikeSpecificLookup =
    specificMatches.length > 0 &&
    !norm.includes('populer') &&
    !norm.includes('hari ini') &&
    !norm.includes('seru');

  if (looksLikeSpecificLookup) {
    const top = specificMatches[0];
    const avail = getStockNumber(top, 'available');
    const total = getStockNumber(top, 'total');

    const lines = [
      `🔎 **Status Ketersediaan Koleksi — "${top.title}"**`,
      `• **Penulis:** ${top.author}`,
      `• **Lokasi Rak:** ${top.shelf || 'Rak Utama'} (${top.jenjang || 'Umum'} • Kelas ${top.kelas || 'Semua'})`,
      `• **Stok Fisik:** ${
        avail > 0
          ? `✅ **Tersedia ${avail} eksemplar** (dari total ${total} eksemplar)`
          : total === 0
            ? `📘 **Koleksi E-Book Digital Murni** (khusus baca online tanpa antre)`
            : `⏳ **Stok Fisik Sedang Habis (0/${total})** — tetapi kamu tetap bisa membacanya langsung lewat **E-Grimoire / PDF Digital** sekarang juga!`
      }`
    ];

    if (specificMatches.length > 1) {
      lines.push('', `**Koleksi terkait lainnya yang cocok (${specificMatches.length - 1} judul):**`);
      specificMatches.slice(1).forEach((b) => {
        lines.push(
          `• **${b.title}** — ${
            getStockNumber(b, 'available') > 0
              ? `Tersedia ${getStockNumber(b, 'available')} eks. (${b.shelf || '-'})`
              : 'Baca Digital Tersedia'
          }`
        );
      });
    }

    if (role === 'tamu') {
      lines.push(
        '',
        `🧭 *Info Tamu:* Kamu bisa langsung klik **Baca Digital** atau **Lihat Detail** di kartu bawah. Untuk **Pinjam Fisik**, silakan masuk sebagai Siswa/Guru terlebih dahulu.`
      );
    }

    return {
      text: lines.join('\n'),
      recommendedBooks: specificMatches.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // 5) Popular / Today's Recommendation (Role-tailored)
  const borrowCounts = countBorrowsByBook(loans);
  const ranked = [...books]
    .sort((a, b) => {
      const scoreA = (Number(a.rating) || 0) * 10 + (borrowCounts.get(a.id) || 0) * 3 + (a.pdfUrl ? 4 : 0);
      const scoreB = (Number(b.rating) || 0) * 10 + (borrowCounts.get(b.id) || 0) * 3 + (b.pdfUrl ? 4 : 0);
      return scoreB - scoreA;
    });

  // If user asked for a specific topic in recommendation (e.g. "literasi sains & sejarah")
  const picks = specificMatches.length > 0 ? specificMatches : ranked.slice(0, 4);

  if (role === 'guru') {
    return {
      text:
        `📜 **Kurasi Literasi untuk Guru Pengampu**\n\n` +
        `Berikut rekomendasi koleksi unggulan yang ideal untuk bahan ajar, tugas literasi GLS, maupun pinjaman paket kelas:\n` +
        picks
          .map(
            (b, i) =>
              `${i + 1}. **${b.title}** (*${b.category}*) — Stok rak: **${getStockNumber(
                b,
                'available'
              )} eks.** di *${b.shelf || '-'}*`
          )
          .join('\n'),
      recommendedBooks: picks.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  if (role === 'tamu') {
    return {
      text:
        `🌟 **Koleksi Paling Populer di ${libraryName}**\n\n` +
        `Selamat datang, Pengunjung! Berikut daftar buku terpopuler & berperingkat tertinggi yang bisa langsung kamu intip detailnya atau baca cuplikan digitalnya tanpa login:\n` +
        picks
          .map(
            (b, i) =>
              `${i + 1}. **${b.title}** karya *${b.author}* (${
                Number(b.rating) > 0 ? `★ ${Number(b.rating).toFixed(1)}` : 'Pilihan Pustakawan'
              } • Rak ${b.shelf || '-'})`
          )
          .join('\n'),
      recommendedBooks: picks.map(toBookCard).filter(Boolean),
      mode: 'local'
    };
  }

  // Siswa
  const activeQuest = (quests || []).find((q) => !q.claimed);
  return {
    text:
      `✨ **Rekomendasi Grimoire Seru Hari Ini untuk Cendekiawan!**\n\n` +
      `Aku sudah memilah **${picks.length} koleksi terbaik** dari katalog perpustakaan untukmu:\n` +
      picks
        .map(
          (b, i) =>
            `${i + 1}. **${b.title}** (*${b.author}*) — ${
              getStockNumber(b, 'available') > 0
                ? `Tersedia ${getStockNumber(b, 'available')} eks. di ${b.shelf || '-'}`
                : 'Tersedia Baca Digital'
            }`
        )
        .join('\n') +
      (activeQuest
        ? `\n\n🎯 *Tip Misi Aktif:* Selesaikan quest **"${activeQuest.title}"** (${activeQuest.desc}) untuk meraih **+${activeQuest.xpReward} XP**!`
        : ''),
    recommendedBooks: picks.map(toBookCard).filter(Boolean),
    mode: 'local'
  };
}

// ============================================================================
// PUBLIC API 1: ASK ARCHIVIST'S ORACLE (ADMIN)
// ============================================================================
export async function askArchivistOracle({ message, history = [], context = {} }) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    return {
      text: 'Silakan tuliskan pertanyaan seputar audit stok, antrean peminjaman, atau pengadaan buku.',
      recommendedBooks: [],
      mode: getAIStatus().mode
    };
  }

  const snapshot = buildLibraryContextSnapshot({
    ...context,
    userRole: 'admin',
    userQuery: cleanMsg
  });

  if (getGeminiApiKey()) {
    try {
      const systemInstruction =
        `Kamu adalah "The Archivist's Oracle", AI Spesialis Manajemen Perpustakaan untuk Admin di "${snapshot.libraryName}" (${snapshot.schoolName}). ` +
        `Jawab dalam Bahasa Indonesia yang rapi, profesional, ringkas, dengan nuansa hangat pustakawan modern-alkemis. ` +
        `Gunakan HANYA data nyata perpustakaan yang disediakan di konteks JSON (jangan mengarang judul buku atau angka fiktif). ` +
        `Fokus pada: audit stok habis/menipis (<=2), prioritas persetujuan pinjaman pending (Guru/kelas vs Siswa), buku paling sering dipinjam, dan rekomendasi pengadaan buku.`;

      const prompt =
        `DATA PERPUSTAKAAN TERKINI (JSON):\n${JSON.stringify(snapshot)}\n\n` +
        `PERTANYAAN ADMIN:\n${cleanMsg}`;

      const text = await callGeminiAPI({ systemInstruction, prompt, history, temperature: 0.5 });
      const mentioned = extractBooksMentionedInText(text, context.books || [], 4);
      const fallbackCards =
        mentioned.length > 0
          ? mentioned
          : findMatchingBooks(cleanMsg, context.books || [], 3);

      return {
        text,
        recommendedBooks: fallbackCards.map(toBookCard).filter(Boolean),
        mode: 'gemini'
      };
    } catch {
      // Seamless smart fallback if Gemini fails or quota exceeded
    }
  }

  return runLocalArchivistOracle(cleanMsg, context);
}

// ============================================================================
// PUBLIC API 2: ASK ASTRAL LIBRARIAN (SISWA, GURU & TAMU + E-GRIMOIRE COMPANION)
// ============================================================================
export async function askAstralLibrarian({ message, history = [], role = 'tamu', context = {} }) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    return {
      text: 'Halo! Ada buku yang ingin kamu cari atau diskusikan hari ini?',
      recommendedBooks: [],
      mode: getAIStatus().mode
    };
  }

  const normalizedRole = role || 'tamu';
  const snapshot = buildLibraryContextSnapshot({
    ...context,
    userRole: normalizedRole,
    userQuery: cleanMsg
  });

  if (getGeminiApiKey()) {
    try {
      const roleGuide =
        normalizedRole === 'guru'
          ? 'Pengguna adalah GURU. Bantu mencari buku dengan stok fisik cukup untuk satu kelas/tugas, sebutkan jumlah stok tersedia dan lokasi rak.'
          : normalizedRole === 'siswa'
            ? 'Pengguna adalah SISWA. Bantu pencarian buku, ketersediaan rak, baca digital, rekomendasi bacaan seru, dan selaraskan dengan quest literasi.'
            : 'Pengguna adalah TAMU (Pengunjung Umum belum login). Ramah menjelaskan jam layanan, cara meminjam (harus login sebagai Siswa/Guru untuk pinjam fisik), koleksi populer, dan cuplikan baca digital.';

      const readerAddon = context.activeBook
        ? ` Pengguna saat ini sedang membuka buku "${context.activeBook.title}" di E-Grimoire Digital Reader (Bab aktif: "${
            context.activeChapter?.title || 'Bab I'
          }"). Gunakan teks bab pada digitalPages untuk membuat ringkasan, menjelaskan istilah sulit, atau membuat kuis pemahaman singkat.`
        : '';

      const systemInstruction =
        `Kamu adalah "The Astral Librarian", AI Layanan Perpustakaan di "${snapshot.libraryName}" (${snapshot.schoolName}). ` +
        `${roleGuide}${readerAddon} ` +
        `Jawab dalam Bahasa Indonesia yang ramah, jelas, dan akurat berdasarkan data JSON perpustakaan. ` +
        `Jika menyebut buku dari katalog, tulis judul persisnya dan informasikan lokasi rak serta stok fisiknya (atau tawarkan baca digital jika stok fisik 0).`;

      const prompt =
        `DATA PERPUSTAKAAN TERKINI (JSON):\n${JSON.stringify(snapshot)}\n\n` +
        `PERTANYAAN PENGGUNA (${normalizedRole.toUpperCase()}):\n${cleanMsg}`;

      const text = await callGeminiAPI({ systemInstruction, prompt, history, temperature: 0.65 });
      const mentioned = extractBooksMentionedInText(text, context.books || [], 4);
      const fallbackCards =
        mentioned.length > 0
          ? mentioned
          : context.activeBook
            ? []
            : findMatchingBooks(cleanMsg, context.books || [], 3);

      return {
        text,
        recommendedBooks: fallbackCards.map(toBookCard).filter(Boolean),
        mode: 'gemini'
      };
    } catch {
      // Seamless smart fallback
    }
  }

  return runLocalAstralLibrarian(cleanMsg, { ...context, role: normalizedRole });
}

// ============================================================================
// PUBLIC API 3: MAGIC BOOK AUTO-GENERATOR (ADMIN ADD BOOK FORM)
// Auto-fills fantasy subtitle, synopsis, category, and alchemy ingredients!
// ============================================================================
export function generateLocalBookDetails({
  title = '',
  author = '',
  jenjang = 'SMK',
  kelas = '10',
  jenisBuku = 'Buku Paket Wajib'
} = {}) {
  const cleanTitle = String(title || '').trim() || 'Grimoire Pengetahuan Baru';
  const norm = normalizeText(cleanTitle);

  const rules = [
    {
      match: /sejarah|nusantara|kerajaan|majapahit|sriwijaya|peradaban|pancasila|ppkn|ips|geografi|sosiologi|biografi|kronik/,
      category: 'Ancient Lore',
      subtitlePrefix: 'Kronik Agung Peradaban & Gulungan Memori',
      ingredients: ['wisdom', 'ember'],
      angle:
        'menelusuri jejak peradaban, dinamika sejarah, serta nilai kebijaksanaan luhur yang membentuk jati diri bangsa'
    },
    {
      match: /koding|coding|algoritma|pemrograman|python|javascript|jaringan|tkj|rpl|informatika|komputer|ai|kecerdasan|otomotif|tkr|elektronika|mesin|teknik|web|database/,
      category: 'Artificers Craft',
      subtitlePrefix: 'Manuskrip Rune Logika & Rekayasa Artificer',
      ingredients: ['craft', 'spark'],
      angle:
        'menguasai logika terstruktur, praktik rekayasa teknologi modern, dan keterampilan teknis terapan siap pakai'
    },
    {
      match: /fisika|kimia|biologi|matematika|kalkulus|sains|ipa|astronomi|kosmos|kuantum|eksperimen|energi|ekologi/,
      category: 'Alchemy',
      subtitlePrefix: 'Kitab Transmutasi Sains & Hukum Kosmos',
      ingredients: ['spark', 'craft'],
      angle:
        'membedah hukum alam, konsep ilmiah terukur, dan metode eksperimen untuk mengasah nalar kritis'
    },
    {
      match: /misteri|detektif|bayangan|rahasia|investigasi|horor|fantasi|bumi|bulan|petualangan|sihir|naga/,
      category: 'Bards Tales',
      subtitlePrefix: 'Hikayat Dunia Paralel & Misteri Tak Terungkap',
      ingredients: ['shadow', 'wind', 'ember'],
      angle:
        'membawa pembaca menyusuri alur penuh kejutan, teka-teki memikat, keberanian, dan ikatan persahabatan'
    },
    {
      match: /novel|puisi|sastra|bahasa|inggris|indonesia|dongeng|cerpen|laskar|pelangi|kisah|seni|musik/,
      category: 'Bards Tales',
      subtitlePrefix: 'Nyanyian Pena Emas & Lembaran Imajinasi',
      ingredients: ['ember', 'wind'],
      angle:
        'menghidupkan daya imajinasi, kepekaan bahasa, empati sosial, serta semangat juang lewat tuturan yang memikat'
    },
    {
      match: /filsafat|stoisisme|etika|agama|akhlak|budi pekerti|psikologi|motivasi|kebiasaan|ekonomi|akuntansi|bisnis|manajemen|kewirausahaan/,
      category: 'Philosophy',
      subtitlePrefix: 'Lentera Kebijaksanaan Batin & Strategi Hidup',
      ingredients: ['wisdom', 'ember'],
      angle:
        'menempa ketenangan berpikir, integritas karakter, dan ketajaman mengambil keputusan di kehidupan nyata'
    }
  ];

  const matched = rules.find((r) => r.match.test(norm)) || {
    category: 'Ancient Lore',
    subtitlePrefix: 'Grimoire Cendekiawan & Wawasan Nusantara',
    ingredients: ['wisdom', 'spark'],
    angle:
      'memperkaya cakrawala pengetahuan, keterampilan berpikir analitis, serta literasi komprehensif bagi pembaca'
  };

  const authorPart = author ? ` karya ${author}` : '';
  const levelPart =
    jenjang && jenjang !== 'Umum'
      ? ` Dirancang selaras untuk pembaca jenjang ${jenjang}${kelas && kelas !== 'Semua' ? ` Kelas ${kelas}` : ''}.`
      : '';

  return {
    subtitle: `${matched.subtitlePrefix} • ${cleanTitle}`,
    synopsis: `"${cleanTitle}"${authorPart} merupakan koleksi ${jenisBuku.toLowerCase()} dalam cabang ${
      matched.category
    } (${CATEGORY_LABELS[matched.category]}) yang mengajak pembaca ${matched.angle}.${levelPart}`,
    category: matched.category,
    ingredients: matched.ingredients,
    mode: 'local'
  };
}

export async function generateBookDetailsWithAI({
  title,
  author = '',
  jenjang = 'SMK',
  kelas = '10',
  jenisBuku = 'Buku Paket Wajib'
} = {}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new Error('Masukkan judul buku terlebih dahulu sebelum menjalankan Generate Detail via AI.');
  }

  if (getGeminiApiKey()) {
    try {
      const systemInstruction =
        `Kamu adalah asisten katalogisasi perpustakaan bertema fantasi-alkemis "The Grand Alchemist's Archive". ` +
        `Hasilkan HANYA JSON valid (tanpa markdown code block) dengan struktur tepat: ` +
        `{"subtitle": string, "synopsis": string, "category": one of ${JSON.stringify(
          VALID_BOOK_CATEGORIES
        )}, "ingredients": array of 2 to 3 strings chosen ONLY from ${JSON.stringify(
          VALID_INGREDIENT_IDS
        )}}. ` +
        `Bahasa Indonesia: subtitle puitis bertema fantasy-akademik (maks 70 karakter), synopsis informatif & menarik (2-3 kalimat).`;

      const prompt = `Buatkan detail katalogisasi untuk buku berjudul "${cleanTitle}"${
        author ? `, penulis "${author}"` : ''
      }, jenjang ${jenjang} kelas ${kelas}, jenis "${jenisBuku}".`;

      const raw = await callGeminiAPI({
        systemInstruction,
        prompt,
        temperature: 0.7,
        responseMimeType: 'application/json'
      });

      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned);

      const category = VALID_BOOK_CATEGORIES.includes(parsed.category)
        ? parsed.category
        : generateLocalBookDetails({ title: cleanTitle }).category;

      const ingredients = Array.isArray(parsed.ingredients)
        ? parsed.ingredients.filter((id) => VALID_INGREDIENT_IDS.includes(id)).slice(0, 3)
        : [];

      const fallback = generateLocalBookDetails({ title: cleanTitle, author, jenjang, kelas, jenisBuku });

      return {
        subtitle: String(parsed.subtitle || fallback.subtitle).trim(),
        synopsis: String(parsed.synopsis || fallback.synopsis).trim(),
        category,
        ingredients: ingredients.length > 0 ? ingredients : fallback.ingredients,
        mode: 'gemini'
      };
    } catch {
      // Seamless smart fallback
    }
  }

  return generateLocalBookDetails({ title: cleanTitle, author, jenjang, kelas, jenisBuku });
}
