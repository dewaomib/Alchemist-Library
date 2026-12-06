import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { Role } from '@prisma/client';
import prisma from './prisma.js';
import {
  extractGoogleDriveId,
  formatGoogleDriveDirectUrl
} from '../src/utils/urlHelpers.js';
import {
  attachSessionUser,
  clearSessionCookie,
  hashPassword,
  requireAuth,
  requireRoles,
  serializeUser,
  setSessionCookie,
  signSessionToken,
  verifyPassword
} from './auth.js';
import {
  enrichBook,
  matchesCurriculumFilter,
  normalizeNisn
} from '../src/utils/libraryUtils.js';
import {
  addDays,
  formatDateID,
  getDaysUntil,
  toISODate
} from '../src/utils/loanUtils.js';
import {
  calculateLoanFine,
  FINE_PER_DAY_RP,
  normalizeWhatsAppPhone
} from '../src/services/whatsappService.js';
import { extractMemberCodeFromScan } from '../src/utils/ktaUtils.js';
import { buildVisitorAnalytics } from '../src/utils/visitorUtils.js';
import {
  evaluateMemberClearance,
  formatClearanceLetterNumber
} from '../src/utils/clearanceUtils.js';
import {
  buildClassLeaderboard,
  countWords,
  MIN_SUMMARY_WORDS
} from '../src/utils/readingUtils.js';
import { getDigitalTomeContent } from '../src/data/digitalTomesContent.js';
import {
  DEFAULT_SCHOOL_SETTINGS,
  normalizeHexColor,
  normalizeSchoolSettings,
  validateImageDataUrl
} from '../src/utils/schoolSettingsUtils.js';
import {
  generateReadablePassword,
  resolveDefaultMemberPassword
} from '../src/utils/passwordUtils.js';
import {
  normalizeStudentGender,
  parseStudentClassDescriptor,
  validateEmailOptional,
  validateWhatsAppOptional
} from '../src/utils/studentExcelUtils.js';
import {
  mapSibiBookToLibraryPayload,
  normalizeSibiAssetUrl,
  SIBI_API_BASE,
  SIBI_SOURCES
} from '../src/utils/sibiBookUtils.js';
import {
  buildLibraryContextSnapshot,
  buildLibrarianSystemPrompt,
  buildOracleSystemPrompt,
  callGeminiAPI,
  extractBooksMentionedInText,
  findMatchingBooks,
  GEMINI_MODEL,
  generateLocalBookDetails,
  runLocalArchivistOracle,
  runLocalAstralLibrarian,
  toBookCard,
  VALID_BOOK_CATEGORIES,
  VALID_INGREDIENT_IDS
} from '../src/lib/libraryAI.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT_DIR = path.resolve(__dirname, '..');
const UPLOADS_ROOT_DIR = path.join(PROJECT_ROOT_DIR, 'uploads');

const FACTORY_RESET_CONFIRM_PHRASE = 'RESET DATA PERPUSTAKAAN';

async function recordAuditLog(db, actor, action, summary, details = null) {
  try {
    return await db.systemAuditLog.create({
      data: {
        action: String(action || 'SYSTEM_EVENT'),
        actorId: actor?.id || null,
        actorUsername: String(actor?.username || 'system'),
        actorName: String(actor?.nama || actor?.name || 'Administrator'),
        summary: String(summary || ''),
        details: details || undefined
      }
    });
  } catch (err) {
    console.error('[AuditLog Warning]', err?.message || err);
    return null;
  }
}

async function getOrCreateSchoolSettings(db = prisma) {
  try {
    let record = await db.schoolSetting.findUnique({ where: { id: 1 } });
    if (!record) {
      record = await db.schoolSetting.upsert({
        where: { id: 1 },
        update: {},
        create: { id: 1 }
      });
    }
    return normalizeSchoolSettings(record);
  } catch (err) {
    console.error('[SchoolSettings Fallback]', err?.message || err);
    return normalizeSchoolSettings(DEFAULT_SCHOOL_SETTINGS);
  }
}

function isLocalUploadPath(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s || /^data:/i.test(s) || /^https?:\/\//i.test(s)) return false;
  return s.startsWith('/uploads/') || s.startsWith('uploads/');
}

async function cleanupOrphanUploadFiles(candidatePaths = [], protectedPaths = []) {
  const protectedSet = new Set(
    protectedPaths
      .filter(isLocalUploadPath)
      .map((p) => path.resolve(PROJECT_ROOT_DIR, p.replace(/^\/+/, '')))
  );
  const uniqueTargets = new Set(
    candidatePaths
      .filter(isLocalUploadPath)
      .map((p) => path.resolve(PROJECT_ROOT_DIR, p.replace(/^\/+/, '')))
  );

  let removedCount = 0;
  for (const absPath of uniqueTargets) {
    if (!absPath.startsWith(UPLOADS_ROOT_DIR + path.sep)) continue;
    if (protectedSet.has(absPath)) continue;
    try {
      await fs.unlink(absPath);
      removedCount += 1;
    } catch {
      // Abaikan jika file sudah tidak ada di disk (misal deployment serverless)
    }
  }
  return removedCount;
}

async function resetTableSequencesTx(tx, tableNames = []) {
  const resetSequences = [];
  for (const tableName of tableNames) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tableName)) continue;
    try {
      const seqRows = await tx.$queryRawUnsafe(
        `
        SELECT pg_get_serial_sequence(quote_ident(n.nspname) || '.' || quote_ident(c.relname), a.attname) AS seq_name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public'
          AND c.relname = $1
          AND a.attnum > 0
          AND NOT a.attisdropped
          AND pg_get_serial_sequence(quote_ident(n.nspname) || '.' || quote_ident(c.relname), a.attname) IS NOT NULL
        `,
        tableName
      );
      for (const row of seqRows || []) {
        if (row?.seq_name) {
          await tx.$executeRawUnsafe(`SELECT setval($1::regclass, 1, false)`, row.seq_name);
          resetSequences.push(row.seq_name);
        }
      }
    } catch (seqErr) {
      console.warn(`[Sequence Reset Skip ${tableName}]`, seqErr?.message || seqErr);
    }
  }
  return resetSequences;
}

const VISUAL_BY_CATEGORY = {
  'Bards Tales': {
    coverRune: '☽',
    coverGradient: 'from-indigo-950 via-purple-900 to-slate-900',
    coverGradientStyle: 'linear-gradient(135deg, #1e1145 0%, #3b1d70 50%, #0f172a 100%)',
    accentColor: '#8B5CF6',
    ingredients: ['wind', 'shadow', 'ember']
  },
  Alchemy: {
    coverRune: '☉',
    coverGradient: 'from-emerald-950 via-teal-950 to-zinc-950',
    coverGradientStyle: 'linear-gradient(135deg, #062e22 0%, #064e3b 50%, #091a13 100%)',
    accentColor: '#10B981',
    ingredients: ['spark', 'craft']
  },
  'Artificers Craft': {
    coverRune: '✧',
    coverGradient: 'from-cyan-950 via-blue-950 to-neutral-950',
    coverGradientStyle: 'linear-gradient(135deg, #082f49 0%, #0369a1 50%, #091728 100%)',
    accentColor: '#06B6D4',
    ingredients: ['craft', 'spark']
  },
  'Ancient Lore': {
    coverRune: '🜃',
    coverGradient: 'from-yellow-950 via-amber-900 to-neutral-950',
    coverGradientStyle: 'linear-gradient(135deg, #451a03 0%, #78350f 50%, #1c1917 100%)',
    accentColor: '#D4AF37',
    ingredients: ['wisdom', 'ember']
  },
  Philosophy: {
    coverRune: '🜂',
    coverGradient: 'from-amber-950 via-stone-900 to-neutral-950',
    coverGradientStyle: 'linear-gradient(135deg, #2e1e12 0%, #573318 50%, #171311 100%)',
    accentColor: '#D4AF37',
    ingredients: ['wisdom', 'craft']
  }
};

const BOOK_INCLUDE = {
  reviews: {
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          role: true,
          kelas_label: true
        }
      }
    }
  },
  _count: { select: { loans: true } }
};

async function recalculateBookRating(db, bookId) {
  const agg = await db.review.aggregate({
    where: {
      bookId,
      rating: { not: null }
    },
    _avg: { rating: true },
    _count: { rating: true }
  });

  const ratedCount = Number(agg._count?.rating || 0);
  const nextRating =
    ratedCount > 0 ? Number((Number(agg._avg?.rating) || 0).toFixed(1)) : 0;

  return db.book.update({
    where: { id: bookId },
    data: { rating: nextRating },
    include: BOOK_INCLUDE
  });
}

function serializeBook(book, index = 0) {
  const category = book.category || 'Literasi & Umum';
  const visual = VISUAL_BY_CATEGORY[category] || {
    coverRune: '✦',
    coverGradient: 'from-amber-950 via-stone-900 to-neutral-950',
    accentColor: '#D4AF37',
    ingredients: ['wisdom', 'spark']
  };
  const digitalContent =
    Array.isArray(book.chapters) && book.chapters.length > 0
      ? book.chapters
      : getDigitalTomeContent({
          title: book.judul,
          author: book.penulis,
          category
        });
  const totalStock = Math.max(Number(book.total_stok || 0), Number(book.stok_fisik || 0));
  const stokFisik = Math.max(0, Number(book.stok_fisik || 0));

  const rawReviews = Array.isArray(book.reviews) ? book.reviews : [];
  const ratedReviews = rawReviews.filter(
    (r) => r.rating !== null && r.rating !== undefined && Number(r.rating) >= 1
  );
  const computedRating =
    ratedReviews.length > 0
      ? Number(
          (
            ratedReviews.reduce((sum, r) => sum + Number(r.rating), 0) /
            ratedReviews.length
          ).toFixed(1)
        )
      : book.rating !== null && book.rating !== undefined && Number.isFinite(Number(book.rating))
        ? Number(Number(book.rating).toFixed(1))
        : 0;

  return enrichBook(
    {
      id: book.id,
      kodeBuku: book.kode_buku,
      kode_buku: book.kode_buku,
      title: book.judul,
      judul: book.judul,
      subtitle: book.subtitle || `${book.jenis_buku || 'Pustaka'} • ${book.jenjang || 'Umum'}`,
      author: book.penulis,
      penulis: book.penulis,
      publisher: book.penerbit || '-',
      penerbit: book.penerbit || '-',
      publicationYear: Number(book.tahun_terbit) || 2024,
      tahun_terbit: Number(book.tahun_terbit) || 2024,
      jenjang: book.jenjang || 'Umum',
      kelas: book.kelas || 'Semua',
      jurusan: book.jurusan || 'Semua Jurusan',
      jenisBuku: book.jenis_buku || 'Umum',
      jenis_buku: book.jenis_buku || 'Umum',
      category,
      categoryLabel: `${category} (${book.jenis_buku || 'Pustaka Sekolah'})`,
      rating: computedRating,
      ratingCount: ratedReviews.length,
      xpReward: Number(book.xp_reward) || 120,
      pages: Number(book.pages) || 240,
      isbn: book.isbn || '',
      ddc: book.ddc || '000',
      callNumber: book.call_number || undefined,
      shelf: book.shelf || 'Rak Utama',
      status: stokFisik > 0 ? 'available' : 'borrowed',
      available: stokFisik > 0,
      totalStock,
      total_stok: totalStock,
      availableStock: stokFisik,
      stokFisik,
      stok_fisik: stokFisik,
      hasDigital: Boolean(book.link_pdf || (digitalContent && digitalContent.length > 0)),
      coverUrl: book.link_cover || '',
      link_cover: book.link_cover || '',
      pdfUrl: book.link_pdf || '',
      link_pdf: book.link_pdf || '',
      synopsis: book.synopsis || `${book.judul} oleh ${book.penulis}.`,
      digitalContent,
      coverRune: visual.coverRune,
      coverGradient: visual.coverGradient,
      coverGradientStyle: visual.coverGradientStyle,
      accentColor: visual.accentColor,
      ingredients: visual.ingredients,
      popular: (book._count?.loans || 0) > 1 || totalStock - stokFisik > 0,
      loanCount: book._count?.loans || 0,
      reviews: rawReviews.map((r) => ({
        id: r.id,
        userId: r.userId || null,
        user: r.reviewer_name,
        username: r.user?.username || null,
        role: r.user?.role ? String(r.user.role).toLowerCase() : null,
        rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
        comment: r.comment,
        createdAt: r.createdAt,
        date: new Date(r.createdAt).toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })
      }))
    },
    index
  );
}

function mapLoanStatusToUi(status) {
  const value = String(status || '').toUpperCase();
  if (value === 'ACTIVE' || value === 'OVERDUE' || value === 'APPROVED') return 'approved';
  if (value === 'RETURNED') return 'returned';
  if (value === 'REJECTED') return 'rejected';
  return 'pending';
}

function serializeLoan(loan) {
  const borrower = serializeUser(loan.user);
  const dueIso = loan.jatuh_tempo ? toISODate(loan.jatuh_tempo) : null;
  const borrowedDateObj = loan.tanggal_pinjam ? new Date(loan.tanggal_pinjam) : new Date();
  const borrowedDateISO = toISODate(borrowedDateObj);
  const statusUi = mapLoanStatusToUi(loan.status);

  return {
    id: loan.id,
    bookId: loan.bookId,
    kodeBuku: loan.book?.kode_buku || '',
    bookTitle: loan.book?.judul || 'Buku Pustaka',
    borrowerId: loan.userId,
    borrowerName: borrower?.name || 'Anggota',
    requesterName: borrower?.name || 'Anggota',
    requesterUsername: borrower?.username || '',
    requesterRole: borrower?.role || 'siswa',
    profileId: borrower?.id || loan.userId,
    borrowerCard: borrower?.cardCode || borrower?.nisn || '',
    borrowerNisn: borrower?.nisn || '',
    borrowerLevel: borrower?.level || '',
    borrowerPhone: borrower?.phone || '',
    className: loan.kelas_sasaran || borrower?.className || 'Umum',
    classLabel: borrower?.classLabel || 'Umum',
    loanType: loan.loan_type,
    loan_type: loan.loan_type,
    isPackage: loan.loan_type === 'CLASS_PACKAGE',
    targetClass: loan.kelas_sasaran || '',
    kelas_sasaran: loan.kelas_sasaran || '',
    lessonHours: loan.jam_pelajaran || '',
    jam_pelajaran: loan.jam_pelajaran || '',
    quantity: Number(loan.jumlah_eksemplar) || 1,
    jumlah_eksemplar: Number(loan.jumlah_eksemplar) || 1,
    borrowedDate: formatDateID(borrowedDateObj),
    borrowedDateISO,
    dueDate: dueIso,
    daysLeft: dueIso ? getDaysUntil(dueIso) : Number(loan.durasi_hari) || 7,
    maxDays: Number(loan.durasi_hari) || 7,
    status: statusUi,
    dbStatus: loan.status,
    notes: loan.catatan || '',
    rejectionReason: loan.alasan_tolak || '',
    returnedAt: loan.tanggal_kembali ? toISODate(loan.tanggal_kembali) : null,
    fineAmount: Number(loan.denda_nominal || 0),
    denda_nominal: Number(loan.denda_nominal || 0),
    finePaid: loan.denda_lunas !== undefined ? Boolean(loan.denda_lunas) : true,
    denda_lunas: loan.denda_lunas !== undefined ? Boolean(loan.denda_lunas) : true,
    transactionMethod: loan.metode_transaksi || 'CATALOG',
    createdAt: loan.createdAt
  };
}

function mapLogStatusToUi(status) {
  const value = String(status || '').toUpperCase();
  if (value === 'DINILAI' || value === 'GRADED') return 'graded';
  if (value === 'PERLU_REVISI' || value === 'NEEDS_REVISION') return 'needs_revision';
  return 'submitted';
}

function serializeReadingLog(log) {
  const user = serializeUser(log.user);
  const wordCount = Number(log.jumlah_kata) || countWords(log.ringkasan_hikmah || '');
  return {
    id: log.id,
    profileId: log.userId,
    studentId: log.userId,
    studentCard: user?.cardCode || user?.nisn || '',
    studentNisn: user?.nisn || '',
    studentName: user?.name || 'Siswa',
    className: user?.className || 'Umum',
    jenjang: user?.jenjang || 'SMK',
    kelas: user?.kelas || '10',
    jurusan: user?.jurusan || 'Semua Jurusan',
    bookId: log.bookId,
    kodeBuku: log.book?.kode_buku || '',
    bookTitle: log.book?.judul || 'Buku Pustaka',
    bookAuthor: log.book?.penulis || '',
    halaman_terakhir: Number(log.halaman_terakhir) || 0,
    lastPageRead: Number(log.halaman_terakhir) || 0,
    kutipan_favorit: log.kutipan_favorit || '',
    favoriteQuote: log.kutipan_favorit || '',
    ringkasan_hikmah: log.ringkasan_hikmah || '',
    summary: log.ringkasan_hikmah || '',
    wordCount,
    nilai_guru: log.nilai_guru != null ? Number(log.nilai_guru) : null,
    score: log.nilai_guru != null ? Number(log.nilai_guru) : null,
    catatan_guru: log.catatan_guru || '',
    feedback: log.catatan_guru || '',
    status_penilaian: log.status_penilaian,
    status: mapLogStatusToUi(log.status_penilaian),
    gradedBy: log.dinilai_oleh || '',
    submittedAt: log.tanggal_baca ? new Date(log.tanggal_baca).toISOString() : new Date().toISOString(),
    createdAt: log.createdAt
  };
}

function serializeBookmark(bm) {
  if (!bm) return null;
  return {
    id: bm.id,
    userId: bm.userId,
    bookId: bm.bookId,
    halaman_terakhir: Number(bm.halaman_terakhir) || 1,
    lastPageRead: Number(bm.halaman_terakhir) || 1,
    source: bm.source || 'text',
    chapterIndex: Number(bm.chapter_index) || 0,
    chapterTitle: bm.chapter_title || '',
    totalChapters: Math.max(1, Number(bm.total_chapters) || 1),
    scrollRatio: Number(bm.scroll_ratio) || 0,
    progressPercent: Number(bm.progress_percent) || 0,
    updatedAt: bm.updatedAt ? new Date(bm.updatedAt).toISOString() : new Date().toISOString()
  };
}

function buildApiRouter() {
  const router = express.Router();

  router.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, database: 'postgresql', orm: 'prisma' });
  });

  // ===========================================================================
  // AUTH: PURE USERNAME & PASSWORD + HTTP-ONLY COOKIE JWT
  // ===========================================================================
  router.get('/auth/me', (req, res) => {
    res.json({ user: serializeUser(req.user) });
  });

  router.post('/auth/login', async (req, res) => {
    const cleanUsername = String(req.body?.username || '')
      .trim()
      .replace(/^@+/, '');
    const password = String(req.body?.password || '');

    if (!cleanUsername || !password) {
      return res.status(400).json({
        error: 'Username / NISN dan password wajib diisi.'
      });
    }

    const normalizedNisn = normalizeNisn(cleanUsername);
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          {
            username: {
              equals: cleanUsername,
              mode: 'insensitive'
            }
          },
          ...(normalizedNisn ? [{ nisn: { equals: normalizedNisn } }] : [])
        ]
      }
    });

    if (!user) {
      return res.status(401).json({
        error: 'Username atau NISN tidak terdaftar di database perpustakaan.'
      });
    }

    const valid = await verifyPassword(password, user.password);
    if (!valid) {
      return res.status(401).json({
        error: 'Password salah. Periksa kembali kredensial akun Anda.'
      });
    }

    const token = await signSessionToken(user);
    setSessionCookie(res, token, req);

    return res.json({ user: serializeUser(user) });
  });

  router.post('/auth/register', async (req, res) => {
    const rawUsername = String(req.body?.username || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '.')
      .replace(/[^a-z0-9._-]/g, '');
    const password = String(req.body?.password || '');
    const nama = String(req.body?.nama || req.body?.name || '').trim();
    const rawNisn = normalizeNisn(req.body?.nisn || '');
    const jenjang = String(req.body?.jenjang || 'SMK').trim();
    const kelas = String(req.body?.kelas || '10').trim();
    const jurusan = String(req.body?.jurusan || 'Semua Jurusan').trim();

    if (!rawUsername || rawUsername.length < 3) {
      return res.status(400).json({
        error: 'Username minimal 3 karakter huruf/angka.'
      });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({
        error: 'Password minimal 6 karakter.'
      });
    }
    if (!nama) {
      return res.status(400).json({
        error: 'Nama lengkap wajib diisi.'
      });
    }
    if (rawNisn && !/^\d{6,20}$/.test(rawNisn)) {
      return res.status(400).json({
        error: 'NISN harus berupa teks digit angka (6–20 digit), contoh: 0081234567.'
      });
    }

    const existingUsername = await prisma.user.findFirst({
      where: { username: { equals: rawUsername, mode: 'insensitive' } }
    });
    if (existingUsername) {
      return res.status(409).json({
        error: `Username "${rawUsername}" sudah digunakan. Pilih username lain.`
      });
    }

    if (rawNisn) {
      const existingNisn = await prisma.user.findUnique({ where: { nisn: rawNisn } });
      if (existingNisn) {
        return res.status(409).json({
          error: `NISN "${rawNisn}" sudah terdaftar atas nama ${existingNisn.nama}.`
        });
      }
    }

    const passwordHash = await hashPassword(password);
    const jurusanSuffix =
      jenjang === 'SMK' && jurusan && jurusan !== 'Semua Jurusan' ? ` ${jurusan}` : '';
    const kelasLabel = `${jenjang} Kelas ${kelas}${jurusanSuffix}`;
    const cardCode = rawNisn
      ? `ARC-${rawNisn.slice(-6)}`
      : `ARC-${Math.floor(100000 + Math.random() * 899999)}`;

    const createdUser = await prisma.user.create({
      data: {
        username: rawUsername,
        password: passwordHash,
        role: Role.SISWA,
        nama,
        nisn: rawNisn || null,
        jenjang,
        kelas,
        jurusan,
        kelas_label: kelasLabel,
        guild_id: cardCode,
        title: `Siswa ${kelasLabel}`,
        phone: normalizeWhatsAppPhone(req.body?.phone || '') || null
      }
    });

    const token = await signSessionToken(createdUser);
    setSessionCookie(res, token, req);

    return res.status(201).json({ user: serializeUser(createdUser) });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(res, req);
    res.json({ ok: true });
  });

  router.post('/auth/xp', requireAuth, async (req, res) => {
    const delta = Math.max(0, Math.min(1000, Number(req.body?.delta || 0)));
    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: { xp: { increment: delta } }
    });
    res.json({ user: serializeUser(updated) });
  });

  // ===========================================================================
  // BOOKS CATALOG, SEARCH, FILTERS & EXCEL BULK IMPORT
  // ===========================================================================
  router.get('/books', async (req, res) => {
    const normFilter = (val) => {
      const s = String(val || '').trim();
      if (!s || s === 'Semua') return 'All';
      return s;
    };
    const jenjang = normFilter(req.query.jenjang);
    const kelas = normFilter(req.query.kelas);
    const jurusan = normFilter(req.query.jurusan);
    const jenisBuku = normFilter(req.query.jenis_buku || req.query.jenisBuku);
    const category = normFilter(req.query.category);
    const search = String(req.query.search || '').trim();
    const kodeBuku = String(req.query.kode_buku || '').trim();

    const where = {};
    if (kodeBuku) {
      where.kode_buku = { equals: kodeBuku, mode: 'insensitive' };
    }
    if (search) {
      where.OR = [
        { judul: { contains: search, mode: 'insensitive' } },
        { penulis: { contains: search, mode: 'insensitive' } },
        { kode_buku: { contains: search, mode: 'insensitive' } },
        { isbn: { contains: search, mode: 'insensitive' } },
        { synopsis: { contains: search, mode: 'insensitive' } }
      ];
    }
    if (category && category !== 'All') {
      where.category = category;
    }

    const dbBooks = await prisma.book.findMany({
      where,
      include: BOOK_INCLUDE,
      orderBy: [{ createdAt: 'asc' }]
    });

    const serialized = dbBooks
      .map((b, idx) => serializeBook(b, idx))
      .filter((book) =>
        matchesCurriculumFilter(book, {
          jenjang,
          kelas,
          jurusan,
          jenisBuku
        })
      );

    res.json({ books: serialized });
  });

  // LIVE KATALOG RESMI SIBI KEMENDIKDASMEN (KURIKULUM MERDEKA, NONTEKS, K-13)
  router.get('/books/sibi-catalog', requireRoles('ADMIN'), async (req, res) => {
    try {
      const sourceId = String(req.query.source || 'merdeka').trim().toLowerCase();
      const sourceMeta =
        SIBI_SOURCES.find((s) => s.id === sourceId) || SIBI_SOURCES[0];
      const jenjang = String(req.query.jenjang || 'ALL').trim().toUpperCase();
      const kelas = String(req.query.kelas || 'ALL').trim();
      const bookType = String(req.query.bookType || 'ALL').trim().toLowerCase();
      const q = String(req.query.q || '').trim();
      const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      const defaultStock = Math.max(0, Number(req.query.defaultStock ?? 0));

      const sibiParams = new URLSearchParams();
      sibiParams.set('limit', String(limit));
      sibiParams.set('offset', String(offset));
      sibiParams.set('type_pdf', 'true');

      if (q) sibiParams.set('title', q);

      if (jenjang === 'SMP') sibiParams.set('level_smp', 'true');
      else if (jenjang === 'SMA') sibiParams.set('level_sma', 'true');
      else if (jenjang === 'SMK') sibiParams.set('level_smk', 'true');
      else if (jenjang === 'SD') sibiParams.set('level_sd', 'true');

      if (/^(7|8|9|10|11|12)$/.test(kelas)) {
        sibiParams.set(`class_${kelas}`, 'true');
      }

      const upstreamUrl = `${SIBI_API_BASE}/${sourceMeta.endpoint}?${sibiParams.toString()}`;
      const upstream = await fetch(upstreamUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Alchemist-School-Library/1.0'
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!upstream.ok) {
        return res.status(502).json({
          error: `Server SIBI Kemendikdasmen mengembalikan status ${upstream.status}. Silakan coba beberapa saat lagi.`
        });
      }

      const payload = await upstream.json();
      const rawResults = Array.isArray(payload?.results) ? payload.results : [];

      let mapped = rawResults
        .filter((item) => Boolean(item?.attachment))
        .map((item) =>
          mapSibiBookToLibraryPayload(item, {
            preferredJenjang: jenjang,
            defaultStock,
            source: sourceMeta.id
          })
        );

      // Filter tambahan jenis buku (Buku Siswa vs Panduan Guru) di sisi server
      if (bookType === 'buku_siswa') {
        mapped = mapped.filter(
          (item) =>
            String(item.sibiBookType || '').toLowerCase() === 'buku_siswa' ||
            !/panduan guru/i.test(item.title)
        );
      } else if (bookType === 'buku_guru') {
        mapped = mapped.filter(
          (item) =>
            String(item.sibiBookType || '').toLowerCase() === 'buku_guru' ||
            /panduan guru/i.test(item.title)
        );
      }

      // Tandai buku yang sudah terdaftar di database perpustakaan sekolah
      const existingBooks = await prisma.book.findMany({
        select: { kode_buku: true, link_pdf: true }
      });
      const existingCodeSet = new Set(
        existingBooks.map((b) => String(b.kode_buku || '').toUpperCase())
      );
      const existingPdfSet = new Set(
        existingBooks
          .map((b) => normalizeSibiAssetUrl(b.link_pdf || '').toLowerCase())
          .filter(Boolean)
      );

      const items = mapped.map((item) => ({
        ...item,
        alreadyInLibrary:
          existingCodeSet.has(item.kodeBuku.toUpperCase()) ||
          (item.pdfUrl ? existingPdfSet.has(item.pdfUrl.toLowerCase()) : false)
      }));

      return res.json({
        source: sourceMeta.id,
        totalSize: Number(payload?.totalSize || items.length),
        limit,
        offset,
        items
      });
    } catch (err) {
      console.error('[SIBI Catalog Error]', err?.message || err);
      return res.status(502).json({
        error:
          'Tidak dapat terhubung ke katalog SIBI Kemendikdasmen saat ini. Anda masih bisa menggunakan tab Batch Link PDF atau Import Excel.'
      });
    }
  });

  // AUTO-FILL METADATA BUKU VIA ISBN (SIBI + OPEN LIBRARY)
  router.get('/books/isbn-lookup', requireRoles('ADMIN'), async (req, res) => {
    const rawIsbn = String(req.query.isbn || '').trim();
    const cleanIsbn = rawIsbn.replace(/[^0-9Xx]/g, '');
    if (cleanIsbn.length < 10) {
      return res.status(400).json({
        error: 'Masukkan nomor ISBN-10 atau ISBN-13 yang valid (minimal 10 digit).'
      });
    }

    try {
      // 1. Coba cari di Open Library terlebih dahulu (luas untuk buku fisik lokal & internasional)
      const olUrl = `https://openlibrary.org/api/books?bibkeys=ISBN:${encodeURIComponent(
        cleanIsbn
      )}&format=json&jscmd=data`;
      const olRes = await fetch(olUrl, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      });

      if (olRes.ok) {
        const olJson = await olRes.json();
        const entry = olJson?.[`ISBN:${cleanIsbn}`];
        if (entry?.title) {
          const yearMatch = String(entry.publish_date || '').match(/\b(19|20)\d{2}\b/);
          return res.json({
            found: true,
            source: 'Open Library',
            book: {
              title: String(entry.title || '').trim(),
              subtitle: String(entry.subtitle || '').trim(),
              author: Array.isArray(entry.authors)
                ? entry.authors.map((a) => a?.name).filter(Boolean).join(', ')
                : '',
              publisher: Array.isArray(entry.publishers)
                ? entry.publishers.map((p) => p?.name).filter(Boolean).join(', ')
                : '',
              publicationYear: yearMatch ? Number(yearMatch[0]) : 2024,
              isbn: rawIsbn,
              pages: Number(entry.number_of_pages) || 240,
              coverUrl: entry.cover?.large || entry.cover?.medium || entry.cover?.small || '',
              synopsis:
                typeof entry.notes === 'string'
                  ? entry.notes
                  : entry.notes?.value ||
                    (Array.isArray(entry.subjects)
                      ? `Topik: ${entry.subjects
                          .slice(0, 5)
                          .map((s) => s?.name)
                          .filter(Boolean)
                          .join(', ')}.`
                      : '')
            }
          });
        }
      }

      // 2. Fallback: coba Google Books API (bila tidak rate-limited)
      const gbRes = await fetch(
        `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(cleanIsbn)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (gbRes.ok) {
        const gbJson = await gbRes.json();
        const vol = gbJson?.items?.[0]?.volumeInfo;
        if (vol?.title) {
          const yearMatch = String(vol.publishedDate || '').match(/\b(19|20)\d{2}\b/);
          const thumb = String(vol.imageLinks?.thumbnail || vol.imageLinks?.smallThumbnail || '').replace(
            /^http:/i,
            'https:'
          );
          return res.json({
            found: true,
            source: 'Google Books',
            book: {
              title: vol.title || '',
              subtitle: vol.subtitle || '',
              author: Array.isArray(vol.authors) ? vol.authors.join(', ') : '',
              publisher: vol.publisher || '',
              publicationYear: yearMatch ? Number(yearMatch[0]) : 2024,
              isbn: rawIsbn,
              pages: Number(vol.pageCount) || 240,
              coverUrl: thumb,
              synopsis: vol.description || ''
            }
          });
        }
      }

      return res.status(404).json({
        found: false,
        error: `ISBN "${rawIsbn}" tidak ditemukan di database Open Library / Google Books. Silakan isi detail buku secara manual.`
      });
    } catch (err) {
      return res.status(502).json({
        found: false,
        error: 'Gagal menghubungi layanan pencarian ISBN. Pastikan koneksi internet aktif.'
      });
    }
  });

  router.post('/books', requireRoles('ADMIN'), async (req, res) => {
    const body = req.body || {};
    const kodeBuku = String(body.kode_buku || body.kodeBuku || '')
      .trim()
      .toUpperCase();
    const judul = String(body.judul || body.title || '').trim();
    const penulis = String(body.penulis || body.author || '').trim();

    if (!kodeBuku || !judul || !penulis) {
      return res.status(400).json({
        error: 'Kode_Buku, Judul_Buku, dan Penulis wajib diisi.'
      });
    }

    const existing = await prisma.book.findUnique({ where: { kode_buku: kodeBuku } });
    if (existing) {
      return res.status(409).json({
        error: `Kode buku "${kodeBuku}" sudah terdaftar untuk judul "${existing.judul}".`
      });
    }

    const rawCover = String(body.link_cover ?? body.coverUrl ?? '').trim();
    if (rawCover.startsWith('data:')) {
      const imgCheck = validateImageDataUrl(rawCover, 'Cover Buku');
      if (!imgCheck.valid) return res.status(400).json({ error: imgCheck.error });
    }
    const normalizedCover = rawCover ? normalizeSibiAssetUrl(rawCover) : null;
    const rawPdf = String(body.link_pdf ?? body.pdfUrl ?? '').trim();
    const normalizedPdf = rawPdf ? normalizeSibiAssetUrl(rawPdf) : null;

    const totalStock = Math.max(0, Number(body.total_stok ?? body.totalStock ?? body.stok_fisik ?? 0));
    const stokFisik = Math.max(
      0,
      Math.min(totalStock, Number(body.stok_fisik ?? body.availableStock ?? totalStock))
    );

    const created = await prisma.book.create({
      data: {
        kode_buku: kodeBuku,
        judul,
        subtitle: body.subtitle || null,
        penulis,
        penerbit: String(body.penerbit || body.publisher || '-').trim(),
        tahun_terbit: Number(body.tahun_terbit || body.publicationYear) || 2024,
        jenjang: String(body.jenjang || 'Umum').trim(),
        kelas: String(body.kelas || 'Semua').trim(),
        jurusan: String(body.jurusan || 'Semua Jurusan').trim(),
        jenis_buku: String(body.jenis_buku || body.jenisBuku || 'Umum').trim(),
        category: String(body.category || 'Literasi & Umum').trim(),
        stok_fisik: stokFisik,
        total_stok: totalStock,
        link_cover: normalizedCover,
        link_pdf: normalizedPdf,
        shelf: body.shelf || (totalStock === 0 && normalizedPdf ? 'E-Book Digital' : 'Rak Baru'),
        isbn: body.isbn || null,
        ddc: body.ddc || '000',
        call_number: body.callNumber || null,
        pages: Number(body.pages) || 240,
        xp_reward: Number(body.xpReward) || 120,
        synopsis: body.synopsis || null,
        chapters: Array.isArray(body.digitalContent) ? body.digitalContent : null
      },
      include: BOOK_INCLUDE
    });

    return res.status(201).json({ book: serializeBook(created) });
  });

  router.put('/books/:id', requireRoles('ADMIN'), async (req, res) => {
    const bookId = String(req.params.id || '').trim();
    const existing = await prisma.book.findUnique({ where: { id: bookId } });
    if (!existing) {
      return res.status(404).json({ error: 'Buku tidak ditemukan di database.' });
    }

    const body = req.body || {};
    const nextKode = String(body.kode_buku ?? body.kodeBuku ?? existing.kode_buku)
      .trim()
      .toUpperCase();
    const nextJudul = String(body.judul ?? body.title ?? existing.judul).trim();
    const nextPenulis = String(body.penulis ?? body.author ?? existing.penulis).trim();

    if (!nextKode || !nextJudul || !nextPenulis) {
      return res.status(400).json({ error: 'Kode buku, judul, dan penulis wajib diisi.' });
    }

    if (nextKode !== existing.kode_buku) {
      const conflict = await prisma.book.findUnique({ where: { kode_buku: nextKode } });
      if (conflict && conflict.id !== existing.id) {
        return res.status(409).json({
          error: `Kode buku "${nextKode}" sudah digunakan oleh "${conflict.judul}".`
        });
      }
    }

    let nextCover = existing.link_cover;
    if (body.link_cover !== undefined || body.coverUrl !== undefined) {
      const rawCover = String(body.link_cover ?? body.coverUrl ?? '').trim();
      if (rawCover.startsWith('data:')) {
        const imgCheck = validateImageDataUrl(rawCover, 'Cover Buku');
        if (!imgCheck.valid) return res.status(400).json({ error: imgCheck.error });
      }
      nextCover = rawCover ? normalizeSibiAssetUrl(rawCover) : null;
    }

    let nextPdf = existing.link_pdf;
    if (body.link_pdf !== undefined || body.pdfUrl !== undefined) {
      const rawPdf = String(body.link_pdf ?? body.pdfUrl ?? '').trim();
      nextPdf = rawPdf ? normalizeSibiAssetUrl(rawPdf) : null;
    }

    const nextTotal =
      body.total_stok !== undefined || body.totalStock !== undefined
        ? Math.max(0, Number(body.total_stok ?? body.totalStock ?? 0))
        : existing.total_stok;
    const nextAvailable =
      body.stok_fisik !== undefined || body.availableStock !== undefined
        ? Math.max(0, Math.min(nextTotal, Number(body.stok_fisik ?? body.availableStock ?? 0)))
        : Math.min(nextTotal, existing.stok_fisik);

    const updated = await prisma.book.update({
      where: { id: existing.id },
      data: {
        kode_buku: nextKode,
        judul: nextJudul,
        subtitle: body.subtitle !== undefined ? body.subtitle || null : existing.subtitle,
        penulis: nextPenulis,
        penerbit:
          body.penerbit !== undefined || body.publisher !== undefined
            ? String(body.penerbit ?? body.publisher ?? '-').trim() || '-'
            : existing.penerbit,
        tahun_terbit:
          body.tahun_terbit !== undefined || body.publicationYear !== undefined
            ? Number(body.tahun_terbit ?? body.publicationYear) || existing.tahun_terbit
            : existing.tahun_terbit,
        jenjang:
          body.jenjang !== undefined ? String(body.jenjang || 'Umum').trim() : existing.jenjang,
        kelas: body.kelas !== undefined ? String(body.kelas || 'Semua').trim() : existing.kelas,
        jurusan:
          body.jurusan !== undefined
            ? String(body.jurusan || 'Semua Jurusan').trim()
            : existing.jurusan,
        jenis_buku:
          body.jenis_buku !== undefined || body.jenisBuku !== undefined
            ? String(body.jenis_buku ?? body.jenisBuku ?? 'Umum').trim()
            : existing.jenis_buku,
        category:
          body.category !== undefined
            ? String(body.category || 'Literasi & Umum').trim()
            : existing.category,
        total_stok: nextTotal,
        stok_fisik: nextAvailable,
        link_cover: nextCover,
        link_pdf: nextPdf,
        shelf: body.shelf !== undefined ? String(body.shelf || 'Rak Utama').trim() : existing.shelf,
        isbn: body.isbn !== undefined ? String(body.isbn || '').trim() || null : existing.isbn,
        ddc: body.ddc !== undefined ? String(body.ddc || '000').trim() : existing.ddc,
        pages: body.pages !== undefined ? Number(body.pages) || existing.pages : existing.pages,
        synopsis: body.synopsis !== undefined ? String(body.synopsis || '').trim() || null : existing.synopsis
      },
      include: BOOK_INCLUDE
    });

    await recordAuditLog(
      prisma,
      req.user,
      'UPDATE_BOOK',
      `Data buku "${updated.judul}" (${updated.kode_buku}) diperbarui.`,
      { bookId: updated.id, kode_buku: updated.kode_buku, hasPdf: Boolean(updated.link_pdf) }
    );

    return res.json({ book: serializeBook(updated) });
  });

  router.delete('/books/:id', requireRoles('ADMIN'), async (req, res) => {
    const bookId = String(req.params.id || '').trim();
    const existing = await prisma.book.findUnique({ where: { id: bookId } });
    if (!existing) {
      return res.status(404).json({ error: 'Buku tidak ditemukan di database.' });
    }

    const activeLoansCount = await prisma.loan.count({
      where: {
        bookId: existing.id,
        status: { in: ['ACTIVE', 'OVERDUE', 'PENDING'] }
      }
    });
    if (activeLoansCount > 0) {
      return res.status(409).json({
        error: `Buku "${existing.judul}" tidak dapat dihapus karena masih memiliki ${activeLoansCount} pinjaman aktif/pending. Selesaikan pengembaliannya terlebih dahulu.`
      });
    }

    await prisma.book.delete({ where: { id: existing.id } });

    await recordAuditLog(
      prisma,
      req.user,
      'DELETE_BOOK',
      `Buku "${existing.judul}" (${existing.kode_buku}) dihapus dari katalog.`,
      { bookId: existing.id, kode_buku: existing.kode_buku }
    );

    return res.json({ ok: true, deletedId: existing.id });
  });

  router.post('/books/bulk', requireRoles('ADMIN'), async (req, res) => {
    const incoming = Array.isArray(req.body?.books) ? req.body.books : [];
    const skipExisting = Boolean(req.body?.skipExisting);

    if (incoming.length === 0) {
      return res.status(400).json({ error: 'Tidak ada data buku yang dikirim.' });
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const row of incoming) {
      const kodeBuku = String(row.kode_buku || row.kodeBuku || '')
        .trim()
        .toUpperCase();
      const judul = String(row.judul || row.title || '').trim();
      const penulis = String(row.penulis || row.author || 'Anonim').trim();

      if (!kodeBuku || !judul) {
        skippedCount += 1;
        continue;
      }

      const rawStok = row.stok_fisik ?? row.availableStock ?? row.totalStock;
      const stok = rawStok === undefined || rawStok === '' ? 0 : Math.max(0, Number(rawStok) || 0);
      const normalizedCover = normalizeSibiAssetUrl(row.link_cover || row.coverUrl || '') || null;
      const normalizedPdf = normalizeSibiAssetUrl(row.link_pdf || row.pdfUrl || '') || null;

      const existing = await prisma.book.findUnique({ where: { kode_buku: kodeBuku } });

      if (existing) {
        if (skipExisting) {
          skippedCount += 1;
          continue;
        }
        // Append stock tanpa menghapus atau merusak buku lama
        await prisma.book.update({
          where: { kode_buku: kodeBuku },
          data: {
            judul,
            penulis,
            penerbit: String(row.penerbit || row.publisher || existing.penerbit),
            tahun_terbit: Number(row.tahun_terbit || row.publicationYear) || existing.tahun_terbit,
            jenjang: String(row.jenjang || existing.jenjang),
            kelas: String(row.kelas || existing.kelas),
            jurusan: String(row.jurusan || existing.jurusan),
            jenis_buku: String(row.jenis_buku || row.jenisBuku || existing.jenis_buku),
            category: String(row.category || existing.category),
            stok_fisik: existing.stok_fisik + stok,
            total_stok: existing.total_stok + stok,
            link_cover: normalizedCover || existing.link_cover,
            link_pdf: normalizedPdf || existing.link_pdf,
            shelf: row.shelf || existing.shelf,
            isbn: row.isbn || existing.isbn
          }
        });
        updatedCount += 1;
      } else {
        await prisma.book.create({
          data: {
            kode_buku: kodeBuku,
            judul,
            subtitle: row.subtitle || null,
            penulis,
            penerbit: String(row.penerbit || row.publisher || '-'),
            tahun_terbit: Number(row.tahun_terbit || row.publicationYear) || 2024,
            jenjang: String(row.jenjang || 'Umum'),
            kelas: String(row.kelas || 'Semua'),
            jurusan: String(row.jurusan || 'Semua Jurusan'),
            jenis_buku: String(row.jenis_buku || row.jenisBuku || 'Umum'),
            category: String(row.category || 'Literasi & Umum'),
            stok_fisik: stok,
            total_stok: stok,
            link_cover: normalizedCover,
            link_pdf: normalizedPdf,
            shelf: row.shelf || (stok === 0 && normalizedPdf ? 'E-Book Digital' : 'Rak Baru'),
            isbn: row.isbn || null,
            ddc: row.ddc || '000',
            call_number: row.callNumber || null,
            pages: Number(row.pages) || 240,
            xp_reward: Number(row.xpReward) || 120,
            synopsis: row.synopsis || `${judul} — ${penulis}`
          }
        });
        insertedCount += 1;
      }
    }

    await recordAuditLog(
      prisma,
      req.user,
      'BULK_IMPORT_BOOKS',
      `Import massal buku/e-book selesai: ${insertedCount} baru, ${updatedCount} diperbarui, ${skippedCount} dilewati.`,
      { insertedCount, updatedCount, skippedCount }
    );

    const allBooks = await prisma.book.findMany({
      include: BOOK_INCLUDE,
      orderBy: [{ createdAt: 'asc' }]
    });

    return res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      books: allBooks.map((b, idx) => serializeBook(b, idx))
    });
  });

  router.patch('/books/:id/stock', requireRoles('ADMIN'), async (req, res) => {
    const delta = Number(req.body?.delta || 0);
    const stockType = String(req.body?.stockType || 'available');
    const existing = await prisma.book.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Buku tidak ditemukan.' });
    }

    let nextTotal = existing.total_stok;
    let nextAvailable = existing.stok_fisik;

    if (stockType === 'total') {
      nextTotal = Math.max(0, existing.total_stok + delta);
      if (nextAvailable > nextTotal) nextAvailable = nextTotal;
    } else {
      nextAvailable = Math.max(0, Math.min(nextTotal, existing.stok_fisik + delta));
    }

    const updated = await prisma.book.update({
      where: { id: existing.id },
      data: {
        total_stok: nextTotal,
        stok_fisik: nextAvailable
      },
      include: BOOK_INCLUDE
    });

    res.json({ book: serializeBook(updated) });
  });

  // ===========================================================================
  // USERS / MEMBERS MANAGEMENT & NISN LOOKUP
  // ===========================================================================
  router.get('/users', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    const nisnQuery = normalizeNisn(req.query.nisn || '');
    const search = String(req.query.search || '').trim();

    const where = {};
    if (nisnQuery) {
      where.OR = [
        { nisn: { equals: nisnQuery } },
        { guild_id: { equals: String(req.query.nisn).trim(), mode: 'insensitive' } }
      ];
    } else if (search) {
      where.OR = [
        { nisn: { contains: search } },
        { nama: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
        { guild_id: { contains: search, mode: 'insensitive' } }
      ];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: [{ role: 'asc' }, { nama: 'asc' }]
    });

    res.json({ users: users.map(serializeUser) });
  });

  router.post('/users', requireRoles('ADMIN'), async (req, res) => {
    const body = req.body || {};
    const nama = String(body.nama || body.name || '').trim();
    const rawNisn = normalizeNisn(body.nisn || '');
    const rawRole = String(body.role || 'SISWA').toUpperCase();
    const roleEnum = rawRole === 'ADMIN' ? Role.ADMIN : rawRole === 'GURU' ? Role.GURU : Role.SISWA;
    const rawUsername = String(
      body.username || (rawNisn ? `siswa.${rawNisn}` : nama.toLowerCase().replace(/[^a-z0-9]+/g, '.'))
    )
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '');
    const plainPassword = String(body.password || 'password123');
    const jenjang = String(body.jenjang || 'SMK').trim();
    const kelas = String(body.kelas || '10').trim();
    const jurusan = String(body.jurusan || 'Semua Jurusan').trim();

    if (!nama || !rawUsername) {
      return res.status(400).json({ error: 'Nama dan username wajib diisi.' });
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: rawUsername, mode: 'insensitive' } },
          ...(rawNisn ? [{ nisn: rawNisn }] : [])
        ]
      }
    });
    if (existingUser) {
      return res.status(409).json({
        error: `Username "${rawUsername}" atau NISN "${rawNisn}" sudah terdaftar.`
      });
    }

    const passwordHash = await hashPassword(plainPassword);
    const jurusanSuffix =
      jenjang === 'SMK' && jurusan && jurusan !== 'Semua Jurusan' ? ` ${jurusan}` : '';
    const kelasLabel = body.className || `${jenjang} Kelas ${kelas}${jurusanSuffix}`;
    const cardCode =
      body.cardCode ||
      (rawNisn ? `ARC-${rawNisn.slice(-6)}` : `ARC-${Math.floor(100000 + Math.random() * 899999)}`);

    const genderCheck = normalizeStudentGender(body.jenis_kelamin || body.gender || '');
    const emailCheck = validateEmailOptional(body.email || '');
    if (!emailCheck.valid) {
      return res.status(400).json({ error: emailCheck.error });
    }

    const created = await prisma.user.create({
      data: {
        username: rawUsername,
        password: passwordHash,
        role: roleEnum,
        nama,
        nisn: rawNisn || null,
        jenis_kelamin: genderCheck.value || null,
        email: emailCheck.email || null,
        jenjang,
        kelas,
        jurusan,
        kelas_label: kelasLabel,
        guild_id: cardCode,
        phone: normalizeWhatsAppPhone(body.phone || '') || null
      }
    });

    res.status(201).json({ user: serializeUser(created) });
  });

  router.patch('/users/:id', requireAuth, async (req, res) => {
    const targetId = String(req.params.id || '').trim();
    const isAdmin = req.user.role === Role.ADMIN;
    if (!isAdmin && req.user.id !== targetId) {
      return res.status(403).json({
        error: 'Anda hanya dapat memperbarui profil milik sendiri.'
      });
    }

    const existing = await prisma.user.findUnique({ where: { id: targetId } });
    if (!existing) {
      return res.status(404).json({ error: 'Anggota tidak ditemukan.' });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.phone !== undefined) {
      const normalized = normalizeWhatsAppPhone(body.phone);
      updateData.phone = normalized || null;
    }

    if (isAdmin) {
      if (body.nama !== undefined || body.name !== undefined) {
        const nextName = String(body.nama ?? body.name ?? '').trim();
        if (nextName) updateData.nama = nextName;
      }
      if (body.nisn !== undefined) {
        const nextNisn = normalizeNisn(body.nisn);
        updateData.nisn = nextNisn || null;
      }
      if (body.jenis_kelamin !== undefined) {
        const g = normalizeStudentGender(body.jenis_kelamin);
        if (!g.valid) {
          return res.status(400).json({ error: 'Jenis kelamin harus L atau P.' });
        }
        updateData.jenis_kelamin = g.value || null;
      }
      if (body.email !== undefined) {
        const em = validateEmailOptional(body.email);
        if (!em.valid) return res.status(400).json({ error: em.error });
        updateData.email = em.email || null;
      }
      if (body.jenjang !== undefined) updateData.jenjang = String(body.jenjang).trim();
      if (body.kelas !== undefined) updateData.kelas = String(body.kelas).trim();
      if (body.jurusan !== undefined) updateData.jurusan = String(body.jurusan).trim();
      if (body.jenjang !== undefined || body.kelas !== undefined || body.jurusan !== undefined) {
        const j = updateData.jenjang ?? existing.jenjang ?? 'SMK';
        const k = updateData.kelas ?? existing.kelas ?? '10';
        const jur = updateData.jurusan ?? existing.jurusan ?? 'Semua Jurusan';
        const suffix = j === 'SMK' && jur && jur !== 'Semua Jurusan' ? ` ${jur}` : '';
        updateData.kelas_label = `${j} Kelas ${k}${suffix}`;
      }
    }

    const updated = await prisma.user.update({
      where: { id: existing.id },
      data: updateData
    });

    return res.json({ user: serializeUser(updated) });
  });

  // Reset Password Siswa / Anggota oleh Admin (Satuan maupun Massal)
  router.post('/users/reset-password', requireRoles('ADMIN'), async (req, res) => {
    const body = req.body || {};
    const rawIds = Array.isArray(body.userIds)
      ? body.userIds
      : body.userId
        ? [body.userId]
        : [];
    const userIds = [...new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))];
    const mode = String(body.mode || 'default').toLowerCase(); // 'default' | 'custom' | 'random'
    const customPassword = String(body.customPassword || '').trim();
    const uniqueRandomPerUser = body.uniqueRandomPerUser !== false;

    if (userIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu anggota untuk direset password-nya.' });
    }

    if (!['default', 'custom', 'random'].includes(mode)) {
      return res.status(400).json({ error: 'Mode reset password tidak valid.' });
    }

    if (mode === 'custom' && customPassword.length < 6) {
      return res.status(400).json({
        error: 'Password baru manual wajib memiliki minimal 6 karakter.'
      });
    }

    const targets = await prisma.user.findMany({
      where: { id: { in: userIds } }
    });

    if (targets.length === 0) {
      return res.status(404).json({ error: 'Data anggota tidak ditemukan di database.' });
    }

    const adminTargets = targets.filter((u) => u.role === Role.ADMIN);
    if (adminTargets.length > 0) {
      return res.status(403).json({
        error: 'Akun ber-role ADMIN tidak dapat direset melalui utilitas Reset Password Siswa.'
      });
    }

    // Siapkan password & hash di luar transaksi agar koneksi DB tidak terkunci selama hashing bcrypt
    const sharedRandom = mode === 'random' && !uniqueRandomPerUser ? generateReadablePassword(8) : '';
    const prepared = [];

    for (const target of targets) {
      let plainNewPassword = '';
      if (mode === 'default') {
        plainNewPassword = resolveDefaultMemberPassword(target);
      } else if (mode === 'custom') {
        plainNewPassword = customPassword;
      } else {
        plainNewPassword = uniqueRandomPerUser ? generateReadablePassword(8) : sharedRandom;
      }

      const passwordHash = await hashPassword(plainNewPassword);
      prepared.push({
        target,
        plainNewPassword,
        passwordHash
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const item of prepared) {
        await tx.user.update({
          where: { id: item.target.id },
          data: { password: item.passwordHash }
        });
      }

      await recordAuditLog(
        tx,
        req.user,
        'RESET_MEMBER_PASSWORD',
        `Admin mereset password ${prepared.length} akun anggota (mode: ${mode}).`,
        {
          mode,
          count: prepared.length,
          usernames: prepared.map((p) => p.target.username).slice(0, 50)
        }
      );
    });

    const results = prepared.map(({ target, plainNewPassword }) => {
      const serialized = serializeUser(target);
      return {
        id: serialized.id,
        nama: serialized.nama,
        name: serialized.name,
        username: serialized.username,
        nisn: serialized.nisn || '-',
        className: serialized.className,
        role: serialized.role,
        newPassword: plainNewPassword
      };
    });

    return res.json({
      ok: true,
      mode,
      count: results.length,
      results
    });
  });

  router.post('/users/bulk', requireRoles('ADMIN'), async (req, res) => {
    const incoming = Array.isArray(req.body?.users) ? req.body.users : [];
    const allowUpdateExisting = Boolean(req.body?.allowUpdateExisting);

    if (incoming.length === 0) {
      return res.status(400).json({ error: 'Data anggota Excel kosong.' });
    }

    let insertedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const failedRows = [];

    const seenNisnInReq = new Set();
    const seenUsernameInReq = new Set();

    for (let idx = 0; idx < incoming.length; idx += 1) {
      const row = incoming[idx] || {};
      const rowNumber = Number(row.rowNumber || idx + 2);
      const reasons = [];

      const nama = String(row.nama || row.name || row.Nama_Lengkap || '').trim();
      const rawNisnInput = String(row.nisn ?? row.NISN ?? '').trim();
      const rawNisn = normalizeNisn(rawNisnInput);
      const rawKelasInput = String(row.className || row.classLabel || row.Kelas || row.kelas || '').trim();

      if (!rawNisnInput) {
        reasons.push('NISN kosong');
      } else if (/e[+-]?\d+/i.test(rawNisnInput)) {
        reasons.push('Format NISN ilmiah Excel (bukan Text)');
      } else if (!/^\d{5,15}$/.test(rawNisn)) {
        reasons.push('NISN harus 5-15 digit angka');
      } else if (seenNisnInReq.has(rawNisn)) {
        reasons.push(`Duplikasi NISN (${rawNisn}) di dalam file`);
      }

      if (!nama) {
        reasons.push('Nama_Lengkap kosong');
      }
      if (!rawKelasInput) {
        reasons.push('Kelas kosong');
      }

      const genderCheck = normalizeStudentGender(row.jenis_kelamin ?? row.Jenis_Kelamin ?? '');
      if (!genderCheck.valid) {
        reasons.push('Jenis_Kelamin harus L atau P');
      }

      const phoneCheck = validateWhatsAppOptional(row.phone ?? row.No_WhatsApp ?? '');
      if (!phoneCheck.valid) {
        reasons.push(phoneCheck.error);
      }

      const emailCheck = validateEmailOptional(row.email ?? row.Email ?? '');
      if (!emailCheck.valid) {
        reasons.push(emailCheck.error);
      }

      const rawUsername = String(row.username || row.Username || rawNisn)
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace(/[^a-z0-9._-]/g, '');

      if (!rawUsername || rawUsername.length < 3) {
        reasons.push('Username/NISN minimal 3 karakter');
      } else if (seenUsernameInReq.has(rawUsername)) {
        reasons.push(`Duplikasi Username (${rawUsername}) di dalam file`);
      }

      const rawPassword = String(row.password ?? row.Password_Awal ?? row.Password ?? '').trim();
      if (rawPassword && rawPassword.length < 4) {
        reasons.push('Password_Awal minimal 4 karakter');
      }

      if (reasons.length > 0) {
        skippedCount += 1;
        failedRows.push({
          rowNumber,
          nisn: rawNisn || rawNisnInput || '-',
          nama: nama || '-',
          reasons
        });
        continue;
      }

      seenNisnInReq.add(rawNisn);
      seenUsernameInReq.add(rawUsername);

      const parsedClass = parseStudentClassDescriptor(
        row.className || row.Kelas || row.kelas || '',
        row.jenjang || '',
        row.jurusan || ''
      );
      const jenjang = String(row.jenjang || parsedClass.jenjang || 'SMK').trim();
      const kelas = String(row.kelas || parsedClass.kelas || '10').trim();
      const jurusan = String(row.jurusan || parsedClass.jurusan || 'Semua Jurusan').trim();
      const kelasLabel = String(row.className || row.classLabel || parsedClass.kelasLabel).trim();

      const existing = await prisma.user.findFirst({
        where: {
          OR: [
            { username: { equals: rawUsername, mode: 'insensitive' } },
            ...(rawNisn ? [{ nisn: rawNisn }] : [])
          ]
        }
      });

      if (existing) {
        if (!allowUpdateExisting) {
          skippedCount += 1;
          failedRows.push({
            rowNumber,
            nisn: rawNisn,
            nama,
            reasons: ['NISN atau Username sudah terdaftar di database (duplikat)']
          });
          continue;
        }
        if (existing.role === Role.ADMIN) {
          skippedCount += 1;
          failedRows.push({
            rowNumber,
            nisn: rawNisn,
            nama,
            reasons: ['Tidak dapat menimpa akun ber-role ADMIN']
          });
          continue;
        }

        const updatePayload = {
          nama,
          nisn: rawNisn || existing.nisn,
          jenis_kelamin: genderCheck.value || existing.jenis_kelamin,
          email: emailCheck.email || existing.email,
          jenjang,
          kelas,
          jurusan,
          kelas_label: kelasLabel,
          phone: phoneCheck.normalized || existing.phone
        };
        if (rawPassword) {
          updatePayload.password = await hashPassword(rawPassword);
        }

        await prisma.user.update({
          where: { id: existing.id },
          data: updatePayload
        });
        updatedCount += 1;
      } else {
        // Jika Password_Awal dikosongkan, otomatis menggunakan NISN siswa!
        const effectivePlainPassword = rawPassword || rawNisn;
        const passwordHash = await hashPassword(effectivePlainPassword);

        await prisma.user.create({
          data: {
            username: rawUsername,
            password: passwordHash,
            role: Role.SISWA,
            nama,
            nisn: rawNisn || null,
            jenis_kelamin: genderCheck.value || null,
            email: emailCheck.email || null,
            jenjang,
            kelas,
            jurusan,
            kelas_label: kelasLabel,
            guild_id: row.cardCode || (rawNisn ? `ARC-${rawNisn.slice(-6)}` : null),
            phone: phoneCheck.normalized || null
          }
        });
        insertedCount += 1;
      }
    }

    await recordAuditLog(
      prisma,
      req.user,
      'BULK_IMPORT_STUDENTS',
      `Import Excel siswa selesai: ${insertedCount} baru, ${updatedCount} diperbarui, ${failedRows.length} gagal.`,
      { insertedCount, updatedCount, failedCount: failedRows.length }
    );

    const users = await prisma.user.findMany({
      orderBy: [{ role: 'asc' }, { nama: 'asc' }]
    });

    res.json({
      insertedCount,
      updatedCount,
      skippedCount,
      failedCount: failedRows.length,
      failedRows,
      users: users.map(serializeUser)
    });
  });

  // ===========================================================================
  // LOANS: STUDENT LOANS, CLASS PACKAGES (GURU), & BARCODE/NISN QUICK SCANNER
  // ===========================================================================
  router.get('/loans', requireAuth, async (req, res) => {
    const isStaff = req.user.role === Role.ADMIN || req.user.role === Role.GURU;
    const loans = await prisma.loan.findMany({
      where: isStaff ? {} : { userId: req.user.id },
      include: {
        user: true,
        book: true
      },
      orderBy: [{ createdAt: 'desc' }]
    });

    res.json({ loans: loans.map(serializeLoan) });
  });

  router.post('/loans', requireAuth, async (req, res) => {
    const body = req.body || {};
    const bookId = String(body.bookId || '').trim();
    const quantity = Math.max(1, Number(body.quantity ?? body.jumlah_eksemplar ?? 1));
    const durasiHari = Math.max(1, Number(body.durasi_hari ?? body.maxDays ?? 7));
    const notes = String(body.notes || body.catatan || '').trim();
    const isTeacherOrAdmin = req.user.role === Role.GURU || req.user.role === Role.ADMIN;
    const loanType = String(
      body.loan_type || (isTeacherOrAdmin && quantity > 1 ? 'CLASS_PACKAGE' : isTeacherOrAdmin ? 'TEACHER_SELF' : 'STUDENT_PHYSICAL')
    );
    const shouldAutoApprove = Boolean(body.autoApprove && isTeacherOrAdmin);

    if (!bookId) {
      return res.status(400).json({ error: 'ID buku wajib disertakan.' });
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const book = await tx.book.findUnique({ where: { id: bookId } });
        if (!book) {
          throw Object.assign(new Error('Buku tidak ditemukan di database.'), { status: 404 });
        }
        if (book.stok_fisik < quantity) {
          const errorMessage =
            req.user?.role === 'ADMIN'
              ? `Stok fisik tidak mencukupi. Tersisa ${book.stok_fisik} eksemplar.`
              : 'Permintaan peminjaman fisik belum dapat dipenuhi saat ini. Silakan hubungi pustakawan atau gunakan fitur Baca Digital.';
          throw Object.assign(new Error(errorMessage), { status: 409 });
        }

        if (!isTeacherOrAdmin) {
          const duplicate = await tx.loan.findFirst({
            where: {
              userId: req.user.id,
              bookId,
              status: { in: ['PENDING', 'ACTIVE', 'OVERDUE'] }
            }
          });
          if (duplicate) {
            throw Object.assign(
              new Error('Anda masih memiliki pengajuan/pinjaman aktif untuk buku ini.'),
              { status: 409 }
            );
          }
        }

        let updatedBook = book;
        if (shouldAutoApprove) {
          updatedBook = await tx.book.update({
            where: { id: bookId },
            data: { stok_fisik: { decrement: quantity } },
            include: BOOK_INCLUDE
          });
        }

        const now = new Date();
        const createdLoan = await tx.loan.create({
          data: {
            userId: req.user.id,
            bookId,
            loan_type: loanType,
            status: shouldAutoApprove ? 'ACTIVE' : 'PENDING',
            jumlah_eksemplar: quantity,
            kelas_sasaran: body.kelas_sasaran || body.targetClass || null,
            jam_pelajaran: body.jam_pelajaran || body.lessonHours || null,
            durasi_hari: durasiHari,
            tanggal_pinjam: now,
            tanggal_disetujui: shouldAutoApprove ? now : null,
            jatuh_tempo: shouldAutoApprove ? addDays(now, durasiHari) : null,
            catatan: notes || null,
            metode_transaksi: 'CATALOG'
          },
          include: { user: true, book: true }
        });

        return { loan: createdLoan, book: updatedBook };
      });

      const fullBook = await prisma.book.findUnique({
        where: { id: result.book.id },
        include: BOOK_INCLUDE
      });

      return res.status(201).json({
        loan: serializeLoan(result.loan),
        book: fullBook ? serializeBook(fullBook) : null
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.post('/loans/quick', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    const body = req.body || {};
    const memberCode = extractMemberCodeFromScan(body.memberCode || body.nisn || '');
    const bookCode = String(body.bookCode || body.kode_buku || '').trim();
    const memberId = String(body.memberId || '').trim();
    const bookId = String(body.bookId || '').trim();
    const quantity = Math.max(1, Number(body.quantity ?? body.jumlah_eksemplar ?? 1));
    const requestedDays = body.durasi_hari ? Number(body.durasi_hari) : null;
    const notes = String(body.notes || '').trim();

    if ((!memberId && !memberCode) || (!bookId && !bookCode)) {
      return res.status(400).json({
        error: 'NISN/Kartu Anggota dan Kode Buku/ISBN wajib dipindai atau dipilih.'
      });
    }

    const normalizedMemberNisn = normalizeNisn(memberCode);
    const targetUser = memberId
      ? await prisma.user.findUnique({ where: { id: memberId } })
      : await prisma.user.findFirst({
          where: {
            OR: [
              { nisn: { equals: normalizedMemberNisn || memberCode } },
              { guild_id: { equals: memberCode, mode: 'insensitive' } },
              { username: { equals: memberCode, mode: 'insensitive' } }
            ]
          }
        });

    if (!targetUser) {
      return res.status(404).json({
        error: `Anggota dengan NISN/Kode "${memberCode}" tidak ditemukan di database.`
      });
    }

    const targetBook = bookId
      ? await prisma.book.findUnique({ where: { id: bookId } })
      : await prisma.book.findFirst({
          where: {
            OR: [
              { kode_buku: { equals: bookCode, mode: 'insensitive' } },
              { isbn: { equals: bookCode, mode: 'insensitive' } }
            ]
          }
        });

    if (!targetBook) {
      return res.status(404).json({
        error: `Buku dengan kode/ISBN "${bookCode}" tidak ditemukan.`
      });
    }

    try {
      const durasi =
        requestedDays || (targetUser.role === Role.GURU ? 14 : 7);

      const txResult = await prisma.$transaction(async (tx) => {
        const freshBook = await tx.book.findUnique({ where: { id: targetBook.id } });
        if (!freshBook || freshBook.stok_fisik < quantity) {
          throw Object.assign(
            new Error(
              `Stok fisik "${targetBook.judul}" tidak cukup (tersedia ${freshBook?.stok_fisik ?? 0} eks).`
            ),
            { status: 409 }
          );
        }

        await tx.book.update({
          where: { id: freshBook.id },
          data: { stok_fisik: { decrement: quantity } }
        });

        const now = new Date();
        const createdLoan = await tx.loan.create({
          data: {
            userId: targetUser.id,
            bookId: freshBook.id,
            loan_type: targetUser.role === Role.GURU ? 'TEACHER_SELF' : 'STUDENT_PHYSICAL',
            status: 'ACTIVE',
            jumlah_eksemplar: quantity,
            durasi_hari: durasi,
            tanggal_pinjam: now,
            tanggal_disetujui: now,
            jatuh_tempo: addDays(now, durasi),
            catatan: notes || 'Transaksi kilat meja sirkulasi (Scan NISN & Barcode Buku)',
            metode_transaksi: 'QUICK_SCAN'
          },
          include: { user: true, book: true }
        });

        const updatedBook = await tx.book.findUnique({
          where: { id: freshBook.id },
          include: BOOK_INCLUDE
        });

        return { createdLoan, updatedBook };
      });

      return res.status(201).json({
        loan: serializeLoan(txResult.createdLoan),
        book: serializeBook(txResult.updatedBook),
        member: serializeUser(targetUser)
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.patch('/loans/:id/approve', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    try {
      const txResult = await prisma.$transaction(async (tx) => {
        const loan = await tx.loan.findUnique({
          where: { id: req.params.id },
          include: { book: true, user: true }
        });
        if (!loan) throw Object.assign(new Error('Pinjaman tidak ditemukan.'), { status: 404 });
        if (loan.status !== 'PENDING') {
          throw Object.assign(new Error('Hanya pengajuan berstatus PENDING yang dapat disetujui.'), {
            status: 409
          });
        }
        if (loan.book.stok_fisik < loan.jumlah_eksemplar) {
          throw Object.assign(
            new Error(`Stok buku "${loan.book.judul}" tersisa ${loan.book.stok_fisik}.`),
            { status: 409 }
          );
        }

        await tx.book.update({
          where: { id: loan.bookId },
          data: { stok_fisik: { decrement: loan.jumlah_eksemplar } }
        });

        const now = new Date();
        const updatedLoan = await tx.loan.update({
          where: { id: loan.id },
          data: {
            status: 'ACTIVE',
            tanggal_disetujui: now,
            jatuh_tempo: addDays(now, Number(loan.durasi_hari) || 7)
          },
          include: { user: true, book: true }
        });

        const updatedBook = await tx.book.findUnique({
          where: { id: loan.bookId },
          include: BOOK_INCLUDE
        });

        return { updatedLoan, updatedBook };
      });

      return res.json({
        loan: serializeLoan(txResult.updatedLoan),
        book: serializeBook(txResult.updatedBook)
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  router.patch('/loans/:id/reject', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    const reason = String(req.body?.reason || req.body?.alasan_tolak || 'Ditolak oleh pustakawan.').trim();
    const existing = await prisma.loan.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Pinjaman tidak ditemukan.' });

    const updatedLoan = await prisma.loan.update({
      where: { id: existing.id },
      data: {
        status: 'REJECTED',
        alasan_tolak: reason
      },
      include: { user: true, book: true }
    });

    return res.json({ loan: serializeLoan(updatedLoan) });
  });

  router.patch('/loans/:id/return', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    try {
      const txResult = await prisma.$transaction(async (tx) => {
        const loan = await tx.loan.findUnique({
          where: { id: req.params.id },
          include: { book: true, user: true }
        });
        if (!loan) throw Object.assign(new Error('Pinjaman tidak ditemukan.'), { status: 404 });
        if (loan.status === 'RETURNED') {
          throw Object.assign(new Error('Pinjaman sudah dikembalikan sebelumnya.'), { status: 409 });
        }

        await tx.book.update({
          where: { id: loan.bookId },
          data: { stok_fisik: { increment: loan.jumlah_eksemplar } }
        });

        const now = new Date();
        const fineCalc = calculateLoanFine(
          {
            status: 'ACTIVE',
            dueDate: loan.jatuh_tempo
          },
          now,
          FINE_PER_DAY_RP
        );
        const fineNominal = fineCalc.amount;
        const finePaid = fineNominal === 0 ? true : Boolean(req.body?.finePaid ?? false);

        const updatedLoan = await tx.loan.update({
          where: { id: loan.id },
          data: {
            status: 'RETURNED',
            tanggal_kembali: now,
            denda_nominal: fineNominal,
            denda_lunas: finePaid
          },
          include: { user: true, book: true }
        });

        await tx.user.update({
          where: { id: loan.userId },
          data: { xp: { increment: Number(loan.book?.xp_reward || 50) } }
        });

        const updatedBook = await tx.book.findUnique({
          where: { id: loan.bookId },
          include: BOOK_INCLUDE
        });

        return { updatedLoan, updatedBook };
      });

      return res.json({
        loan: serializeLoan(txResult.updatedLoan),
        book: serializeBook(txResult.updatedBook)
      });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  });

  // ADMIN: Tandai denda keterlambatan telah lunas
  router.patch('/loans/:id/pay-fine', requireRoles('ADMIN'), async (req, res) => {
    const existing = await prisma.loan.findUnique({
      where: { id: req.params.id },
      include: { user: true, book: true }
    });
    if (!existing) {
      return res.status(404).json({ error: 'Data peminjaman tidak ditemukan.' });
    }

    const updated = await prisma.loan.update({
      where: { id: existing.id },
      data: { denda_lunas: true },
      include: { user: true, book: true }
    });

    return res.json({ loan: serializeLoan(updated) });
  });

  // ===========================================================================
  // BUKU TAMU / PRESENSI PENGUNJUNG PERPUSTAKAAN (KIOSK & ANALITIK ADMIN)
  // ===========================================================================
  function serializeVisitorLog(entry) {
    return {
      id: entry.id,
      userId: entry.userId || null,
      nama_pengunjung: entry.nama_pengunjung,
      nisn_atau_id: entry.nisn_atau_id || '',
      kategori_pengunjung: entry.kategori_pengunjung || 'SISWA',
      jenjang: entry.jenjang || '',
      kelas: entry.kelas || '',
      kelas_label: entry.kelas_label || '',
      tujuan: entry.tujuan,
      catatan: entry.catatan || '',
      metode_checkin: entry.metode_checkin || 'MANUAL',
      waktu_kunjungan: entry.waktu_kunjungan
        ? new Date(entry.waktu_kunjungan).toISOString()
        : new Date().toISOString()
    };
  }

  // Publik Kiosk: Autocomplete pencarian anggota (hanya field non-sensitif)
  router.get('/visitors/lookup', async (req, res) => {
    const rawQuery = String(req.query.q || '').trim();
    if (!rawQuery || rawQuery.length < 2) {
      return res.json({ members: [] });
    }

    const extractedCode = extractMemberCodeFromScan(rawQuery);
    const normalizedNisnQuery = normalizeNisn(extractedCode);

    const found = await prisma.user.findMany({
      where: {
        OR: [
          { nama: { contains: rawQuery, mode: 'insensitive' } },
          { nisn: { contains: normalizedNisnQuery || extractedCode } },
          { guild_id: { contains: extractedCode, mode: 'insensitive' } },
          { username: { contains: rawQuery, mode: 'insensitive' } }
        ]
      },
      select: {
        id: true,
        username: true,
        role: true,
        nama: true,
        nisn: true,
        jenjang: true,
        kelas: true,
        jurusan: true,
        kelas_label: true,
        guild_id: true
      },
      orderBy: [{ nama: 'asc' }],
      take: 12
    });

    const members = found.map((u) => {
      const s = serializeUser(u);
      return {
        id: s.id,
        username: s.username,
        role: s.role,
        name: s.name,
        nama: s.nama,
        nisn: s.nisn,
        cardCode: s.cardCode,
        jenjang: s.jenjang,
        kelas: s.kelas,
        jurusan: s.jurusan,
        className: s.className,
        classLabel: s.classLabel
      };
    });

    return res.json({ members });
  });

  // Publik Kiosk: Ringkasan kunjungan hari ini
  router.get('/visitors/today-summary', async (_req, res) => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [todayCount, recent] = await Promise.all([
      prisma.visitorLog.count({
        where: { waktu_kunjungan: { gte: startOfToday } }
      }),
      prisma.visitorLog.findMany({
        where: { waktu_kunjungan: { gte: startOfToday } },
        orderBy: { waktu_kunjungan: 'desc' },
        take: 8
      })
    ]);

    return res.json({
      todayCount,
      recentVisitors: recent.map(serializeVisitorLog)
    });
  });

  // Publik Kiosk: Check-in Pengunjung (Scan QR KTA / Manual Anggota / Tamu Umum)
  router.post('/visitors/check-in', async (req, res) => {
    const body = req.body || {};
    const isGuest = Boolean(body.isGuest);
    const tujuan = String(body.tujuan || 'Membaca di Tempat').trim() || 'Membaca di Tempat';
    const catatan = String(body.catatan || '').trim() || null;
    const metode = String(
      body.metode_checkin || (isGuest ? 'GUEST_FORM' : 'MANUAL')
    ).toUpperCase();

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    if (isGuest) {
      const namaTamu = String(body.nama_pengunjung || body.nama || '').trim();
      if (!namaTamu) {
        return res.status(400).json({ error: 'Nama lengkap pengunjung/tamu wajib diisi.' });
      }
      const rawCat = String(body.kategori_pengunjung || 'TAMU_UMUM').toUpperCase();
      const kategori = rawCat === 'GURU' ? 'GURU' : 'TAMU_UMUM';
      const instansi = String(body.kelas_label || body.instansi || '').trim() ||
        (kategori === 'GURU' ? 'Dewan Guru (Non-Akun)' : 'Tamu Umum / Instansi');

      const created = await prisma.visitorLog.create({
        data: {
          userId: null,
          nama_pengunjung: namaTamu,
          nisn_atau_id: String(body.nisn_atau_id || '').trim() || null,
          kategori_pengunjung: kategori,
          jenjang: 'Umum',
          kelas: kategori === 'GURU' ? 'Guru' : 'Tamu',
          kelas_label: instansi,
          tujuan,
          catatan,
          metode_checkin: 'GUEST_FORM',
          waktu_kunjungan: now
        }
      });

      const todayCount = await prisma.visitorLog.count({
        where: { waktu_kunjungan: { gte: startOfToday } }
      });

      return res.status(201).json({
        visit: serializeVisitorLog(created),
        duplicateRecent: false,
        todayCount,
        memberMonthlyVisits: 1
      });
    }

    const memberId = String(body.memberId || '').trim();
    const rawCode = extractMemberCodeFromScan(body.memberCode || body.nisn || '');
    const normalizedMemberNisn = normalizeNisn(rawCode);

    if (!memberId && !rawCode) {
      return res.status(400).json({
        error: 'Pindai QR Code KTA atau masukkan NISN / Nama Anggota terlebih dahulu.'
      });
    }

    const member = memberId
      ? await prisma.user.findUnique({ where: { id: memberId } })
      : await prisma.user.findFirst({
          where: {
            OR: [
              ...(normalizedMemberNisn ? [{ nisn: { equals: normalizedMemberNisn } }] : []),
              { nisn: { equals: rawCode } },
              { guild_id: { equals: rawCode, mode: 'insensitive' } },
              { username: { equals: rawCode, mode: 'insensitive' } },
              { id: { equals: rawCode } }
            ]
          }
        });

    if (!member) {
      return res.status(404).json({
        error: `Anggota dengan kode/NISN "${rawCode}" tidak ditemukan. Pastikan KTA valid atau gunakan form Tamu.`
      });
    }

    // Cegah double-scan tidak sengaja dalam 20 detik terakhir
    const recentDup = await prisma.visitorLog.findFirst({
      where: {
        userId: member.id,
        waktu_kunjungan: { gte: new Date(now.getTime() - 20000) }
      },
      orderBy: { waktu_kunjungan: 'desc' }
    });

    if (recentDup) {
      const [todayCount, memberMonthlyVisits] = await Promise.all([
        prisma.visitorLog.count({ where: { waktu_kunjungan: { gte: startOfToday } } }),
        prisma.visitorLog.count({
          where: { userId: member.id, waktu_kunjungan: { gte: startOfMonth } }
        })
      ]);
      return res.json({
        visit: serializeVisitorLog(recentDup),
        duplicateRecent: true,
        todayCount,
        memberMonthlyVisits
      });
    }

    const sUser = serializeUser(member);
    const created = await prisma.visitorLog.create({
      data: {
        userId: member.id,
        nama_pengunjung: member.nama,
        nisn_atau_id: member.nisn || member.guild_id || member.username,
        kategori_pengunjung: String(member.role || 'SISWA').toUpperCase(),
        jenjang: member.jenjang || (member.role === Role.SISWA ? 'SMK' : 'Umum'),
        kelas: member.kelas || (member.role === Role.GURU ? 'Guru' : member.role === Role.ADMIN ? 'Admin' : null),
        kelas_label: sUser.className,
        tujuan,
        catatan,
        metode_checkin: metode === 'QR_SCAN' ? 'QR_SCAN' : 'MANUAL',
        waktu_kunjungan: now
      }
    });

    const [todayCount, memberMonthlyVisits] = await Promise.all([
      prisma.visitorLog.count({ where: { waktu_kunjungan: { gte: startOfToday } } }),
      prisma.visitorLog.count({
        where: { userId: member.id, waktu_kunjungan: { gte: startOfMonth } }
      })
    ]);

    return res.status(201).json({
      visit: serializeVisitorLog(created),
      duplicateRecent: false,
      todayCount,
      memberMonthlyVisits
    });
  });

  // ADMIN / GURU: Daftar log kunjungan + agregasi grafik harian, bulanan & per kelas
  router.get('/visitors', requireRoles('ADMIN', 'GURU'), async (req, res) => {
    const fromStr = String(req.query.from || '').trim();
    const toStr = String(req.query.to || '').trim();
    const kategori = String(req.query.kategori || '').trim().toUpperCase();
    const tujuan = String(req.query.tujuan || '').trim();
    const search = String(req.query.search || '').trim();

    const where = {};
    if (fromStr || toStr) {
      where.waktu_kunjungan = {};
      if (fromStr) {
        const fromDate = new Date(`${fromStr}T00:00:00`);
        if (!Number.isNaN(fromDate.getTime())) where.waktu_kunjungan.gte = fromDate;
      }
      if (toStr) {
        const toDate = new Date(`${toStr}T23:59:59.999`);
        if (!Number.isNaN(toDate.getTime())) where.waktu_kunjungan.lte = toDate;
      }
    }
    if (kategori && kategori !== 'ALL' && kategori !== 'SEMUA') {
      where.kategori_pengunjung = kategori;
    }
    if (tujuan && tujuan !== 'ALL' && tujuan !== 'Semua') {
      where.tujuan = tujuan;
    }
    if (search) {
      where.OR = [
        { nama_pengunjung: { contains: search, mode: 'insensitive' } },
        { nisn_atau_id: { contains: search, mode: 'insensitive' } },
        { kelas_label: { contains: search, mode: 'insensitive' } },
        { tujuan: { contains: search, mode: 'insensitive' } }
      ];
    }

    const dbLogs = await prisma.visitorLog.findMany({
      where,
      orderBy: { waktu_kunjungan: 'desc' },
      take: 2000
    });

    const serialized = dbLogs.map(serializeVisitorLog);
    const analytics = buildVisitorAnalytics(serialized, {
      fromDate: fromStr || undefined,
      toDate: toStr || undefined
    });

    return res.json({
      logs: serialized,
      analytics
    });
  });

  // ===========================================================================
  // SURAT KETERANGAN BEBAS PUSTAKA (VALIDASI OTOMATIS, PENERBITAN & QR VERIFIKASI)
  // ===========================================================================
  function serializeClearanceCert(cert) {
    if (!cert) return null;
    return {
      id: cert.id,
      userId: cert.userId,
      nomor_surat: cert.nomor_surat,
      letterNumber: cert.nomor_surat,
      kode_verifikasi: cert.kode_verifikasi,
      verifyCode: cert.kode_verifikasi,
      nama_siswa: cert.nama_siswa,
      nisn: cert.nisn || '',
      kelas_label: cert.kelas_label || '',
      tanggal_terbit: cert.tanggal_terbit
        ? new Date(cert.tanggal_terbit).toISOString()
        : new Date().toISOString(),
      issuedAt: cert.tanggal_terbit
        ? new Date(cert.tanggal_terbit).toISOString()
        : new Date().toISOString(),
      diterbitkan_oleh: cert.diterbitkan_oleh || 'Sistem Perpustakaan',
      catatan: cert.catatan || ''
    };
  }

  router.get('/clearance/status', requireAuth, async (req, res) => {
    const requestedId = String(req.query.userId || '').trim();
    const isStaff = req.user.role === Role.ADMIN || req.user.role === Role.GURU;
    const targetUserId = requestedId && isStaff ? requestedId : req.user.id;

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      return res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
    }

    const [userLoans, certificates] = await Promise.all([
      prisma.loan.findMany({
        where: { userId: targetUser.id },
        include: { user: true, book: true },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.clearanceCertificate.findMany({
        where: { userId: targetUser.id },
        orderBy: { tanggal_terbit: 'desc' },
        take: 5
      })
    ]);

    const sUser = serializeUser(targetUser);
    const sLoans = userLoans.map(serializeLoan);
    const clearance = evaluateMemberClearance(sUser, sLoans, new Date(), FINE_PER_DAY_RP);

    return res.json({
      clearance,
      latestCertificate: serializeClearanceCert(certificates[0] || null),
      certificates: certificates.map(serializeClearanceCert)
    });
  });

  // ADMIN: Ringkasan kelayakan bebas pustaka seluruh anggota siswa
  router.get('/clearance/members', requireRoles('ADMIN'), async (_req, res) => {
    const [students, allLoans, allCerts] = await Promise.all([
      prisma.user.findMany({
        where: { role: Role.SISWA },
        orderBy: [{ jenjang: 'asc' }, { kelas: 'asc' }, { nama: 'asc' }]
      }),
      prisma.loan.findMany({
        include: { user: true, book: true }
      }),
      prisma.clearanceCertificate.findMany({
        orderBy: { tanggal_terbit: 'desc' }
      })
    ]);

    const loansByUser = new Map();
    for (const loan of allLoans) {
      if (!loansByUser.has(loan.userId)) loansByUser.set(loan.userId, []);
      loansByUser.get(loan.userId).push(serializeLoan(loan));
    }

    const latestCertByUser = new Map();
    for (const cert of allCerts) {
      if (!latestCertByUser.has(cert.userId)) {
        latestCertByUser.set(cert.userId, serializeClearanceCert(cert));
      }
    }

    const now = new Date();
    const items = students.map((student) => {
      const sUser = serializeUser(student);
      const userLoans = loansByUser.get(student.id) || [];
      const evaluation = evaluateMemberClearance(sUser, userLoans, now, FINE_PER_DAY_RP);
      return {
        member: sUser,
        clearance: evaluation,
        latestCertificate: latestCertByUser.get(student.id) || null
      };
    });

    return res.json({ items });
  });

  // Terbitkan Surat Bebas Pustaka resmi (simpan nomor surat & kode verifikasi ke PostgreSQL)
  router.post('/clearance/issue', requireAuth, async (req, res) => {
    const requestedId = String(req.body?.userId || '').trim();
    const isAdmin = req.user.role === Role.ADMIN;
    const targetUserId = requestedId && isAdmin ? requestedId : req.user.id;

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!targetUser) {
      return res.status(404).json({ error: 'Data anggota tidak ditemukan.' });
    }

    const userLoans = await prisma.loan.findMany({
      where: { userId: targetUser.id },
      include: { user: true, book: true }
    });

    const sUser = serializeUser(targetUser);
    const sLoans = userLoans.map(serializeLoan);
    const now = new Date();
    const clearance = evaluateMemberClearance(sUser, sLoans, now, FINE_PER_DAY_RP);

    if (!clearance.eligible) {
      return res.status(409).json({
        error:
          'Belum memenuhi syarat Bebas Pustaka: masih terdapat pinjaman buku aktif atau tunggakan denda.',
        clearance
      });
    }

    const yearStart = new Date(now.getFullYear(), 0, 1);
    const yearCount = await prisma.clearanceCertificate.count({
      where: { tanggal_terbit: { gte: yearStart } }
    });

    let seq = yearCount + 1;
    let letterNumber = formatClearanceLetterNumber(seq, now);
    while (await prisma.clearanceCertificate.findUnique({ where: { nomor_surat: letterNumber } })) {
      seq += 1;
      letterNumber = formatClearanceLetterNumber(seq, now);
    }

    const randHex = crypto.randomBytes(3).toString('hex').toUpperCase();
    const verifyCode = `SBP-${now.getFullYear()}-${randHex}`;

    const created = await prisma.clearanceCertificate.create({
      data: {
        userId: targetUser.id,
        nomor_surat: letterNumber,
        kode_verifikasi: verifyCode,
        nama_siswa: targetUser.nama,
        nisn: targetUser.nisn || targetUser.guild_id || null,
        kelas_label: sUser.className,
        tanggal_terbit: now,
        diterbitkan_oleh: isAdmin ? req.user.nama : 'Verifikasi Mandiri Otomatis',
        catatan: String(req.body?.catatan || '').trim() || null
      }
    });

    return res.status(201).json({
      certificate: serializeClearanceCert(created),
      clearance
    });
  });

  // Publik: Verifikasi keaslian QR Code Surat Bebas Pustaka
  router.get('/clearance/verify/:code', async (req, res) => {
    const code = String(req.params.code || '').trim();
    if (!code) {
      return res.status(400).json({ valid: false, error: 'Kode verifikasi tidak valid.' });
    }

    const cert = await prisma.clearanceCertificate.findFirst({
      where: {
        kode_verifikasi: {
          equals: code,
          mode: 'insensitive'
        }
      },
      include: {
        user: {
          select: {
            id: true,
            nama: true,
            nisn: true,
            kelas_label: true,
            guild_id: true
          }
        }
      }
    });

    if (!cert) {
      return res.status(404).json({
        valid: false,
        error: `Surat Bebas Pustaka dengan kode "${code}" tidak ditemukan di database perpustakaan.`
      });
    }

    return res.json({
      valid: true,
      certificate: serializeClearanceCert(cert)
    });
  });

  // ===========================================================================
  // READING LOGS (GLS LITERACY JOURNAL) & CLASS LEADERBOARD
  // ===========================================================================
  router.get('/reading-logs', requireAuth, async (req, res) => {
    const isStaff = req.user.role === Role.ADMIN || req.user.role === Role.GURU;
    const logs = await prisma.readingLog.findMany({
      where: isStaff ? {} : { userId: req.user.id },
      include: { user: true, book: true },
      orderBy: [{ tanggal_baca: 'desc' }]
    });

    res.json({ readingLogs: logs.map(serializeReadingLog) });
  });

  router.post('/reading-logs', requireAuth, async (req, res) => {
    const body = req.body || {};
    const bookId = String(body.bookId || '').trim();
    const lastPageRead = Number(body.halaman_terakhir ?? body.lastPageRead ?? 0);
    const favoriteQuote = String(body.kutipan_favorit ?? body.favoriteQuote ?? '').trim();
    const summary = String(body.ringkasan_hikmah ?? body.summary ?? '').trim();
    const words = countWords(summary);

    if (!bookId || !favoriteQuote || !summary) {
      return res.status(400).json({
        error: 'Buku, kutipan favorit, dan ringkasan hikmah wajib diisi.'
      });
    }
    if (words < MIN_SUMMARY_WORDS) {
      return res.status(400).json({
        error: `Ringkasan refleksi minimal ${MIN_SUMMARY_WORDS} kata (saat ini baru ${words} kata).`
      });
    }

    const existingBook = await prisma.book.findUnique({ where: { id: bookId } });
    if (!existingBook) {
      return res.status(404).json({ error: 'Buku tidak ditemukan di database.' });
    }

    let saved;
    if (body.logId) {
      const existingLog = await prisma.readingLog.findUnique({ where: { id: String(body.logId) } });
      if (!existingLog || existingLog.userId !== req.user.id) {
        return res.status(403).json({ error: 'Tidak dapat mengubah jurnal siswa lain.' });
      }
      saved = await prisma.readingLog.update({
        where: { id: existingLog.id },
        data: {
          halaman_terakhir: lastPageRead,
          kutipan_favorit: favoriteQuote,
          ringkasan_hikmah: summary,
          jumlah_kata: words,
          status_penilaian: 'MENUNGGU_VALIDASI',
          tanggal_baca: new Date()
        },
        include: { user: true, book: true }
      });
    } else {
      saved = await prisma.readingLog.create({
        data: {
          userId: req.user.id,
          bookId,
          halaman_terakhir: lastPageRead,
          kutipan_favorit: favoriteQuote,
          ringkasan_hikmah: summary,
          jumlah_kata: words,
          status_penilaian: 'MENUNGGU_VALIDASI'
        },
        include: { user: true, book: true }
      });
    }

    res.status(201).json({ readingLog: serializeReadingLog(saved) });
  });

  router.patch('/reading-logs/:id/grade', requireRoles('GURU', 'ADMIN'), async (req, res) => {
    const body = req.body || {};
    const statusRaw = String(body.status || body.status_penilaian || 'graded').toLowerCase();
    const dbStatus =
      statusRaw === 'needs_revision' || statusRaw === 'perlu_revisi'
        ? 'PERLU_REVISI'
        : 'DINILAI';
    const score = body.score != null || body.nilai_guru != null
      ? Number(body.score ?? body.nilai_guru)
      : null;
    const feedback = String(body.feedback ?? body.catatan_guru ?? '').trim();

    const existing = await prisma.readingLog.findUnique({ where: { id: req.params.id } });
    if (!existing) {
      return res.status(404).json({ error: 'Jurnal baca tidak ditemukan.' });
    }

    const updated = await prisma.readingLog.update({
      where: { id: existing.id },
      data: {
        nilai_guru: score,
        catatan_guru: feedback || null,
        status_penilaian: dbStatus,
        dinilai_oleh: req.user.nama
      },
      include: { user: true, book: true }
    });

    if (dbStatus === 'DINILAI' && existing.status_penilaian !== 'DINILAI') {
      await prisma.user.update({
        where: { id: existing.userId },
        data: { xp: { increment: 50 } }
      });
    }

    res.json({ readingLog: serializeReadingLog(updated) });
  });

  router.get('/leaderboard', async (_req, res) => {
    const [logs, loans] = await Promise.all([
      prisma.readingLog.findMany({ include: { user: true, book: true } }),
      prisma.loan.findMany({ include: { user: true, book: true } })
    ]);

    const serializedLogs = logs.map(serializeReadingLog);
    const serializedLoans = loans.map(serializeLoan);

    const leaderboard = buildClassLeaderboard({
      loans: serializedLoans,
      readingLogs: serializedLogs
    });
    res.json({ leaderboard });
  });

  // ===========================================================================
  // BOOKMARKS (AUTO-RESUME POSISI BACA TERAKHIR USER)
  // ===========================================================================
  router.get('/bookmarks', requireAuth, async (req, res) => {
    const bookId = req.query.bookId ? String(req.query.bookId) : null;
    const source = req.query.source ? String(req.query.source) : 'text';

    if (bookId) {
      const bm = await prisma.bookmark.findUnique({
        where: {
          userId_bookId_source: {
            userId: req.user.id,
            bookId,
            source
          }
        }
      });
      return res.json({ bookmark: serializeBookmark(bm) });
    }

    const list = await prisma.bookmark.findMany({
      where: { userId: req.user.id },
      orderBy: { updatedAt: 'desc' }
    });
    return res.json({ bookmarks: list.map(serializeBookmark) });
  });

  router.put('/bookmarks', requireAuth, async (req, res) => {
    const body = req.body || {};
    const bookId = String(body.bookId || '').trim();
    const source = String(body.source || 'text').trim();

    if (!bookId) {
      return res.status(400).json({ error: 'bookId wajib disertakan untuk bookmark.' });
    }

    const chapterIndex = Math.max(0, Number(body.chapterIndex ?? body.chapter_index ?? 0));
    const totalChapters = Math.max(1, Number(body.totalChapters ?? body.total_chapters ?? 1));
    const scrollRatio = Math.max(0, Math.min(1, Number(body.scrollRatio ?? body.scroll_ratio ?? 0)));
    const progressPercent = Math.max(
      0,
      Math.min(100, Number(body.progressPercent ?? body.progress_percent ?? 0))
    );
    const halamanTerakhir = Math.max(
      1,
      Number(body.halaman_terakhir ?? body.lastPageRead ?? chapterIndex + 1)
    );

    const saved = await prisma.bookmark.upsert({
      where: {
        userId_bookId_source: {
          userId: req.user.id,
          bookId,
          source
        }
      },
      update: {
        halaman_terakhir: halamanTerakhir,
        chapter_index: chapterIndex,
        chapter_title: String(body.chapterTitle ?? body.chapter_title ?? ''),
        total_chapters: totalChapters,
        scroll_ratio: scrollRatio,
        progress_percent: progressPercent
      },
      create: {
        userId: req.user.id,
        bookId,
        source,
        halaman_terakhir: halamanTerakhir,
        chapter_index: chapterIndex,
        chapter_title: String(body.chapterTitle ?? body.chapter_title ?? ''),
        total_chapters: totalChapters,
        scroll_ratio: scrollRatio,
        progress_percent: progressPercent
      }
    });

    return res.json({ bookmark: serializeBookmark(saved) });
  });

  // ===========================================================================
  // REVIEWS & ADMIN MODERATION (KOMENTAR & RATING)
  // ===========================================================================
  router.post('/reviews', requireAuth, async (req, res) => {
    const bookId = String(req.body?.bookId || '').trim();
    const rawRating = Number(req.body?.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.max(1, Math.min(5, Math.round(rawRating)))
      : 5;
    const comment = String(req.body?.comment || '').trim();

    if (!bookId || !comment) {
      return res.status(400).json({ error: 'bookId dan ulasan wajib diisi.' });
    }

    const existingBook = await prisma.book.findUnique({ where: { id: bookId } });
    if (!existingBook) {
      return res.status(404).json({ error: 'Buku tidak ditemukan.' });
    }

    const created = await prisma.review.create({
      data: {
        userId: req.user.id,
        bookId,
        reviewer_name: req.user.nama,
        rating,
        comment
      }
    });

    const updatedBook = await recalculateBookRating(prisma, bookId);

    res.status(201).json({
      review: {
        id: created.id,
        userId: created.userId,
        user: created.reviewer_name,
        username: req.user.username,
        role: String(req.user.role || '').toLowerCase(),
        rating: created.rating,
        comment: created.comment,
        createdAt: created.createdAt,
        date: 'Baru saja'
      },
      book: updatedBook ? serializeBook(updatedBook) : null
    });
  });

  // ADMIN: Hapus komentar / ulasan secara permanen & hitung ulang rating buku
  router.delete('/reviews/:id', requireRoles('ADMIN'), async (req, res) => {
    const reviewId = String(req.params.id || '').trim();
    const existing = await prisma.review.findUnique({ where: { id: reviewId } });
    if (!existing) {
      return res.status(404).json({ error: 'Ulasan/komentar tidak ditemukan.' });
    }

    await prisma.review.delete({ where: { id: reviewId } });
    const updatedBook = await recalculateBookRating(prisma, existing.bookId);

    return res.json({
      deletedId: reviewId,
      book: updatedBook ? serializeBook(updatedBook) : null
    });
  });

  // ADMIN: Hapus rating tidak wajar pada satu ulasan & hitung ulang rata-rata rating
  router.patch('/reviews/:id/clear-rating', requireRoles('ADMIN'), async (req, res) => {
    const reviewId = String(req.params.id || '').trim();
    const existing = await prisma.review.findUnique({ where: { id: reviewId } });
    if (!existing) {
      return res.status(404).json({ error: 'Ulasan tidak ditemukan.' });
    }

    await prisma.review.update({
      where: { id: reviewId },
      data: { rating: null }
    });

    const updatedBook = await recalculateBookRating(prisma, existing.bookId);

    return res.json({
      reviewId,
      book: updatedBook ? serializeBook(updatedBook) : null
    });
  });

  // ADMIN: Reset rating buku (ratings_only | all | recalculate)
  router.post('/books/:id/reviews/reset', requireRoles('ADMIN'), async (req, res) => {
    const bookId = String(req.params.id || '').trim();
    const mode = String(req.body?.mode || 'all').trim().toLowerCase();

    const existingBook = await prisma.book.findUnique({ where: { id: bookId } });
    if (!existingBook) {
      return res.status(404).json({ error: 'Buku tidak ditemukan.' });
    }

    let affectedCount = 0;

    if (mode === 'ratings_only') {
      const updated = await prisma.review.updateMany({
        where: { bookId, rating: { not: null } },
        data: { rating: null }
      });
      affectedCount = updated.count;
    } else if (mode === 'recalculate') {
      // Hapus rating di luar rentang 1..5 jika ada, lalu hitung ulang
      const fixed = await prisma.review.updateMany({
        where: {
          bookId,
          OR: [{ rating: { lt: 1 } }, { rating: { gt: 5 } }]
        },
        data: { rating: null }
      });
      affectedCount = fixed.count;
    } else {
      const deleted = await prisma.review.deleteMany({ where: { bookId } });
      affectedCount = deleted.count;
    }

    const updatedBook = await recalculateBookRating(prisma, bookId);

    return res.json({
      mode,
      affectedCount,
      book: updatedBook ? serializeBook(updatedBook) : null
    });
  });

  // ===========================================================================
  // PDF STREAMING PROXY (BEBAS CORS + AUTO-KONVERSI GOOGLE DRIVE DIRECT STREAM)
  // ===========================================================================
  function isBlockedProxyHostname(hostname = '') {
    const host = String(hostname || '').trim().toLowerCase();
    if (!host) return true;
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return true;
    }
    if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) {
      return true;
    }
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) {
      return true;
    }
    return false;
  }

  function extractDriveConfirmUrl(html = '', driveId = '') {
    if (!html || !driveId) return null;
    const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
    const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
    const actionMatch = html.match(/action="(https:\/\/drive\.usercontent\.google\.com\/download[^"]*)"/i);

    const base = actionMatch ? actionMatch[1] : 'https://drive.usercontent.google.com/download';
    const nextUrl = new URL(base);
    nextUrl.searchParams.set('id', driveId);
    nextUrl.searchParams.set('export', 'download');
    nextUrl.searchParams.set('confirm', confirmMatch ? confirmMatch[1] : 't');
    if (uuidMatch && uuidMatch[1]) {
      nextUrl.searchParams.set('uuid', uuidMatch[1]);
    }
    return nextUrl.toString();
  }

  router.get('/pdf-proxy', async (req, res) => {
    try {
      let rawUrl = String(req.query.link_pdf || req.query.url || '').trim();
      const bookId = String(req.query.bookId || '').trim();

      if (!rawUrl && bookId) {
        const dbBook = await prisma.book.findUnique({
          where: { id: bookId },
          select: { link_pdf: true }
        });
        rawUrl = String(dbBook?.link_pdf || '').trim();
      }

      if (!rawUrl) {
        return res.status(400).json({ error: 'Parameter link_pdf atau url wajib diisi.' });
      }

      rawUrl = normalizeSibiAssetUrl(rawUrl);

      let parsedInput;
      try {
        parsedInput = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: 'Format URL PDF tidak valid.' });
      }

      if (parsedInput.protocol !== 'http:' && parsedInput.protocol !== 'https:') {
        return res.status(400).json({ error: 'Hanya protokol HTTP/HTTPS yang didukung.' });
      }

      if (isBlockedProxyHostname(parsedInput.hostname)) {
        return res.status(403).json({ error: 'Alamat host tujuan tidak diizinkan.' });
      }

      const driveId = extractGoogleDriveId(rawUrl);
      const targetUrl = driveId ? formatGoogleDriveDirectUrl(rawUrl) : rawUrl;

      const forwardHeaders = {
        Accept: 'application/pdf,application/octet-stream,*/*;q=0.8'
      };
      if (driveId) {
        forwardHeaders['User-Agent'] =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
      }
      if (req.headers.range) {
        forwardHeaders.Range = String(req.headers.range);
      }

      const abortController = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      });

      let upstream = await fetch(targetUrl, {
        method: 'GET',
        headers: forwardHeaders,
        redirect: 'follow',
        signal: abortController.signal
      });

      // Fallback retry with alternate User-Agent if upstream WAF rejects initial headers
      if (upstream.status === 403 || upstream.status === 406) {
        const retryHeaders = { Accept: '*/*' };
        if (req.headers.range) retryHeaders.Range = String(req.headers.range);
        if (!forwardHeaders['User-Agent']) {
          retryHeaders['User-Agent'] =
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
        }
        upstream = await fetch(targetUrl, {
          method: 'GET',
          headers: retryHeaders,
          redirect: 'follow',
          signal: abortController.signal
        });
      }

      // Handle Google Drive large-file confirmation HTML page automatically
      if (driveId && upstream.ok) {
        const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          const html = await upstream.text();
          const confirmUrl = extractDriveConfirmUrl(html, driveId);
          if (confirmUrl) {
            upstream = await fetch(confirmUrl, {
              method: 'GET',
              headers: forwardHeaders,
              redirect: 'follow',
              signal: abortController.signal
            });
          }
        }
      }

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status === 404 ? 404 : 502).json({
          error: `Gagal mengambil file PDF dari sumber (${upstream.status}).`
        });
      }

      const finalContentType = String(upstream.headers.get('content-type') || '').toLowerCase();
      if (finalContentType.includes('text/html')) {
        return res.status(422).json({
          error: driveId
            ? 'File Google Drive tidak dapat diunduh langsung. Pastikan akses berbagi diubah menjadi "Siapa saja yang memiliki link" (Publik).'
            : 'Tautan tidak mengarah langsung ke dokumen PDF yang valid.'
        });
      }

      res.status(upstream.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const acceptRanges = upstream.headers.get('accept-ranges');
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        const arrayBuf = await upstream.arrayBuffer();
        return res.end(Buffer.from(arrayBuf));
      }

      const nodeStream = Readable.fromWeb(upstream.body);
      nodeStream.on('error', (streamErr) => {
        if (!res.headersSent) {
          res.status(502).json({ error: streamErr?.message || 'Streaming PDF terputus.' });
        } else if (!res.writableEnded) {
          res.end();
        }
      });

      return nodeStream.pipe(res);
    } catch (err) {
      if (err?.name === 'AbortError') return undefined;
      console.error('[PDF Proxy Error]', err?.message || err);
      if (!res.headersSent) {
        return res.status(502).json({
          error: 'Tidak dapat memuat stream PDF dari server sumber.'
        });
      }
      return undefined;
    }
  });

  // ===========================================================================
  // PENGATURAN IDENTITAS & KOP SURAT SEKOLAH DINAMIS (SINGLETON school_settings)
  // ===========================================================================
  router.get('/school-settings', async (_req, res) => {
    const settings = await getOrCreateSchoolSettings(prisma);
    return res.json({ settings });
  });

  router.put('/school-settings', requireRoles('ADMIN'), async (req, res) => {
    const body = req.body || {};

    const namaSekolah = String(body.nama_sekolah ?? '').trim();
    if (!namaSekolah) {
      return res.status(400).json({ error: 'Nama sekolah wajib diisi.' });
    }

    const imageChecks = [
      { key: 'logo_sekolah', label: 'Logo Sekolah' },
      { key: 'logo_instansi', label: 'Logo Instansi' },
      { key: 'ttd_kepala_perpustakaan', label: 'Tanda Tangan Kepala Perpustakaan' },
      { key: 'stempel_perpustakaan', label: 'Stempel Perpustakaan' }
    ];

    const validatedImages = {};
    for (const field of imageChecks) {
      if (body[field.key] !== undefined) {
        const check = validateImageDataUrl(body[field.key], field.label);
        if (!check.valid) {
          return res.status(400).json({ error: check.error });
        }
        validatedImages[field.key] = check.value || null;
      }
    }

    const existing = await prisma.schoolSetting.findUnique({ where: { id: 1 } });

    const dataPayload = {
      nama_instansi_induk:
        String(body.nama_instansi_induk ?? '').trim() || DEFAULT_SCHOOL_SETTINGS.nama_instansi_induk,
      nama_sekolah: namaSekolah,
      npsn: String(body.npsn ?? '').trim(),
      nama_perpustakaan:
        String(body.nama_perpustakaan ?? '').trim() || DEFAULT_SCHOOL_SETTINGS.nama_perpustakaan,
      alamat_lengkap:
        String(body.alamat_lengkap ?? '').trim() || DEFAULT_SCHOOL_SETTINGS.alamat_lengkap,
      kota_kabupaten:
        String(body.kota_kabupaten ?? '').trim() || DEFAULT_SCHOOL_SETTINGS.kota_kabupaten,
      provinsi: String(body.provinsi ?? '').trim(),
      kode_pos: String(body.kode_pos ?? '').trim(),
      telepon: String(body.telepon ?? '').trim(),
      email_sekolah: String(body.email_sekolah ?? '').trim(),
      website: String(body.website ?? '').trim(),
      logo_sekolah:
        validatedImages.logo_sekolah !== undefined
          ? validatedImages.logo_sekolah
          : existing?.logo_sekolah ?? null,
      logo_instansi:
        validatedImages.logo_instansi !== undefined
          ? validatedImages.logo_instansi
          : existing?.logo_instansi ?? null,
      nama_kepala_perpustakaan:
        String(body.nama_kepala_perpustakaan ?? '').trim() ||
        DEFAULT_SCHOOL_SETTINGS.nama_kepala_perpustakaan,
      nip_kepala_perpustakaan: String(body.nip_kepala_perpustakaan ?? '').trim(),
      ttd_kepala_perpustakaan:
        validatedImages.ttd_kepala_perpustakaan !== undefined
          ? validatedImages.ttd_kepala_perpustakaan
          : existing?.ttd_kepala_perpustakaan ?? null,
      stempel_perpustakaan:
        validatedImages.stempel_perpustakaan !== undefined
          ? validatedImages.stempel_perpustakaan
          : existing?.stempel_perpustakaan ?? null,
      warna_tema_kta: normalizeHexColor(body.warna_tema_kta, DEFAULT_SCHOOL_SETTINGS.warna_tema_kta),
      masa_berlaku_kta:
        String(body.masa_berlaku_kta ?? '').trim() || DEFAULT_SCHOOL_SETTINGS.masa_berlaku_kta,
      updatedBy: req.user.username
    };

    const saved = await prisma.schoolSetting.upsert({
      where: { id: 1 },
      update: dataPayload,
      create: { id: 1, ...dataPayload }
    });

    await recordAuditLog(
      prisma,
      req.user,
      'UPDATE_SCHOOL_SETTINGS',
      `Pengaturan identitas & kop surat sekolah "${saved.nama_sekolah}" diperbarui.`,
      {
        nama_sekolah: saved.nama_sekolah,
        npsn: saved.npsn,
        warna_tema_kta: saved.warna_tema_kta,
        masa_berlaku_kta: saved.masa_berlaku_kta,
        hasLogoSekolah: Boolean(saved.logo_sekolah),
        hasLogoInstansi: Boolean(saved.logo_instansi),
        hasTtd: Boolean(saved.ttd_kepala_perpustakaan),
        hasStempel: Boolean(saved.stempel_perpustakaan)
      }
    );

    return res.json({ settings: normalizeSchoolSettings(saved) });
  });

  // ===========================================================================
  // PEMELIHARAAN SISTEM: RINGKASAN, BACKUP JSON, AUDIT LOG & FACTORY RESET AMAN
  // ===========================================================================
  router.get('/admin/system-summary', requireRoles('ADMIN'), async (req, res) => {
    const [
      loansCount,
      clearanceCount,
      visitorsCount,
      nonAdminMembersCount,
      adminMembersCount,
      booksCount,
      readingLogsCount,
      bookmarksCount,
      reviewsCount,
      auditLogs
    ] = await Promise.all([
      prisma.loan.count(),
      prisma.clearanceCertificate.count(),
      prisma.visitorLog.count(),
      prisma.user.count({
        where: { role: { not: Role.ADMIN }, id: { not: req.user.id } }
      }),
      prisma.user.count({ where: { role: Role.ADMIN } }),
      prisma.book.count(),
      prisma.readingLog.count(),
      prisma.bookmark.count(),
      prisma.review.count(),
      prisma.systemAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25
      })
    ]);

    return res.json({
      counts: {
        loansCount,
        clearanceCount,
        visitorsCount,
        nonAdminMembersCount,
        adminMembersCount,
        booksCount,
        readingLogsCount,
        bookmarksCount,
        reviewsCount
      },
      currentAdmin: serializeUser(req.user),
      confirmPhrase: FACTORY_RESET_CONFIRM_PHRASE,
      auditLogs
    });
  });

  router.get('/admin/audit-logs', requireRoles('ADMIN'), async (_req, res) => {
    const logs = await prisma.systemAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 40
    });
    return res.json({ logs });
  });

  router.get('/admin/backup', requireRoles('ADMIN'), async (req, res) => {
    const [
      schoolSettings,
      users,
      books,
      loans,
      visitorLogs,
      readingLogs,
      bookmarks,
      reviews,
      clearanceCertificates,
      auditLogs
    ] = await Promise.all([
      getOrCreateSchoolSettings(prisma),
      prisma.user.findMany({
        orderBy: [{ role: 'asc' }, { nama: 'asc' }],
        select: {
          id: true,
          username: true,
          role: true,
          nama: true,
          nisn: true,
          jenis_kelamin: true,
          email: true,
          avatar_url: true,
          jenjang: true,
          kelas: true,
          jurusan: true,
          kelas_label: true,
          guild_id: true,
          title: true,
          phone: true,
          xp: true,
          level: true,
          streak_days: true,
          createdAt: true,
          updatedAt: true
        }
      }),
      prisma.book.findMany({ orderBy: { createdAt: 'asc' } }),
      prisma.loan.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.visitorLog.findMany({ orderBy: { waktu_kunjungan: 'desc' } }),
      prisma.readingLog.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.bookmark.findMany({ orderBy: { updatedAt: 'desc' } }),
      prisma.review.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.clearanceCertificate.findMany({ orderBy: { tanggal_terbit: 'desc' } }),
      prisma.systemAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
    ]);

    await recordAuditLog(
      prisma,
      req.user,
      'DOWNLOAD_BACKUP',
      `Backup snapshot penuh perpustakaan diunduh (${books.length} buku, ${users.length} anggota, ${loans.length} pinjaman, ${visitorLogs.length} kunjungan).`,
      {
        books: books.length,
        users: users.length,
        loans: loans.length,
        visitorLogs: visitorLogs.length
      }
    );

    return res.json({
      backupVersion: '1.0',
      generatedAt: new Date().toISOString(),
      generatedBy: {
        id: req.user.id,
        username: req.user.username,
        nama: req.user.nama
      },
      summary: {
        users: users.length,
        books: books.length,
        loans: loans.length,
        visitorLogs: visitorLogs.length,
        readingLogs: readingLogs.length,
        bookmarks: bookmarks.length,
        reviews: reviews.length,
        clearanceCertificates: clearanceCertificates.length
      },
      data: {
        schoolSettings,
        users,
        books,
        loans,
        visitorLogs,
        readingLogs,
        bookmarks,
        reviews,
        clearanceCertificates,
        auditLogs
      }
    });
  });

  router.post('/admin/factory-reset', requireRoles('ADMIN'), async (req, res) => {
    const body = req.body || {};
    const password = String(body.password || '');
    const confirmText = String(body.confirmText || '').trim();
    const modules = body.modules || {};

    const clearLoans = Boolean(modules.clearLoans);
    const clearVisitors = Boolean(modules.clearVisitors);
    const clearMembers = Boolean(modules.clearMembers);
    const clearBooks = Boolean(modules.clearBooks);

    // 1. Validasi modul terpilih
    if (!clearLoans && !clearVisitors && !clearMembers && !clearBooks) {
      return res.status(400).json({
        error: 'Pilih minimal satu modul data yang ingin dibersihkan.'
      });
    }

    // 2. Validasi teks konfirmasi persis
    if (confirmText !== FACTORY_RESET_CONFIRM_PHRASE) {
      return res.status(400).json({
        error: `Kalimat konfirmasi harus persis "${FACTORY_RESET_CONFIRM_PHRASE}".`
      });
    }

    // 3. Validasi & Re-autentikasi Password Admin aktif di luar transaksi
    if (!password) {
      return res.status(400).json({
        error: 'Password akun Admin aktif wajib diisi untuk verifikasi keamanan.'
      });
    }

    const freshAdmin = await prisma.user.findUnique({
      where: { id: req.user.id }
    });
    if (!freshAdmin || freshAdmin.role !== Role.ADMIN) {
      return res.status(403).json({
        error: 'Akses ditolak: hanya akun Admin aktif yang dapat menjalankan Factory Reset.'
      });
    }

    const passwordValid = await verifyPassword(password, freshAdmin.password);
    if (!passwordValid) {
      return res.status(401).json({
        error: 'Password Admin salah. Verifikasi keamanan gagal — tidak ada data yang dihapus.'
      });
    }

    // Kumpulkan path file lokal orphan sebelum eksekusi penghapusan
    const orphanCandidates = [];
    const protectedFiles = [];

    const currentSettings = await prisma.schoolSetting.findUnique({ where: { id: 1 } });
    if (currentSettings) {
      protectedFiles.push(
        currentSettings.logo_sekolah,
        currentSettings.logo_instansi,
        currentSettings.ttd_kepala_perpustakaan,
        currentSettings.stempel_perpustakaan
      );
    }
    const adminUsers = await prisma.user.findMany({
      where: { OR: [{ role: Role.ADMIN }, { id: req.user.id }] },
      select: { avatar_url: true }
    });
    adminUsers.forEach((a) => protectedFiles.push(a.avatar_url));

    if (clearMembers) {
      const dummyUsers = await prisma.user.findMany({
        where: { role: { not: Role.ADMIN }, id: { not: req.user.id } },
        select: { avatar_url: true }
      });
      dummyUsers.forEach((u) => {
        if (u.avatar_url) orphanCandidates.push(u.avatar_url);
      });
    }

    if (clearBooks) {
      const dummyBooks = await prisma.book.findMany({
        select: { link_cover: true, link_pdf: true }
      });
      dummyBooks.forEach((b) => {
        if (b.link_cover) orphanCandidates.push(b.link_cover);
        if (b.link_pdf) orphanCandidates.push(b.link_pdf);
      });
    }

    // 4. Eksekusi penghapusan secara ATOMIK di dalam Database Transaction
    const deletedCounts = {
      loans: 0,
      clearanceCertificates: 0,
      visitorLogs: 0,
      members: 0,
      books: 0,
      readingLogs: 0,
      bookmarks: 0,
      reviews: 0
    };
    const clearedTableNames = new Set();

    const nonAdminWhere = {
      role: { not: Role.ADMIN },
      id: { not: req.user.id }
    };

    try {
      const txResult = await prisma.$transaction(
        async (tx) => {
          // A. Hapus transaksi peminjaman, denda & surat bebas pustaka
          if (clearLoans) {
            const delCerts = await tx.clearanceCertificate.deleteMany({});
            deletedCounts.clearanceCertificates += delCerts.count;
            clearedTableNames.add('ClearanceCertificate');

            const delLoans = await tx.loan.deleteMany({});
            deletedCounts.loans += delLoans.count;
            clearedTableNames.add('Loan');
          }

          // B. Hapus log buku tamu / presensi pengunjung
          if (clearVisitors) {
            const delVisitors = await tx.visitorLog.deleteMany({});
            deletedCounts.visitorLogs += delVisitors.count;
            clearedTableNames.add('VisitorLog');
          }

          // C. Hapus katalog buku & eksemplar (beserta relasi anak buku agar FK aman)
          if (clearBooks) {
            const delReviews = await tx.review.deleteMany({});
            deletedCounts.reviews += delReviews.count;
            clearedTableNames.add('Review');

            const delBookmarks = await tx.bookmark.deleteMany({});
            deletedCounts.bookmarks += delBookmarks.count;
            clearedTableNames.add('Bookmark');

            const delReadingLogs = await tx.readingLog.deleteMany({});
            deletedCounts.readingLogs += delReadingLogs.count;
            clearedTableNames.add('ReadingLog');

            if (!clearLoans) {
              const delBookLoans = await tx.loan.deleteMany({});
              deletedCounts.loans += delBookLoans.count;
              clearedTableNames.add('Loan');
            }

            const delBooks = await tx.book.deleteMany({});
            deletedCounts.books += delBooks.count;
            clearedTableNames.add('Book');
          }

          // D. Hapus data anggota non-admin (STRICT WHITELIST: NEVER DELETE ADMIN OR ACTIVE SESSION)
          if (clearMembers) {
            const nonAdminIds = (
              await tx.user.findMany({
                where: nonAdminWhere,
                select: { id: true }
              })
            ).map((u) => u.id);

            if (nonAdminIds.length > 0) {
              if (!clearLoans) {
                const delMemberCerts = await tx.clearanceCertificate.deleteMany({
                  where: { userId: { in: nonAdminIds } }
                });
                deletedCounts.clearanceCertificates += delMemberCerts.count;

                const delMemberLoans = await tx.loan.deleteMany({
                  where: { userId: { in: nonAdminIds } }
                });
                deletedCounts.loans += delMemberLoans.count;
              }

              if (!clearBooks) {
                const delMemberReviews = await tx.review.deleteMany({
                  where: { userId: { in: nonAdminIds } }
                });
                deletedCounts.reviews += delMemberReviews.count;

                const delMemberBookmarks = await tx.bookmark.deleteMany({
                  where: { userId: { in: nonAdminIds } }
                });
                deletedCounts.bookmarks += delMemberBookmarks.count;

                const delMemberReadingLogs = await tx.readingLog.deleteMany({
                  where: { userId: { in: nonAdminIds } }
                });
                deletedCounts.readingLogs += delMemberReadingLogs.count;
              }

              if (!clearVisitors) {
                await tx.visitorLog.updateMany({
                  where: { userId: { in: nonAdminIds } },
                  data: { userId: null }
                });
              }

              const delMembers = await tx.user.deleteMany({
                where: {
                  id: { in: nonAdminIds },
                  role: { not: Role.ADMIN },
                  NOT: { id: req.user.id }
                }
              });
              deletedCounts.members += delMembers.count;
            }
          }

          // E. Reset auto-increment / sequence IDs pada tabel yang dibersihkan
          const resetSequences = await resetTableSequencesTx(tx, [...clearedTableNames]);

          // F. Pastikan akun admin yang login & school_settings masih utuh (guard integritas)
          const stillAdmin = await tx.user.findUnique({ where: { id: req.user.id } });
          if (!stillAdmin) {
            throw new Error('Integritas gagal: akun admin tidak boleh terhapus (rollback).');
          }

          // G. Simpan catatan audit log sistem
          const activeModules = [
            clearLoans ? 'Transaksi Peminjaman & Denda' : null,
            clearVisitors ? 'Buku Tamu & Presensi' : null,
            clearMembers ? 'Data Anggota Uji Coba' : null,
            clearBooks ? 'Katalog Buku & Eksemplar' : null
          ].filter(Boolean);

          const auditLog = await recordAuditLog(
            tx,
            req.user,
            'FACTORY_RESET',
            `Factory Reset selesai untuk modul: ${activeModules.join(', ')}.`,
            {
              modules: { clearLoans, clearVisitors, clearMembers, clearBooks },
              deletedCounts,
              resetSequences,
              protectedWhitelist: ['ADMIN_ACCOUNTS', 'school_settings']
            }
          );

          return { resetSequences, auditLog };
        },
        { timeout: 30000 }
      );

      // 5. Bersihkan file gambar orphan lokal setelah transaksi database commit sukses
      const cleanedOrphanFilesCount = await cleanupOrphanUploadFiles(
        orphanCandidates,
        protectedFiles
      );

      return res.json({
        ok: true,
        deletedCounts,
        resetSequences: txResult.resetSequences,
        cleanedOrphanFilesCount,
        auditLog: txResult.auditLog
      });
    } catch (err) {
      console.error('[Factory Reset Rollback]', err);
      return res.status(500).json({
        error:
          err?.message ||
          'Terjadi kesalahan saat Factory Reset. Seluruh transaksi telah di-rollback secara otomatis.'
      });
    }
  });

  // ===========================================================================
  // DUAL-AI RUNTIME PROXY (GEMINI 2.5 FLASH + SMART FALLBACK)
  // Membaca process.env.GEMINI_API_KEY atau process.env.VITE_GEMINI_API_KEY
  // secara runtime di server/Vercel sehingga API key aman & langsung aktif!
  // ===========================================================================
  function getServerGeminiKey() {
    const plain = String(process.env.GEMINI_API_KEY || '').trim();
    if (plain) return { key: plain, source: 'GEMINI_API_KEY' };
    const vite = String(process.env.VITE_GEMINI_API_KEY || '').trim();
    if (vite) return { key: vite, source: 'VITE_GEMINI_API_KEY' };
    return { key: '', source: 'none' };
  }

  router.get('/ai/status', (_req, res) => {
    const { key, source } = getServerGeminiKey();
    return res.json({
      configured: Boolean(key),
      mode: key ? 'gemini' : 'local',
      model: GEMINI_MODEL,
      keySource: source
    });
  });

  router.post('/ai/chat', async (req, res) => {
    try {
      const {
        assistantType = 'librarian',
        message = '',
        history = [],
        role = 'tamu',
        activeBook = null,
        activeChapter = null,
        digitalPages = null,
        quests = []
      } = req.body || {};

      const cleanMsg = String(message || '').trim();
      if (!cleanMsg) {
        return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      }

      const isOracle = assistantType === 'oracle';
      if (isOracle && req.user?.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'The Archivist Oracle khusus untuk sesi Administrator.'
        });
      }

      // Load fresh library context from PostgreSQL
      const [dbBooks, dbSettings] = await Promise.all([
        prisma.book.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.schoolSetting.findFirst().catch(() => null)
      ]);
      const books = dbBooks.map((b, idx) => serializeBook(b, idx));
      const schoolSettings = normalizeSchoolSettings(dbSettings || DEFAULT_SCHOOL_SETTINGS);

      let loans = [];
      let members = [];

      if (isOracle) {
        const [dbLoans, dbUsers] = await Promise.all([
          prisma.loan.findMany({
            include: { user: true, book: true },
            orderBy: { createdAt: 'desc' },
            take: 150
          }),
          prisma.user.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
        ]);
        loans = dbLoans.map((l) => serializeLoan(l));
        members = dbUsers.map((u) => serializeUser(u));
      } else if (req.user) {
        const dbLoans = await prisma.loan.findMany({
          where: req.user.role === 'GURU' ? undefined : { userId: req.user.id },
          include: { user: true, book: true },
          orderBy: { createdAt: 'desc' },
          take: 50
        });
        loans = dbLoans.map((l) => serializeLoan(l));
      }

      const effectiveRole = isOracle
        ? 'admin'
        : req.user?.role === 'GURU'
          ? 'guru'
          : req.user?.role === 'SISWA'
            ? 'siswa'
            : role === 'guru' || role === 'siswa'
              ? role
              : 'tamu';

      const fullActiveBook = activeBook?.id
        ? books.find((b) => b.id === activeBook.id) || activeBook
        : activeBook;

      const contextObj = {
        books,
        loans,
        members,
        quests,
        schoolSettings,
        role: effectiveRole,
        activeBook: fullActiveBook,
        activeChapter,
        digitalPages
      };

      const { key: apiKey } = getServerGeminiKey();

      if (apiKey) {
        try {
          const snapshot = buildLibraryContextSnapshot({
            ...contextObj,
            userRole: effectiveRole,
            userQuery: cleanMsg
          });

          const systemInstruction = isOracle
            ? buildOracleSystemPrompt(snapshot)
            : buildLibrarianSystemPrompt(snapshot, effectiveRole, fullActiveBook, activeChapter);

          const prompt =
            `DATA PERPUSTAKAAN TERKINI (JSON):\n${JSON.stringify(snapshot)}\n\n` +
            `PERTANYAAN ${isOracle ? 'ADMIN' : `PENGGUNA (${effectiveRole.toUpperCase()})`}:\n${cleanMsg}`;

          const { text, model } = await callGeminiAPI({
            apiKey,
            systemInstruction,
            prompt,
            rawUserMessage: cleanMsg,
            history,
            temperature: isOracle ? 0.55 : 0.7
          });

          const mentioned = extractBooksMentionedInText(text, books, 4);
          const cards =
            mentioned.length > 0
              ? mentioned
              : fullActiveBook
                ? []
                : findMatchingBooks(cleanMsg, books, 3);

          return res.json({
            text,
            recommendedBooks: cards.map(toBookCard).filter(Boolean),
            mode: 'gemini',
            model
          });
        } catch (geminiErr) {
          console.error('[AI Proxy Gemini Error]', geminiErr?.code || geminiErr?.message);
          const fallback = isOracle
            ? runLocalArchivistOracle(cleanMsg, contextObj)
            : runLocalAstralLibrarian(cleanMsg, contextObj);
          return res.json({
            ...fallback,
            fallbackReason: geminiErr?.code || geminiErr?.message || 'GEMINI_ERROR'
          });
        }
      }

      const localResult = isOracle
        ? runLocalArchivistOracle(cleanMsg, contextObj)
        : runLocalAstralLibrarian(cleanMsg, contextObj);
      return res.json({
        ...localResult,
        fallbackReason: 'NO_API_KEY'
      });
    } catch (err) {
      console.error('[AI Chat Route Error]', err);
      return res.status(500).json({ error: 'Gagal memproses permintaan AI.' });
    }
  });

  router.post('/ai/generate-book', requireRoles('ADMIN'), async (req, res) => {
    try {
      const {
        title = '',
        author = '',
        jenjang = 'SMK',
        kelas = '10',
        jenisBuku = 'Buku Paket Wajib'
      } = req.body || {};

      const cleanTitle = String(title || '').trim();
      if (!cleanTitle) {
        return res.status(400).json({ error: 'Judul buku wajib diisi.' });
      }

      const fallback = generateLocalBookDetails({
        title: cleanTitle,
        author,
        jenjang,
        kelas,
        jenisBuku
      });

      const { key: apiKey } = getServerGeminiKey();
      if (apiKey) {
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

          const { text: raw, model } = await callGeminiAPI({
            apiKey,
            systemInstruction,
            prompt,
            rawUserMessage: prompt,
            temperature: 0.7,
            responseMimeType: 'application/json',
            maxOutputTokens: 512
          });

          const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          const category = VALID_BOOK_CATEGORIES.includes(parsed.category)
            ? parsed.category
            : fallback.category;
          const ingredients = Array.isArray(parsed.ingredients)
            ? parsed.ingredients.filter((id) => VALID_INGREDIENT_IDS.includes(id)).slice(0, 3)
            : [];

          return res.json({
            subtitle: String(parsed.subtitle || fallback.subtitle).trim(),
            synopsis: String(parsed.synopsis || fallback.synopsis).trim(),
            category,
            ingredients: ingredients.length > 0 ? ingredients : fallback.ingredients,
            mode: 'gemini',
            model
          });
        } catch (geminiErr) {
          console.error('[AI Generate Book Gemini Error]', geminiErr?.code || geminiErr?.message);
          return res.json({
            ...fallback,
            fallbackReason: geminiErr?.code || geminiErr?.message || 'GEMINI_ERROR'
          });
        }
      }

      return res.json({ ...fallback, fallbackReason: 'NO_API_KEY' });
    } catch (err) {
      console.error('[AI Generate Book Route Error]', err);
      return res.status(500).json({ error: 'Gagal menghasilkan detail buku via AI.' });
    }
  });

  return router;
}

export function createApiMiddlewareApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());
  app.use(attachSessionUser);

  const apiRouter = buildApiRouter();
  app.use('/api', apiRouter);
  app.use('/Alchemist-Library/api', apiRouter);
  app.use('/', apiRouter);

  app.use((err, _req, res, _next) => {
    console.error('[API Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Terjadi kesalahan internal server perpustakaan.'
    });
  });

  return app;
}
