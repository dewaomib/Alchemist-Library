import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Database,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { api } from '../lib/apiClient';
import {
  JENIS_BUKU_OPTIONS,
  JENJANG_OPTIONS,
  KELAS_BY_JENJANG,
  SMK_JURUSAN_OPTIONS
} from '../utils/libraryUtils';
import { parseBatchPdfUrls, SIBI_SOURCES } from '../utils/sibiBookUtils';

export default function SibiEbookImporterView({
  onImportBooks,
  onOpenPdfViewer,
  isImporting = false
}) {
  const [activeTab, setActiveTab] = useState('sibi'); // 'sibi' | 'batch_url'

  // =========================================================================
  // TAB 1: KATALOG RESMI SIBI KEMENDIKDASMEN (LIVE API)
  // =========================================================================
  const [source, setSource] = useState('merdeka');
  const [jenjang, setJenjang] = useState('SMK');
  const [kelas, setKelas] = useState('ALL');
  const [bookType, setBookType] = useState('buku_siswa'); // 'ALL' | 'buku_siswa' | 'buku_guru'
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const [offset, setOffset] = useState(0);

  // Import mode: Pure Digital (stok = 0) vs Digital + Fisik Sekolah
  const [stockMode, setStockMode] = useState('digital_only'); // 'digital_only' | 'with_physical'
  const [physicalStockQty, setPhysicalStockQty] = useState(15);

  const [catalogItems, setCatalogItems] = useState([]);
  const [totalSize, setTotalSize] = useState(0);
  const [isLoadingSibi, setIsLoadingSibi] = useState(false);
  const [sibiError, setSibiError] = useState('');
  const [selectedMap, setSelectedMap] = useState({});
  const [importFeedback, setImportFeedback] = useState('');
  const [isSavingSibi, setIsSavingSibi] = useState(false);

  // =========================================================================
  // TAB 2: TEMPEL BANYAK LINK PDF / GOOGLE DRIVE SEKALIGUS (BATCH URL PASTE)
  // =========================================================================
  const [batchText, setBatchText] = useState('');
  const [batchDefaults, setBatchDefaults] = useState({
    jenjang: 'SMK',
    kelas: '10',
    jurusan: 'Semua Jurusan',
    jenisBuku: 'Buku Paket Wajib',
    defaultStock: 0,
    publisher: 'Pustaka Digital Sekolah'
  });
  const [parsedBatchRows, setParsedBatchRows] = useState([]);
  const [batchFeedback, setBatchFeedback] = useState('');
  const [isSavingBatch, setIsSavingBatch] = useState(false);

  const effectiveDefaultStock =
    stockMode === 'with_physical' ? Math.max(1, Number(physicalStockQty) || 1) : 0;

  const fetchSibiCatalog = useCallback(async () => {
    setIsLoadingSibi(true);
    setSibiError('');
    try {
      const res = await api.searchSibiCatalog({
        source,
        jenjang: source === 'nonteks' ? 'ALL' : jenjang,
        kelas: source === 'nonteks' ? 'ALL' : kelas,
        bookType: source === 'nonteks' ? 'ALL' : bookType,
        q: searchQuery,
        limit,
        offset,
        defaultStock: effectiveDefaultStock
      });
      setCatalogItems(res?.items || []);
      setTotalSize(Number(res?.totalSize || 0));
    } catch (err) {
      setSibiError(
        err?.message || 'Gagal memuat katalog SIBI Kemendikdasmen. Coba muat ulang.'
      );
      setCatalogItems([]);
    } finally {
      setIsLoadingSibi(false);
    }
  }, [source, jenjang, kelas, bookType, searchQuery, limit, offset, effectiveDefaultStock]);

  useEffect(() => {
    if (activeTab === 'sibi') {
      fetchSibiCatalog();
    }
  }, [activeTab, fetchSibiCatalog]);

  const handleApplySearch = (e) => {
    e.preventDefault();
    setOffset(0);
    setSearchQuery(searchInput.trim());
  };

  const applyQuickPreset = (preset) => {
    setOffset(0);
    setSearchInput('');
    setSearchQuery('');
    setImportFeedback('');
    if (preset === 'smp') {
      setSource('merdeka');
      setJenjang('SMP');
      setKelas('ALL');
      setBookType('buku_siswa');
    } else if (preset === 'sma') {
      setSource('merdeka');
      setJenjang('SMA');
      setKelas('ALL');
      setBookType('buku_siswa');
    } else if (preset === 'smk') {
      setSource('merdeka');
      setJenjang('SMK');
      setKelas('ALL');
      setBookType('buku_siswa');
    } else if (preset === 'nonteks') {
      setSource('nonteks');
      setJenjang('ALL');
      setKelas('ALL');
      setBookType('ALL');
    }
  };

  const toggleSelectItem = (item) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[item.kodeBuku]) delete next[item.kodeBuku];
      else next[item.kodeBuku] = item;
      return next;
    });
  };

  const selectableNewOnPage = useMemo(
    () => catalogItems.filter((item) => !item.alreadyInLibrary),
    [catalogItems]
  );

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const handleSelectAllNewOnPage = () => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      selectableNewOnPage.forEach((item) => {
        next[item.kodeBuku] = item;
      });
      return next;
    });
  };

  const handleClearSelected = () => setSelectedMap({});

  const handleImportSelectedSibi = async () => {
    if (selectedList.length === 0 || isSavingSibi) return;
    setIsSavingSibi(true);
    setSibiError('');
    setImportFeedback('');
    try {
      const payload = selectedList.map((item) => ({
        ...item,
        totalStock: effectiveDefaultStock,
        availableStock: effectiveDefaultStock,
        stok_fisik: effectiveDefaultStock,
        total_stok: effectiveDefaultStock
      }));
      await onImportBooks?.(payload, { skipExisting: true });
      setImportFeedback(
        `Berhasil mengimpor ${payload.length} e-book resmi Kemendikdasmen ke database perpustakaan! Semua buku langsung siap dibaca di 3D Flipbook Reader.`
      );
      setSelectedMap({});
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#10B981', '#D4AF37', '#38BDF8']
        });
      } catch {}
      await fetchSibiCatalog();
    } catch (err) {
      setSibiError(err?.message || 'Gagal menyimpan e-book Kemendikdasmen ke database.');
    } finally {
      setIsSavingSibi(false);
    }
  };

  // Batch URL handlers
  const handleParseBatchUrls = () => {
    setBatchFeedback('');
    const rows = parseBatchPdfUrls(batchText, batchDefaults);
    setParsedBatchRows(rows);
    if (rows.length === 0) {
      setBatchFeedback('Tempel minimal satu tautan PDF atau Google Drive terlebih dahulu.');
    }
  };

  const handleUpdateBatchRow = (idx, field, val) => {
    setParsedBatchRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: val, ...(field === 'title' ? { judul: val } : {}) } : row))
    );
  };

  const handleRemoveBatchRow = (idx) => {
    setParsedBatchRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const validBatchRows = useMemo(
    () => parsedBatchRows.filter((r) => r.isValid),
    [parsedBatchRows]
  );

  const handleSaveBatchUrls = async () => {
    if (validBatchRows.length === 0 || isSavingBatch) return;
    setIsSavingBatch(true);
    setBatchFeedback('');
    try {
      await onImportBooks?.(validBatchRows, { skipExisting: false });
      setBatchFeedback(
        `Berhasil menyimpan ${validBatchRows.length} e-book dari daftar tautan ke database!`
      );
      setBatchText('');
      setParsedBatchRows([]);
      try {
        confetti({
          particleCount: 70,
          spread: 65,
          origin: { y: 0.6 },
          colors: ['#10B981', '#D4AF37']
        });
      } catch {}
    } catch (err) {
      setBatchFeedback(err?.message || 'Gagal menyimpan daftar e-book.');
    } finally {
      setIsSavingBatch(false);
    }
  };

  const kelasOptionsForSibi =
    jenjang === 'SMP'
      ? ['7', '8', '9']
      : jenjang === 'SMA' || jenjang === 'SMK'
        ? ['10', '11', '12']
        : ['7', '8', '9', '10', '11', '12'];

  const batchKelasOptions = KELAS_BY_JENJANG[batchDefaults.jenjang] || ['10', '11', '12'];
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(totalSize / limit));

  return (
    <div className="space-y-6">
      {/* HEADER & MODE SWITCHER */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-cinzel tracking-widest uppercase text-emerald-400">
              <CloudDownload className="w-4 h-4" />
              <span>IMPORT CEPAT E-BOOK • SIBI KEMENDIKDASMEN &amp; BATCH URL</span>
            </div>
            <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#F4E8C1] mt-1">
              Ambil E-Book Resmi Kemendikdasmen Sekaligus (1-Klik)
            </h2>
            <p className="text-xs text-[#A89F91] mt-1 max-w-2xl leading-relaxed">
              Tarik langsung ratusan buku teks <strong>Kurikulum Merdeka</strong>,{' '}
              <strong>Buku Nonteks Literasi</strong>, dan <strong>K-13</strong> resmi dari portal{' '}
              <strong>SIBI Kemendikdasmen</strong> lengkap dengan sampul, penulis, ISBN, &amp; PDF siap baca di{' '}
              <strong>3D Flipbook Reader</strong> — tanpa perlu mengetik satu per satu.
            </p>
          </div>

          <div className="flex items-center gap-2 bg-black/40 p-1 rounded-xl border border-[#D4AF37]/25 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('sibi')}
              className={`px-3.5 py-2 rounded-lg font-cinzel font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'sibi'
                  ? 'bg-[#D4AF37] text-[#12100E] shadow'
                  : 'text-[#A89F91] hover:text-[#F4E8C1]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>1. Katalog SIBI Kemendikdasmen</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('batch_url')}
              className={`px-3.5 py-2 rounded-lg font-cinzel font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'batch_url'
                  ? 'bg-emerald-500 text-[#12100E] shadow'
                  : 'text-[#A89F91] hover:text-[#F4E8C1]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>2. Tempel Banyak Link PDF</span>
            </button>
          </div>
        </div>

        {/* ===============================================================
            TAB 1: LIVE SIBI KEMENDIKDASMEN CATALOG
        =============================================================== */}
        {activeTab === 'sibi' && (
          <div className="space-y-5">
            {/* Paket Preset 1-Klik */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-cinzel font-bold text-[#D4AF37] flex items-center gap-1 mr-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Paket Cepat:</span>
              </span>
              {[
                { id: 'smk', label: 'Kurikulum Merdeka SMK (Kls 10–12)' },
                { id: 'sma', label: 'Kurikulum Merdeka SMA (Kls 10–12)' },
                { id: 'smp', label: 'Kurikulum Merdeka SMP (Kls 7–9)' },
                { id: 'nonteks', label: 'Buku Bacaan & Literasi (Nonteks)' }
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyQuickPreset(p.id)}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-[#12100E] text-[#F4E8C1] border border-[#D4AF37]/30 hover:border-[#D4AF37] hover:bg-[#D4AF37]/15 transition-all cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Filter & Search Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 p-4 rounded-2xl bg-black/25 border border-[#D4AF37]/20">
              <div className="lg:col-span-3">
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  SUMBER KATALOG SIBI:
                </label>
                <select
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setOffset(0);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                >
                  {SIBI_SOURCES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              {source !== 'nonteks' && (
                <>
                  <div className="lg:col-span-2">
                    <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                      JENJANG:
                    </label>
                    <select
                      value={jenjang}
                      onChange={(e) => {
                        setJenjang(e.target.value);
                        setKelas('ALL');
                        setOffset(0);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                    >
                      <option value="ALL">Semua Jenjang</option>
                      <option value="SMP">SMP / MTs</option>
                      <option value="SMA">SMA / MA</option>
                      <option value="SMK">SMK / MAK</option>
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                      KELAS:
                    </label>
                    <select
                      value={kelas}
                      onChange={(e) => {
                        setKelas(e.target.value);
                        setOffset(0);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                    >
                      <option value="ALL">Semua Kelas</option>
                      {kelasOptionsForSibi.map((k) => (
                        <option key={k} value={k}>
                          Kelas {k}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                      PERUNTUKAN:
                    </label>
                    <select
                      value={bookType}
                      onChange={(e) => {
                        setBookType(e.target.value);
                        setOffset(0);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                    >
                      <option value="buku_siswa">Khusus Buku Siswa</option>
                      <option value="buku_guru">Khusus Panduan Guru</option>
                      <option value="ALL">Siswa &amp; Guru</option>
                    </select>
                  </div>
                </>
              )}

              <form
                onSubmit={handleApplySearch}
                className={source === 'nonteks' ? 'lg:col-span-9 flex gap-2 items-end' : 'lg:col-span-3 flex gap-2 items-end'}
              >
                <div className="flex-1">
                  <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                    CARI JUDUL / MAPEL:
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Contoh: Matematika, Informatika..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 cursor-pointer shrink-0"
                >
                  Cari
                </button>
              </form>
            </div>

            {/* Mode Stok Awal + Sticky Action Toolbar */}
            <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-cinzel font-bold text-[#F4E8C1] flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Mode Koleksi Import:</span>
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#C8BFA9]">
                  <input
                    type="radio"
                    name="sibiStockMode"
                    checked={stockMode === 'digital_only'}
                    onChange={() => setStockMode('digital_only')}
                    className="accent-emerald-500"
                  />
                  <span>E-Book Digital Murni (Stok Fisik 0)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#C8BFA9]">
                  <input
                    type="radio"
                    name="sibiStockMode"
                    checked={stockMode === 'with_physical'}
                    onChange={() => setStockMode('with_physical')}
                    className="accent-emerald-500"
                  />
                  <span>E-Book + Stok Fisik:</span>
                </label>
                {stockMode === 'with_physical' && (
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={physicalStockQty}
                    onChange={(e) => setPhysicalStockQty(Math.max(1, Number(e.target.value) || 1))}
                    className="w-16 px-2 py-1 rounded-lg text-xs font-mono bg-[#12100E] border border-emerald-500/40 text-[#F4E8C1]"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectableNewOnPage.length === 0 || isLoadingSibi}
                  onClick={handleSelectAllNewOnPage}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                >
                  Pilih Semua Baru ({selectableNewOnPage.length})
                </button>
                {selectedList.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSelected}
                    className="px-3 py-2 rounded-xl text-xs bg-white/5 text-[#A89F91] border border-white/10 hover:text-[#F4E8C1] cursor-pointer"
                  >
                    Batal ({selectedList.length})
                  </button>
                )}
                <button
                  type="button"
                  disabled={selectedList.length === 0 || isSavingSibi || isImporting}
                  onClick={handleImportSelectedSibi}
                  className={`px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold inline-flex items-center gap-2 transition-all shadow-lg ${
                    selectedList.length > 0
                      ? 'bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 cursor-pointer'
                      : 'bg-white/5 text-[#A89F91] border border-white/10 cursor-not-allowed'
                  }`}
                >
                  {isSavingSibi ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Database className="w-4 h-4" />
                  )}
                  <span>
                    {isSavingSibi
                      ? 'Mengimpor ke Database...'
                      : `Import Sekaligus (${selectedList.length} E-Book)`}
                  </span>
                </button>
              </div>
            </div>

            {importFeedback && (
              <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{importFeedback}</span>
              </div>
            )}

            {sibiError && (
              <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{sibiError}</span>
                </span>
                <button
                  type="button"
                  onClick={fetchSibiCatalog}
                  className="px-3 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 hover:bg-rose-500/30 cursor-pointer shrink-0"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            {/* Info Hasil & Pagination Top */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A89F91]">
              <span>
                Menampilkan <strong className="text-[#F4E8C1]">{catalogItems.length}</strong> e-book
                pada halaman {currentPage} dari {totalPages} (total katalog cocok:{' '}
                <strong className="text-[#D4AF37]">{totalSize}</strong> judul resmi SIBI)
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setOffset(0);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#12100E] border border-[#D4AF37]/25 text-[#F4E8C1] text-[11px]"
                >
                  <option value={24}>24 / halaman</option>
                  <option value={40}>40 / halaman</option>
                  <option value={60}>60 / halaman</option>
                  <option value={100}>100 / halaman</option>
                </select>
                <button
                  type="button"
                  onClick={fetchSibiCatalog}
                  disabled={isLoadingSibi}
                  className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:border-[#D4AF37]/40 text-[#F4E8C1] inline-flex items-center gap-1 cursor-pointer text-[11px]"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingSibi ? 'animate-spin' : ''}`} />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            {/* Grid Katalog SIBI */}
            {isLoadingSibi ? (
              <div className="py-16 text-center space-y-2 text-xs text-[#D4AF37]">
                <Loader2 className="w-8 h-8 animate-spin mx-auto" />
                <p>Mengambil katalog resmi e-book dari server SIBI Kemendikdasmen...</p>
              </div>
            ) : catalogItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#A89F91] rounded-2xl bg-black/20 border border-white/10">
                Tidak ada buku SIBI yang cocok dengan filter ini. Coba ubah Jenjang, Kelas, atau kata kunci pencarian.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {catalogItems.map((item) => {
                  const checked = Boolean(selectedMap[item.kodeBuku]);
                  return (
                    <div
                      key={item.kodeBuku}
                      onClick={() => toggleSelectItem(item)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer flex gap-3.5 ${
                        checked
                          ? 'bg-emerald-950/30 border-emerald-500/60 shadow-lg'
                          : item.alreadyInLibrary
                            ? 'bg-black/20 border-[#D4AF37]/20 opacity-85 hover:opacity-100'
                            : 'bg-black/25 border-[#D4AF37]/20 hover:border-[#D4AF37]/50'
                      }`}
                    >
                      {/* Thumbnail Cover Resmi SIBI */}
                      <div className="w-20 h-28 rounded-xl overflow-hidden bg-slate-900 border border-white/10 shrink-0 relative flex items-center justify-center">
                        {item.coverUrl ? (
                          <img
                            src={item.coverUrl}
                            alt={item.title}
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <BookOpen className="w-7 h-7 text-[#D4AF37]/60" />
                        )}
                        <div className="absolute top-1.5 left-1.5 bg-black/75 rounded-md p-0.5">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </div>
                      </div>

                      {/* Info Buku */}
                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30">
                              {item.jenjang} • Kls {item.kelas}
                            </span>
                            {item.jurusan && item.jurusan !== 'Semua Jurusan' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                {item.jurusan}
                              </span>
                            )}
                            {item.alreadyInLibrary && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                ✓ Sudah Ada
                              </span>
                            )}
                          </div>

                          <h4 className="font-cinzel font-bold text-xs sm:text-sm text-[#F4E8C1] line-clamp-2 leading-snug">
                            {item.title}
                          </h4>
                          <p className="text-[11px] text-[#A89F91] truncate">{item.author}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                          <span className="text-[10px] font-mono text-[#A89F91] truncate">
                            {item.kodeBuku}
                            {item.isbn ? ` • ${item.isbn}` : ''}
                          </span>
                          {item.pdfUrl && onOpenPdfViewer && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPdfViewer(item);
                              }}
                              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-purple-500/15 text-purple-300 border border-purple-500/35 hover:bg-purple-500/25 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Cek PDF</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#D4AF37]/15 text-xs">
                <button
                  type="button"
                  disabled={offset === 0 || isLoadingSibi}
                  onClick={() => setOffset(Math.max(0, offset - limit))}
                  className="px-3.5 py-2 rounded-xl bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>
                <span className="text-[#A89F91]">
                  Halaman <strong className="text-[#F4E8C1]">{currentPage}</strong> / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={offset + limit >= totalSize || isLoadingSibi}
                  onClick={() => setOffset(offset + limit)}
                  className="px-3.5 py-2 rounded-xl bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* ===============================================================
            TAB 2: TEMPEL BANYAK LINK PDF / GOOGLE DRIVE SEKALIGUS
        =============================================================== */}
        {activeTab === 'batch_url' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-2xl bg-black/25 border border-[#D4AF37]/20">
              <div>
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  JENJANG DEFAULT:
                </label>
                <select
                  value={batchDefaults.jenjang}
                  onChange={(e) => {
                    const nextJ = e.target.value;
                    const nextK = (KELAS_BY_JENJANG[nextJ] || ['Semua'])[0];
                    setBatchDefaults((prev) => ({
                      ...prev,
                      jenjang: nextJ,
                      kelas: nextK,
                      jurusan: nextJ === 'SMK' ? prev.jurusan : 'Semua Jurusan'
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                >
                  {JENJANG_OPTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  KELAS DEFAULT:
                </label>
                <select
                  value={batchDefaults.kelas}
                  onChange={(e) =>
                    setBatchDefaults((prev) => ({ ...prev, kelas: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                >
                  {batchKelasOptions.map((k) => (
                    <option key={k} value={k}>
                      {k === 'Semua' ? 'Semua Kelas' : `Kelas ${k}`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  JURUSAN (SMK):
                </label>
                <select
                  value={batchDefaults.jurusan}
                  disabled={batchDefaults.jenjang !== 'SMK'}
                  onChange={(e) =>
                    setBatchDefaults((prev) => ({ ...prev, jurusan: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] disabled:opacity-50"
                >
                  <option value="Semua Jurusan">Semua Jurusan</option>
                  {SMK_JURUSAN_OPTIONS.map((jur) => (
                    <option key={jur} value={jur}>
                      {jur}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  JENIS BUKU:
                </label>
                <select
                  value={batchDefaults.jenisBuku}
                  onChange={(e) =>
                    setBatchDefaults((prev) => ({ ...prev, jenisBuku: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                >
                  {JENIS_BUKU_OPTIONS.map((jb) => (
                    <option key={jb} value={jb}>
                      {jb}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                  STOK FISIK AWAL (0 = E-BOOK):
                </label>
                <input
                  type="number"
                  min="0"
                  max="500"
                  value={batchDefaults.defaultStock}
                  onChange={(e) =>
                    setBatchDefaults((prev) => ({
                      ...prev,
                      defaultStock: Math.max(0, Number(e.target.value) || 0)
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-cinzel text-[#D4AF37]">
                TEMPEL DAFTAR LINK PDF / GOOGLE DRIVE (1 BARIS = 1 E-BOOK):
              </label>
              <textarea
                rows={6}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={
                  'Format bebas — bisa URL langsung atau "Judul Buku | URL":\nMatematika Kelas 10 | https://drive.google.com/file/d/xxxx/view\nhttps://static-sc.cloudapp.web.id/content/pdf/bukuteks/kurikulum21/KKA_BS_KLS_10.pdf'
                }
                className="w-full p-3.5 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1] placeholder-[#A89F91]/60 focus:outline-none focus:border-[#D4AF37]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#A89F91]">
                  Mendukung link PDF langsung, link berbagi Google Drive publik, maupun link PDF SIBI Kemendikdasmen.
                </p>
                <button
                  type="button"
                  onClick={handleParseBatchUrls}
                  className="px-4 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Proses Daftar Link</span>
                </button>
              </div>
            </div>

            {batchFeedback && (
              <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300">
                {batchFeedback}
              </div>
            )}

            {parsedBatchRows.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-cinzel font-bold text-[#F4E8C1]">
                    Pratinjau Daftar E-Book ({validBatchRows.length} valid dari{' '}
                    {parsedBatchRows.length} baris — judul dapat langsung diedit):
                  </p>
                  <button
                    type="button"
                    disabled={validBatchRows.length === 0 || isSavingBatch}
                    onClick={handleSaveBatchUrls}
                    className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-emerald-500 text-[#12100E] hover:bg-emerald-400 inline-flex items-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    <span>
                      {isSavingBatch
                        ? 'Menyimpan...'
                        : `Simpan ${validBatchRows.length} E-Book ke Database`}
                    </span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#D4AF37]/25 bg-[#12100E]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#1E1916] border-b border-[#D4AF37]/20 text-[#D4AF37] font-cinzel text-[10px] uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Judul E-Book (Editable)</th>
                        <th className="py-2.5 px-3">Jenjang / Kelas</th>
                        <th className="py-2.5 px-3">Link PDF</th>
                        <th className="py-2.5 px-3 text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {parsedBatchRows.map((row, idx) => (
                        <tr key={idx} className={row.isValid ? '' : 'bg-rose-950/20'}>
                          <td className="py-2.5 px-3">
                            {row.isValid ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                                Valid
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/35">
                                Error
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 min-w-[220px]">
                            {row.isValid ? (
                              <input
                                type="text"
                                value={row.title}
                                onChange={(e) => handleUpdateBatchRow(idx, 'title', e.target.value)}
                                className="w-full px-2.5 py-1 rounded-lg text-xs bg-black/40 border border-white/10 text-[#F4E8C1] focus:border-[#D4AF37] focus:outline-none"
                              />
                            ) : (
                              <span className="text-rose-300 text-[11px]">{row.error}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-[#C8BFA9]">
                            {row.isValid ? `${row.jenjang} • Kelas ${row.kelas}` : '-'}
                          </td>
                          <td className="py-2.5 px-3 max-w-[240px]">
                            {row.isValid ? (
                              <a
                                href={row.pdfUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] font-mono text-sky-300 hover:underline inline-flex items-center gap-1 truncate max-w-full"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0" />
                                <span className="truncate">{row.pdfUrl}</span>
                              </a>
                            ) : (
                              <span className="text-[10px] font-mono text-[#A89F91] truncate block">
                                {row.rawLine}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveBatchRow(idx)}
                              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
