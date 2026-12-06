import test from 'node:test';
import assert from 'node:assert/strict';
import {
  askArchivistOracle,
  askAstralLibrarian,
  buildLibraryContextSnapshot,
  GEMINI_MODEL,
  generateBookDetailsWithAI,
  getAIStatus,
  sanitizeGeminiHistory,
  VALID_BOOK_CATEGORIES,
  VALID_INGREDIENT_IDS
} from '../lib/libraryAI.js';

const SAMPLE_BOOKS = [
  {
    id: 'book-1',
    kodeBuku: 'BK-FIK-001',
    title: 'Bumi',
    subtitle: 'Kronik Klan Bulan',
    author: 'Tere Liye',
    category: 'Bards Tales',
    jenjang: 'SMA',
    kelas: '10',
    jurusan: 'Semua Jurusan',
    shelf: 'Rak A2 • Fiksi Fantasi',
    availableStock: 0,
    totalStock: 4,
    rating: 4.9,
    pdfUrl: 'https://example.com/bumi.pdf',
    synopsis: 'Petualangan Raib, Seli, dan Ali menjelajahi dunia paralel Klan Bulan.'
  },
  {
    id: 'book-4',
    kodeBuku: 'BK-IPA-004',
    title: 'Fisika Kuantum & Relativitas',
    subtitle: 'Hukum Gaya Kosmis',
    author: 'Dr. Hendrawan',
    category: 'Alchemy',
    jenjang: 'SMA',
    kelas: '10',
    jurusan: 'Semua Jurusan',
    shelf: 'Rak B1 • Sains & Fisika',
    availableStock: 8,
    totalStock: 10,
    rating: 4.7,
    pdfUrl: null,
    synopsis: 'Membahas hukum gerak Newton dan relativitas ruang-waktu Einstein.'
  },
  {
    id: 'book-6',
    kodeBuku: 'BK-TKJ-006',
    title: 'Algoritma & Struktur Data Modern',
    subtitle: 'Rune Logika Artificer',
    author: 'Ir. Faisal Akbar',
    category: 'Artificers Craft',
    jenjang: 'SMK',
    kelas: '11',
    jurusan: 'TKJ',
    shelf: 'Rak C3 • Informatika',
    availableStock: 2,
    totalStock: 5,
    rating: 4.8,
    pdfUrl: 'https://example.com/algoritma.pdf',
    synopsis: 'Berpikir komputasional, Big-O, dan arsitektur kode bersih.'
  }
];

const SAMPLE_LOANS = [
  {
    id: 'loan-1',
    bookId: 'book-4',
    bookTitle: 'Fisika Kuantum & Relativitas',
    requesterName: 'Bpk. Hendra Wijaya',
    requesterRole: 'guru',
    className: 'SMK Kelas 10 TKJ 1',
    quantity: 5,
    durationDays: 14,
    status: 'pending'
  },
  {
    id: 'loan-2',
    bookId: 'book-1',
    bookTitle: 'Bumi',
    requesterName: 'Arya Pendragon',
    requesterRole: 'siswa',
    className: 'SMK Kelas 10 TKJ 1',
    quantity: 1,
    durationDays: 7,
    status: 'pending'
  },
  {
    id: 'loan-3',
    bookId: 'book-1',
    bookTitle: 'Bumi',
    requesterName: 'Siti Rahma',
    requesterRole: 'siswa',
    quantity: 2,
    status: 'approved'
  }
];

const SAMPLE_QUESTS = [
  {
    id: 'quest-1',
    title: 'Transmutasi Sains',
    desc: 'Pinjam minimal 1 buku sains.',
    xpReward: 150,
    progress: 0,
    target: 1,
    claimed: false
  }
];

test('getAIStatus defaults to local mode cleanly when VITE_GEMINI_API_KEY is unset', () => {
  const status = getAIStatus();
  assert.equal(status.model, GEMINI_MODEL);
  assert.equal(status.mode, status.hasApiKey ? 'gemini' : 'local');
});

test('buildLibraryContextSnapshot injects live books, loans, quests, and digitalPages', () => {
  const snapshot = buildLibraryContextSnapshot({
    books: SAMPLE_BOOKS,
    loans: SAMPLE_LOANS,
    quests: SAMPLE_QUESTS,
    activeBook: SAMPLE_BOOKS[0],
    userRole: 'siswa'
  });

  assert.equal(snapshot.stats.totalBooks, 3);
  assert.equal(snapshot.stats.zeroStockBooks, 1);
  assert.equal(snapshot.stats.lowStockBooks, 1);
  assert.equal(snapshot.stats.pendingLoansCount, 2);
  assert.equal(snapshot.digitalPages.bookTitle, 'Bumi');
  assert.ok(snapshot.digitalPages.activeChapterContent.includes('Raib'));
});

test('Archivist Oracle Smart Fallback audits zero/low stock and most borrowed books', async () => {
  const res = await askArchivistOracle({
    message: 'Cek buku yang stok fisiknya habis atau menipis',
    context: { books: SAMPLE_BOOKS, loans: SAMPLE_LOANS, quests: SAMPLE_QUESTS }
  });

  assert.equal(res.mode, 'local');
  assert.ok(res.text.includes('Bumi'), 'Should flag zero-stock book Bumi');
  assert.ok(res.text.includes('Algoritma & Struktur Data Modern'), 'Should flag low-stock book (<=2)');
  assert.ok(res.recommendedBooks.length >= 2);
});

test('Archivist Oracle Smart Fallback summarizes pending loans with feasibility checks', async () => {
  const res = await askArchivistOracle({
    message: 'Rangkum antrean peminjaman yang butuh persetujuan',
    context: { books: SAMPLE_BOOKS, loans: SAMPLE_LOANS }
  });

  assert.equal(res.mode, 'local');
  assert.ok(res.text.includes('2 Permintaan Pending'));
  assert.ok(res.text.includes('Bpk. Hendra Wijaya'));
  assert.ok(res.text.includes('Siap Disetujui'));
  assert.ok(res.text.includes('Stok Kurang'));
});

test('Astral Librarian answers book availability, shelf location, and digital alternative when out of stock', async () => {
  const res = await askAstralLibrarian({
    message: 'Apakah buku Bumi masih ada di rak?',
    role: 'siswa',
    context: { books: SAMPLE_BOOKS, loans: SAMPLE_LOANS, quests: SAMPLE_QUESTS }
  });

  assert.equal(res.mode, 'local');
  assert.ok(res.text.includes('Bumi'));
  assert.ok(res.text.includes('Rak A2'));
  assert.ok(res.text.toLowerCase().includes('digital'));
  assert.equal(res.recommendedBooks[0].id, 'book-1');
});

test('Astral Librarian finds high-stock class books for Guru requests', async () => {
  const res = await askAstralLibrarian({
    message: 'Carikan buku sains yang stoknya minimal 3 eksemplar untuk kelas X',
    role: 'guru',
    context: { books: SAMPLE_BOOKS, loans: SAMPLE_LOANS }
  });

  assert.equal(res.mode, 'local');
  assert.ok(res.text.includes('Fisika Kuantum & Relativitas'));
  assert.ok(res.recommendedBooks.some((b) => b.id === 'book-4'));
  assert.ok(res.recommendedBooks.every((b) => b.availableStock >= 3));
});

test('Astral Librarian E-Grimoire Companion summarizes chapter, explains terms, and builds quiz', async () => {
  const activeBook = SAMPLE_BOOKS[2]; // book-6 (Algoritma & Struktur Data Modern)
  const chapter = {
    chapterNumber: 1,
    title: 'Bab I: Rune Logika & Esensi Berpikir Komputasional',
    content:
      'Algoritma adalah urutan langkah logis tak ambigu untuk memecahkan persoalan.\n\nKompleksitas waktu Big-O mengajarkan kita efisiensi energi komputasi antara O(N log N) dan O(N²).'
  };

  const summary = await askAstralLibrarian({
    message: 'Ringkas bab yang sedang kubaca ini',
    role: 'siswa',
    context: { books: SAMPLE_BOOKS, activeBook, activeChapter: chapter, digitalPages: [chapter] }
  });
  assert.ok(summary.text.includes('Ringkasan'));
  assert.ok(summary.text.includes('Algoritma'));

  const terms = await askAstralLibrarian({
    message: 'Jelaskan istilah sulit di bab ini',
    role: 'siswa',
    context: { books: SAMPLE_BOOKS, activeBook, activeChapter: chapter, digitalPages: [chapter] }
  });
  assert.ok(terms.text.includes('Big-O'));

  const quiz = await askAstralLibrarian({
    message: 'Buatkan kuis pemahaman singkat dari bab ini',
    role: 'siswa',
    context: { books: SAMPLE_BOOKS, activeBook, activeChapter: chapter, digitalPages: [chapter] }
  });
  assert.ok(quiz.text.includes('Kuis Pemahaman'));
  assert.ok(quiz.text.includes('1.'));
  assert.ok(quiz.text.includes('3.'));
});

test('Astral Librarian guides Guest visitors on borrowing rules and popular books', async () => {
  const res = await askAstralLibrarian({
    message: 'Bagaimana cara meminjam buku di sini?',
    role: 'tamu',
    context: { books: SAMPLE_BOOKS, loans: SAMPLE_LOANS }
  });

  assert.equal(res.mode, 'local');
  assert.ok(res.text.includes('Jam Operasional'));
  assert.ok(res.text.includes('Mode Tamu'));
  assert.ok(res.recommendedBooks.length > 0);
});

test('generateBookDetailsWithAI auto-generates fantasy subtitle, synopsis, category, and alchemy ingredients', async () => {
  const generated = await generateBookDetailsWithAI({
    title: 'Sejarah Nusantara',
    author: 'Prof. Arjuna',
    jenjang: 'SMA',
    kelas: '11'
  });

  assert.equal(generated.category, 'Ancient Lore');
  assert.ok(VALID_BOOK_CATEGORIES.includes(generated.category));
  assert.ok(generated.subtitle.includes('Sejarah Nusantara'));
  assert.ok(generated.synopsis.includes('Sejarah Nusantara'));
  assert.ok(Array.isArray(generated.ingredients) && generated.ingredients.length >= 2);
  generated.ingredients.forEach((id) => assert.ok(VALID_INGREDIENT_IDS.includes(id)));
});

test('sanitizeGeminiHistory strips leading model welcome and guarantees strict user/model alternation', () => {
  // Reproduces the exact bug where [model(welcome), user(msg)] + prompt caused HTTP 400
  const contents1 = sanitizeGeminiHistory(
    [
      { role: 'assistant', content: 'Selamat datang di Astral Librarian!' },
      { role: 'user', content: 'Halo' }
    ],
    'DATA JSON...\nPERTANYAAN:\nHalo',
    'Halo'
  );
  assert.equal(contents1.length, 1);
  assert.equal(contents1[0].role, 'user');

  // Multi-turn history with leading welcome message
  const contents2 = sanitizeGeminiHistory(
    [
      { role: 'assistant', content: 'Selamat datang!' },
      { role: 'user', content: 'Ada buku Bumi?' },
      { role: 'assistant', content: 'Ada di Rak A2.' },
      { role: 'user', content: 'Bisa baca digital?' }
    ],
    'ENRICHED_PROMPT: Bisa baca digital?',
    'Bisa baca digital?'
  );
  assert.deepEqual(
    contents2.map((c) => c.role),
    ['user', 'model', 'user']
  );
  assert.equal(contents2[2].parts[0].text, 'ENRICHED_PROMPT: Bisa baca digital?');
});
