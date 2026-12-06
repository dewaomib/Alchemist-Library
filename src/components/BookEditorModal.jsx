import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { api } from '../lib/apiClient';
import {
  JENIS_BUKU_OPTIONS,
  JENJANG_OPTIONS,
  KELAS_BY_JENJANG,
  SMK_JURUSAN_OPTIONS
} from '../utils/libraryUtils';
import {
  readFileAsDataUrl,
  validateSchoolImageFile
} from '../utils/schoolSettingsUtils';
import { inferBookCategory } from '../utils/sibiBookUtils';
import { generateBookDetailsWithAI } from '../lib/libraryAI';

const ALCHEMY_INGREDIENT_OPTIONS = [
  { id: 'shadow', label: '☽ Shadow Mist', tag: 'Misteri' },
  { id: 'spark', label: '☉ Solar Spark', tag: 'Sains' },
  { id: 'wind', label: '🜁 Zephyr Wind', tag: 'Petualangan' },
  { id: 'wisdom', label: '🜃 Ancient Wisdom', tag: 'Sejarah' },
  { id: 'ember', label: '🜂 Phoenix Ember', tag: 'Inspirasi' },
  { id: 'craft', label: '✧ Artificer Rune', tag: 'Logika/Tekno' }
];

const CATEGORY_OPTIONS = [
  { id: 'Alchemy', label: 'Alchemy (Sains & Matematika)' },
  { id: 'Artificers Craft', label: "Artificer's Craft (Teknologi, Koding & Vokasi)" },
  { id: 'Ancient Lore', label: 'Ancient Lore (Sejarah, IPS & Pancasila)' },
  { id: 'Bards Tales', label: "Bard's Tales (Bahasa, Fiksi & Sastra)" },
  { id: 'Philosophy', label: 'Philosophy (Agama, Budi Pekerti & Ekonomi)' }
];

function buildInitialState(editingBook = null) {
  if (editingBook) {
    const hasPdf = Boolean(editingBook.pdfUrl || editingBook.link_pdf);
    const totalStock = Number(editingBook.totalStock ?? editingBook.total_stok ?? 0);
    const collectionMode =
      hasPdf && totalStock === 0
        ? 'ebook_only'
        : hasPdf
          ? 'hybrid'
          : 'physical_only';

    return {
      kodeBuku: editingBook.kodeBuku || editingBook.kode_buku || '',
      title: editingBook.title || editingBook.judul || '',
      subtitle: editingBook.subtitle || '',
      author: editingBook.author || editingBook.penulis || '',
      publisher: editingBook.publisher || editingBook.penerbit || '',
      publicationYear: Number(editingBook.publicationYear || editingBook.tahun_terbit) || 2024,
      isbn: editingBook.isbn || '',
      jenjang: editingBook.jenjang || 'SMK',
      kelas: editingBook.kelas || '10',
      jurusan: editingBook.jurusan || 'Semua Jurusan',
      jenisBuku: editingBook.jenisBuku || editingBook.jenis_buku || 'Buku Paket Wajib',
      category: editingBook.category || 'Alchemy',
      ingredients:
        Array.isArray(editingBook.ingredients) && editingBook.ingredients.length > 0
          ? editingBook.ingredients
          : ['spark', 'craft'],
      collectionMode,
      totalStock,
      availableStock: Number(editingBook.availableStock ?? editingBook.stok_fisik ?? totalStock),
      shelf: editingBook.shelf || 'Rak Utama',
      pages: Number(editingBook.pages) || 240,
      coverUrl: editingBook.coverUrl || editingBook.link_cover || '',
      pdfUrl: editingBook.pdfUrl || editingBook.link_pdf || '',
      synopsis: editingBook.synopsis || ''
    };
  }

  return {
    kodeBuku: '',
    title: '',
    subtitle: '',
    author: '',
    publisher: '',
    publicationYear: new Date().getFullYear(),
    isbn: '',
    jenjang: 'SMK',
    kelas: '10',
    jurusan: 'TKJ',
    jenisBuku: 'Buku Paket Wajib',
    category: 'Artificers Craft',
    ingredients: ['spark', 'craft'],
    collectionMode: 'hybrid', // 'hybrid' | 'ebook_only' | 'physical_only'
    totalStock: 10,
    availableStock: 10,
    shelf: 'Rak SMK Kelas 10',
    pages: 240,
    coverUrl: '',
    pdfUrl: '',
    synopsis: ''
  };
}

export default function BookEditorModal({
  isOpen,
  editingBook = null,
  onClose,
  onSaved
}) {
  const [form, setForm] = useState(() => buildInitialState(editingBook));
  const [isbnLookupQuery, setIsbnLookupQuery] = useState('');
  const [isLookingUpIsbn, setIsLookingUpIsbn] = useState(false);
  const [isbnNotice, setIsbnNotice] = useState('');
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const coverFileRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setForm(buildInitialState(editingBook));
      setIsbnLookupQuery(editingBook?.isbn || '');
      setIsbnNotice('');
      setAiNotice('');
      setErrorMsg('');
    }
  }, [isOpen, editingBook]);

  if (!isOpen) return null;

  const isEditing = Boolean(editingBook?.id);
  const kelasOptions = KELAS_BY_JENJANG[form.jenjang] || ['10', '11', '12'];

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrorMsg('');
  };

  const handleModeChange = (nextMode) => {
    setForm((prev) => {
      if (nextMode === 'ebook_only') {
        return {
          ...prev,
          collectionMode: nextMode,
          totalStock: 0,
          availableStock: 0,
          shelf:
            !prev.shelf || prev.shelf.startsWith('Rak ')
              ? `E-Book Digital • ${prev.jenjang} Kls ${prev.kelas}`
              : prev.shelf
        };
      }
      return {
        ...prev,
        collectionMode: nextMode,
        totalStock: prev.totalStock === 0 ? 5 : prev.totalStock,
        availableStock: prev.availableStock === 0 && prev.totalStock === 0 ? 5 : prev.availableStock
      };
    });
  };

  const toggleIngredient = (ingId) => {
    setForm((prev) => {
      const current = Array.isArray(prev.ingredients) ? prev.ingredients : [];
      if (current.includes(ingId)) {
        return {
          ...prev,
          ingredients: current.length > 1 ? current.filter((x) => x !== ingId) : current
        };
      }
      if (current.length >= 3) {
        return { ...prev, ingredients: [...current.slice(1), ingId] };
      }
      return { ...prev, ingredients: [...current, ingId] };
    });
  };

  const handleGenerateDetailsWithAI = async () => {
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      setErrorMsg('Ketik Judul Buku terlebih dahulu sebelum klik "Generate Detail via AI".');
      return;
    }
    setIsGeneratingAI(true);
    setErrorMsg('');
    setAiNotice('');
    try {
      const generated = await generateBookDetailsWithAI({
        title: cleanTitle,
        author: form.author.trim(),
        jenjang: form.jenjang,
        kelas: form.kelas,
        jenisBuku: form.jenisBuku
      });
      setForm((prev) => ({
        ...prev,
        subtitle: generated.subtitle || prev.subtitle,
        synopsis: generated.synopsis || prev.synopsis,
        category: generated.category || prev.category,
        ingredients:
          Array.isArray(generated.ingredients) && generated.ingredients.length > 0
            ? generated.ingredients
            : prev.ingredients
      }));
      setAiNotice(
        `✨ Detail grimoire otomatis diisi (${
          generated.mode === 'gemini' ? 'Gemini 2.5 Flash' : 'Local Library Engine'
        }): Subtitle, Kategori (${generated.category}), Sinopsis & Esensi Alkimia!`
      );
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menjalankan Generate Detail via AI.');
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleIsbnLookup = async () => {
    const clean = isbnLookupQuery.trim();
    if (!clean) {
      setErrorMsg('Masukkan atau pindai nomor ISBN terlebih dahulu.');
      return;
    }
    setIsLookingUpIsbn(true);
    setErrorMsg('');
    setIsbnNotice('');
    try {
      const res = await api.lookupBookByIsbn(clean);
      const found = res?.book;
      if (found) {
        setForm((prev) => ({
          ...prev,
          title: found.title || prev.title,
          author: found.author || prev.author,
          publisher: found.publisher || prev.publisher,
          publicationYear: found.publicationYear || prev.publicationYear,
          isbn: found.isbn || clean,
          pages: found.pages || prev.pages,
          coverUrl: found.coverUrl || prev.coverUrl,
          synopsis: found.synopsis || prev.synopsis,
          category: found.title ? inferBookCategory(found.title) : prev.category
        }));
        setIsbnNotice(
          `Metadata buku "${found.title}" berhasil ditemukan dari ${res.source}! Silakan periksa & lengkapi atribut kelas/stok.`
        );
      }
    } catch (err) {
      setErrorMsg(err?.message || 'ISBN tidak ditemukan. Silakan isi data buku secara manual.');
    } finally {
      setIsLookingUpIsbn(false);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateSchoolImageFile(file);
    if (!check.valid) {
      setErrorMsg(check.error);
      if (coverFileRef.current) coverFileRef.current.value = '';
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setField('coverUrl', dataUrl);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal membaca gambar sampul.');
    } finally {
      if (coverFileRef.current) coverFileRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanTitle = form.title.trim();
    const cleanAuthor = form.author.trim();
    if (!cleanTitle || !cleanAuthor) {
      setErrorMsg('Judul buku dan nama penulis wajib diisi.');
      return;
    }

    if (form.collectionMode === 'ebook_only' && !form.pdfUrl.trim()) {
      setErrorMsg(
        'Untuk koleksi Khusus E-Book Digital, wajib menyertakan tautan PDF (Google Drive / SIBI / URL PDF).'
      );
      return;
    }

    const totalStock =
      form.collectionMode === 'ebook_only' ? 0 : Math.max(0, Number(form.totalStock) || 0);
    const availableStock =
      form.collectionMode === 'ebook_only'
        ? 0
        : isEditing
          ? Math.max(0, Math.min(totalStock, Number(form.availableStock) || 0))
          : totalStock;

    const kodeBuku =
      form.kodeBuku.trim().toUpperCase() ||
      `${form.collectionMode === 'ebook_only' ? 'EBK' : 'BK'}-${form.jenjang}-${Date.now()
        .toString()
        .slice(-5)}`;

    const payload = {
      kode_buku: kodeBuku,
      judul: cleanTitle,
      subtitle: form.subtitle.trim() || null,
      penulis: cleanAuthor,
      penerbit: form.publisher.trim() || '-',
      tahun_terbit: Number(form.publicationYear) || 2024,
      isbn: form.isbn.trim() || null,
      jenjang: form.jenjang,
      kelas: form.kelas,
      jurusan: form.jenjang === 'SMK' ? form.jurusan : 'Semua Jurusan',
      jenis_buku: form.jenisBuku,
      category: form.category,
      ingredients: form.ingredients,
      total_stok: totalStock,
      stok_fisik: availableStock,
      shelf:
        form.shelf.trim() ||
        (totalStock === 0 ? `E-Book Digital • ${form.jenjang}` : `Rak ${form.jenjang}`),
      pages: Number(form.pages) || 240,
      link_cover: form.coverUrl.trim() || null,
      link_pdf: form.collectionMode === 'physical_only' ? null : form.pdfUrl.trim() || null,
      synopsis:
        form.synopsis.trim() ||
        `${cleanTitle} oleh ${cleanAuthor} (${form.jenjang} Kelas ${form.kelas}).`
    };

    setIsSaving(true);
    setErrorMsg('');
    try {
      const res = isEditing
        ? await api.updateBook(editingBook.id, payload)
        : await api.createBook(payload);
      if (res?.book) {
        onSaved?.(
          {
            ...res.book,
            subtitle: form.subtitle.trim() || res.book.subtitle,
            ingredients:
              Array.isArray(form.ingredients) && form.ingredients.length > 0
                ? form.ingredients
                : res.book.ingredients
          },
          isEditing
        );
      }
      onClose?.();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan data buku ke PostgreSQL.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit Buku & E-Book' : 'Tambah Buku & E-Book Baru'}
      className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        className="w-full max-w-3xl rounded-2xl border p-6 sm:p-7 space-y-5 relative shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: 'var(--theme-border-strong)'
        }}
      >
        <button
          type="button"
          onClick={() => !isSaving && onClose?.()}
          aria-label="Tutup"
          className="absolute top-4 right-4 p-2 rounded-full bg-black/30 border border-white/10 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* HEADER */}
        <div className="pr-8">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-cinzel tracking-widest uppercase text-[#D4AF37]">
            <BookOpen className="w-4 h-4" />
            <span>{isEditing ? 'EDIT KOLEKSI PUSTAKA' : 'TAMBAH KOLEKSI BARU'}</span>
          </div>
          <h3 className="font-cinzel text-xl font-bold text-[#F4E8C1] mt-0.5">
            {isEditing
              ? `Edit Buku / E-Book: ${editingBook.title}`
              : 'Tambah Buku Fisik & E-Book Digital Baru'}
          </h3>
        </div>

        {/* BAR AUTO-FILL ISBN */}
        <div className="p-3.5 rounded-xl bg-black/25 border border-[#D4AF37]/25 space-y-2">
          <label className="block text-[11px] font-cinzel text-[#D4AF37]">
            AUTO-FILL OTOMATIS DARI BARCODE / NOMOR ISBN (OPSIONAL — HEMAT WAKTU KETIK):
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={isbnLookupQuery}
                onChange={(e) => {
                  setIsbnLookupQuery(e.target.value);
                  setField('isbn', e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleIsbnLookup();
                  }
                }}
                placeholder="Scan atau ketik ISBN-13 (contoh: 9786020301129)"
                className="w-full pl-8 pr-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>
            <button
              type="button"
              disabled={isLookingUpIsbn}
              onClick={handleIsbnLookup}
              className="px-4 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37]/20 text-[#F4E8C1] border border-[#D4AF37]/50 hover:bg-[#D4AF37]/30 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
            >
              {isLookingUpIsbn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
              )}
              <span>{isLookingUpIsbn ? 'Mencari ISBN...' : 'Cari & Isi Otomatis'}</span>
            </button>
          </div>
          {isbnNotice && (
            <p className="text-[11px] text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{isbnNotice}</span>
            </p>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* PILIHAN TIPE KOLEKSI */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-cinzel text-[#D4AF37]">
              TIPE KOLEKSI BUKU:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: 'hybrid',
                  label: 'Buku Fisik + E-Book PDF',
                  desc: 'Ada stok rak & bisa dibaca Flipbook 3D'
                },
                {
                  id: 'ebook_only',
                  label: 'Khusus E-Book Digital',
                  desc: 'Stok fisik = 0, khusus baca online'
                },
                {
                  id: 'physical_only',
                  label: 'Khusus Buku Fisik',
                  desc: 'Peminjaman rak cetak tanpa file PDF'
                }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleModeChange(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    form.collectionMode === opt.id
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37] shadow'
                      : 'bg-black/25 border-white/10 hover:border-[#D4AF37]/40'
                  }`}
                >
                  <span className="font-cinzel font-bold text-xs text-[#F4E8C1] block">
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-[#A89F91] block mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* FORM FIELDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                KODE BUKU (UNIK):
              </label>
              <input
                type="text"
                value={form.kodeBuku}
                onChange={(e) => setField('kodeBuku', e.target.value)}
                placeholder="Otomatis jika kosong"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-cinzel text-[#D4AF37]">
                  JUDUL BUKU / E-BOOK *:
                </label>
                <button
                  type="button"
                  disabled={isGeneratingAI}
                  onClick={handleGenerateDetailsWithAI}
                  className="px-2.5 py-1 rounded-lg text-[10px] font-cinzel font-bold bg-purple-500/20 text-purple-200 border border-purple-500/45 hover:bg-purple-500/30 transition-all inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  title="Otomatis isi Subtitle bertema fantasy, Sinopsis, Kategori, dan Esensi Alkimia berdasarkan Judul Buku"
                >
                  {isGeneratingAI ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3 text-[#D4AF37]" />
                  )}
                  <span>{isGeneratingAI ? 'Meracik Detail...' : 'Generate Detail via AI'}</span>
                </button>
              </div>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
                placeholder="Contoh: Sejarah Nusantara atau Informatika SMK Kelas X"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                PENULIS *:
              </label>
              <input
                type="text"
                required
                value={form.author}
                onChange={(e) => setField('author', e.target.value)}
                placeholder="Nama Penulis / Tim"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-[11px] font-cinzel text-purple-300 mb-1">
                SUBTITLE GRIMOIRE (FANTASY / TAGLINE — OTOMATIS BISA DIISI AI):
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setField('subtitle', e.target.value)}
                placeholder="Contoh: Kronik Agung Peradaban & Gulungan Memori • Sejarah Nusantara"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-purple-500/35 text-[#F4E8C1]"
              />
              {aiNotice && (
                <p className="text-[11px] text-emerald-400 mt-1.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{aiNotice}</span>
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-emerald-400 mb-1">
                JENJANG:
              </label>
              <select
                value={form.jenjang}
                onChange={(e) => {
                  const nextJ = e.target.value;
                  const nextK = (KELAS_BY_JENJANG[nextJ] || ['Semua'])[0];
                  setForm((prev) => ({
                    ...prev,
                    jenjang: nextJ,
                    kelas: nextK,
                    jurusan: nextJ === 'SMK' ? 'TKJ' : 'Semua Jurusan'
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-emerald-500/35 text-[#F4E8C1]"
              >
                {JENJANG_OPTIONS.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-emerald-400 mb-1">
                KELAS:
              </label>
              <select
                value={form.kelas}
                onChange={(e) => setField('kelas', e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-emerald-500/35 text-[#F4E8C1]"
              >
                {kelasOptions.map((k) => (
                  <option key={k} value={k}>
                    {k === 'Semua' ? 'Semua Kelas' : `Kelas ${k}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-amber-300 mb-1">
                JURUSAN (SMK):
              </label>
              <select
                value={form.jenjang === 'SMK' ? form.jurusan : 'Semua Jurusan'}
                disabled={form.jenjang !== 'SMK'}
                onChange={(e) => setField('jurusan', e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-amber-500/35 text-[#F4E8C1] disabled:opacity-50"
              >
                {form.jenjang === 'SMK' ? (
                  SMK_JURUSAN_OPTIONS.map((jur) => (
                    <option key={jur} value={jur}>
                      {jur}
                    </option>
                  ))
                ) : (
                  <option value="Semua Jurusan">Semua Jurusan</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-purple-300 mb-1">
                JENIS BUKU:
              </label>
              <select
                value={form.jenisBuku}
                onChange={(e) => setField('jenisBuku', e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-purple-500/35 text-[#F4E8C1]"
              >
                {JENIS_BUKU_OPTIONS.map((jb) => (
                  <option key={jb} value={jb}>
                    {jb}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                PENERBIT:
              </label>
              <input
                type="text"
                value={form.publisher}
                onChange={(e) => setField('publisher', e.target.value)}
                placeholder="Kemendikdasmen / Erlangga"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                TAHUN TERBIT:
              </label>
              <input
                type="number"
                value={form.publicationYear}
                onChange={(e) => setField('publicationYear', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                KATEGORI PUSTAKA:
              </label>
              <select
                value={form.category}
                onChange={(e) => setField('category', e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                LOKASI RAK:
              </label>
              <input
                type="text"
                value={form.shelf}
                onChange={(e) => setField('shelf', e.target.value)}
                placeholder="Rak A1 / E-Book Digital"
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            {form.collectionMode !== 'ebook_only' && (
              <>
                <div>
                  <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                    TOTAL STOK FISIK:
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.totalStock}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setForm((prev) => ({
                        ...prev,
                        totalStock: val,
                        availableStock: isEditing ? Math.min(prev.availableStock, val) : val
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                  />
                </div>

                {isEditing && (
                  <div>
                    <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                      STOK TERSEDIA DI RAK:
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={form.totalStock}
                      value={form.availableStock}
                      onChange={(e) =>
                        setField(
                          'availableStock',
                          Math.max(0, Math.min(form.totalStock, Number(e.target.value) || 0))
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                    />
                  </div>
                )}
              </>
            )}

            {/* LINK PDF E-BOOK */}
            {form.collectionMode !== 'physical_only' && (
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="flex items-center gap-1.5 text-[11px] font-cinzel text-purple-300 mb-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    LINK PDF E-BOOK{' '}
                    {form.collectionMode === 'ebook_only' ? '(WAJIB)' : '(OPSIONAL)'}:
                  </span>
                </label>
                <input
                  type="url"
                  required={form.collectionMode === 'ebook_only'}
                  value={form.pdfUrl}
                  onChange={(e) => setField('pdfUrl', e.target.value)}
                  placeholder="Link PDF Google Drive (Publik), SIBI Kemendikdasmen, atau URL .pdf langsung"
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-purple-500/40 text-[#F4E8C1]"
                />
                <p className="text-[10px] text-[#A89F91] mt-1">
                  Tautan Google Drive dan SIBI Kemendikdasmen otomatis dikonversi agar tampil lancar di <strong>3D Flipbook Reader</strong>.
                </p>
              </div>
            )}

            {/* COVER BUKU: UPLOAD GAMBAR ATAU LINK URL */}
            <div className="sm:col-span-2 lg:col-span-4 p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2.5">
              <label className="block text-[11px] font-cinzel text-[#D4AF37]">
                SAMPUL / COVER BUKU (UPLOAD GAMBAR PNG/JPG/WEBP MAKS. 2MB ATAU TEMPEL URL):
              </label>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="w-16 h-22 min-h-[84px] rounded-xl bg-slate-900 border border-[#D4AF37]/30 flex items-center justify-center overflow-hidden shrink-0">
                  {form.coverUrl ? (
                    <img
                      src={form.coverUrl}
                      alt="Preview Cover"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-[#A89F91]/60" />
                  )}
                </div>
                <div className="flex-1 w-full space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={coverFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleCoverUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => coverFileRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#D4AF37]/15 text-[#F4E8C1] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Upload Cover</span>
                    </button>
                    {form.coverUrl && (
                      <button
                        type="button"
                        onClick={() => setField('coverUrl', '')}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Cover</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={form.coverUrl.startsWith('data:') ? '[Gambar Cover Terunggah]' : form.coverUrl}
                    onChange={(e) => {
                      if (!e.target.value.startsWith('[Gambar')) {
                        setField('coverUrl', e.target.value);
                      }
                    }}
                    placeholder="Atau tempel URL gambar cover (https://...)"
                    className="w-full px-3 py-1.5 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/25 text-[#F4E8C1]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* ESENSI ALKIMIA (ALCHEMICAL MIXER TAGS — AUTO-FILLED BY AI) */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-cinzel text-[#D4AF37]">
              ESENSI ALKIMIA (1–3 BAHAN UNTUK ALCHEMICAL MIXER):
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALCHEMY_INGREDIENT_OPTIONS.map((ing) => {
                const selected = (form.ingredients || []).includes(ing.id);
                return (
                  <button
                    key={ing.id}
                    type="button"
                    onClick={() => toggleIngredient(ing.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#D4AF37]/20 text-[#F4E8C1] border-[#D4AF37] shadow-sm'
                        : 'bg-black/25 text-[#A89F91] border-white/10 hover:border-[#D4AF37]/40'
                    }`}
                  >
                    {ing.label}{' '}
                    <span className="text-[9px] opacity-75">({ing.tag})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SINOPSIS */}
          <div>
            <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
              SINOPSIS / DESKRIPSI SINGKAT:
            </label>
            <textarea
              rows={2}
              value={form.synopsis}
              onChange={(e) => setField('synopsis', e.target.value)}
              placeholder="Ringkasan materi, bab utama, atau kompetensi buku..."
              className="w-full p-3 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-2 shadow-lg disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {isSaving
                  ? 'Menyimpan...'
                  : isEditing
                    ? 'Simpan Perubahan Buku'
                    : 'Simpan Buku / E-Book ke Database'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
