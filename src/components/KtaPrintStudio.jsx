import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  CreditCard,
  Download,
  Eye,
  FileText,
  Filter,
  Printer,
  Search,
  Square,
  Users
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import MemberKtaCard from './MemberKtaCard';
import {
  downloadKtaBulkA4Pdf,
  downloadKtaPng,
  downloadKtaSinglePdf,
  getMemberClassDisplay,
  getMemberQrValue
} from '../utils/ktaUtils';

export default function KtaPrintStudio({ members = [], initialSelectedId = null }) {
  const { isModern } = useTheme();
  const { settings: schoolSettings } = useSchoolSettings();
  const [roleFilter, setRoleFilter] = useState('siswa'); // 'all' | 'siswa' | 'guru'
  const [jenjangFilter, setJenjangFilter] = useState('All');
  const [kelasFilter, setKelasFilter] = useState('All');
  const [jurusanFilter, setJurusanFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [cardVariant, setCardVariant] = useState(isModern ? 'modern' : 'classic');
  const [selectedIds, setSelectedIds] = useState(() =>
    initialSelectedId ? { [initialSelectedId]: true } : {}
  );
  const [previewMemberId, setPreviewMemberId] = useState(
    initialSelectedId || members[0]?.id || null
  );
  const [isPrintingBulk, setIsPrintingBulk] = useState(false);
  const [feedback, setFeedback] = useState('');

  const availableClasses = useMemo(() => {
    const set = new Set();
    members.forEach((m) => {
      if (m.kelas) set.add(String(m.kelas));
    });
    return [...set].sort((a, b) => Number(a) - Number(b));
  }, [members]);

  const availableMajors = useMemo(() => {
    const set = new Set();
    members.forEach((m) => {
      if (m.jurusan && m.jurusan !== 'Semua Jurusan') set.add(m.jurusan);
    });
    return [...set].sort();
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'all' && String(m.role || 'siswa').toLowerCase() !== roleFilter) {
        return false;
      }
      if (jenjangFilter !== 'All' && String(m.jenjang || '') !== jenjangFilter) {
        return false;
      }
      if (kelasFilter !== 'All' && String(m.kelas || '') !== kelasFilter) {
        return false;
      }
      if (jurusanFilter !== 'All' && String(m.jurusan || '') !== jurusanFilter) {
        return false;
      }
      if (q) {
        const hay = `${m.name || ''} ${m.nisn || ''} ${m.cardCode || ''} ${m.username || ''} ${m.className || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [members, roleFilter, jenjangFilter, kelasFilter, jurusanFilter, searchQuery]);

  const selectedMembers = useMemo(
    () => members.filter((m) => selectedIds[m.id]),
    [members, selectedIds]
  );

  const previewMember = useMemo(
    () =>
      members.find((m) => m.id === previewMemberId) ||
      selectedMembers[0] ||
      filteredMembers[0] ||
      members[0] ||
      null,
    [members, previewMemberId, selectedMembers, filteredMembers]
  );

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });
  };

  const selectAllFiltered = () => {
    const next = { ...selectedIds };
    filteredMembers.forEach((m) => {
      next[m.id] = true;
    });
    setSelectedIds(next);
  };

  const clearSelection = () => setSelectedIds({});

  const buildBatchLabel = () => {
    const parts = [];
    if (jenjangFilter !== 'All') parts.push(jenjangFilter);
    if (kelasFilter !== 'All') parts.push(`Kelas ${kelasFilter}`);
    if (jurusanFilter !== 'All') parts.push(jurusanFilter);
    return parts.length > 0 ? `Cetak Massal KTA ${parts.join(' ')}` : 'Cetak Massal KTA Anggota';
  };

  const handleBulkPrintA4 = async () => {
    const targets = selectedMembers.length > 0 ? selectedMembers : filteredMembers;
    if (targets.length === 0) {
      setFeedback('Tidak ada anggota yang dipilih untuk dicetak.');
      return;
    }

    setIsPrintingBulk(true);
    setFeedback('');
    try {
      const batchTitle = buildBatchLabel();
      await downloadKtaBulkA4Pdf(targets, {
        variant: cardVariant,
        schoolSettings,
        batchTitle,
        filenameSlug:
          jenjangFilter !== 'All' || kelasFilter !== 'All'
            ? `${jenjangFilter}_${kelasFilter}_${jurusanFilter}`
            : roleFilter
      });
      const pages = Math.ceil(targets.length / 8);
      setFeedback(
        `Berhasil menghasilkan PDF A4 berisi ${targets.length} KTA (${pages} halaman A4 siap potong).`
      );
    } catch (err) {
      setFeedback(err?.message || 'Gagal menghasilkan PDF cetak massal A4.');
    } finally {
      setIsPrintingBulk(false);
    }
  };

  const bulkTargetCount =
    selectedMembers.length > 0 ? selectedMembers.length : filteredMembers.length;
  const bulkPageCount = Math.max(1, Math.ceil(bulkTargetCount / 8));

  return (
    <div className="space-y-6">
      {/* Header & Kontrol Cetak Massal A4 */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <h2 className="font-cinzel text-xl font-bold text-[#F4E8C1] flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#D4AF37]" />
              <span>Studio Cetak KTA Digital (Satuan &amp; Massal per Kelas A4)</span>
            </h2>
            <p className="text-xs text-[#A89F91] mt-1">
              Setiap anggota otomatis memiliki QR Code unik (NISN / ID Anggota). Cetak satuan (PNG/PDF) atau cetak massal per kelas dalam layout siap cetak kertas A4 (8 kartu CR80 per lembar + garis potong).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Pilih Gaya Kartu */}
            <div className="inline-flex rounded-xl border border-[#D4AF37]/30 bg-[#12100E] p-1 text-xs">
              <button
                type="button"
                onClick={() => setCardVariant('modern')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  cardVariant === 'modern'
                    ? 'bg-blue-600 text-white'
                    : 'text-[#A89F91] hover:text-[#F4E8C1]'
                }`}
              >
                Desain Modern
              </button>
              <button
                type="button"
                onClick={() => setCardVariant('classic')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  cardVariant === 'classic'
                    ? 'bg-[#D4AF37] text-[#12100E]'
                    : 'text-[#A89F91] hover:text-[#F4E8C1]'
                }`}
              >
                Desain Klasik
              </button>
            </div>

            <button
              type="button"
              onClick={handleBulkPrintA4}
              disabled={isPrintingBulk || bulkTargetCount === 0}
              className="px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center gap-2 shadow-lg disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>
                {isPrintingBulk
                  ? 'Menyusun PDF A4...'
                  : `Cetak Massal A4 (${bulkTargetCount} KTA • ${bulkPageCount} Hal.)`}
              </span>
            </button>
          </div>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300">
            {feedback}
          </div>
        )}

        {/* Pratinjau Kartu Aktif */}
        {previewMember && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-center p-4 sm:p-5 rounded-2xl bg-black/25 border border-[#D4AF37]/20">
            <div className="xl:col-span-8">
              <p className="text-[11px] font-cinzel font-bold text-[#D4AF37] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                <span>Pratinjau KTA Digital — {previewMember.name}</span>
              </p>
              <MemberKtaCard
                member={previewMember}
                variant={cardVariant}
                showActions
              />
            </div>
            <div className="xl:col-span-4 space-y-3 text-xs">
              <div className="p-4 rounded-xl bg-[#12100E] border border-[#D4AF37]/20 space-y-2">
                <p className="font-cinzel font-bold text-[#F4E8C1]">
                  Spesifikasi Cetak A4 Massal
                </p>
                <ul className="space-y-1.5 text-[#A89F91] text-[11px] list-disc list-inside">
                  <li>Ukuran resmi kartu ID CR80: <strong className="text-[#F4E8C1]">85.6 × 54 mm</strong></li>
                  <li>Layout kertas A4 Portrait: <strong className="text-[#F4E8C1]">2 kolom × 4 baris (8 KTA/lembar)</strong></li>
                  <li>Dilengkapi garis potong putus-putus presisi</li>
                  <li>QR Code kontras tinggi pada kotak putih murni agar terbaca cepat di kamera Kiosk &amp; Sirkulasi</li>
                </ul>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300">
                <strong>Tips Cetak per Kelas:</strong> Pilih filter <em>Jenjang + Kelas + Jurusan</em> di bawah, lalu klik <strong>Cetak Massal A4</strong> untuk mencetak seluruh siswa dalam 1 rombel sekaligus!
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Filter Kelas & Daftar Anggota */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="font-cinzel text-base font-bold text-[#F4E8C1]">
              Pilih Anggota / Filter per Kelas ({filteredMembers.length} tampil •{' '}
              {selectedMembers.length} dicentang)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 cursor-pointer"
            >
              Pilih Semua ({filteredMembers.length})
            </button>
            {selectedMembers.length > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-[#A89F91] border border-white/10 hover:text-[#F4E8C1] cursor-pointer"
              >
                Bersihkan Pilihan
              </button>
            )}
          </div>
        </div>

        {/* Baris Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama / NISN / ID..."
              className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] placeholder-[#A89F91]/60 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
          >
            <option value="all">Semua Peran</option>
            <option value="siswa">Siswa</option>
            <option value="guru">Guru</option>
          </select>

          <select
            value={jenjangFilter}
            onChange={(e) => setJenjangFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
          >
            <option value="All">Semua Jenjang</option>
            <option value="SMP">SMP</option>
            <option value="SMA">SMA</option>
            <option value="SMK">SMK</option>
          </select>

          <select
            value={kelasFilter}
            onChange={(e) => setKelasFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
          >
            <option value="All">Semua Kelas</option>
            {availableClasses.map((k) => (
              <option key={k} value={k}>
                Kelas {k}
              </option>
            ))}
          </select>

          <select
            value={jurusanFilter}
            onChange={(e) => setJurusanFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
          >
            <option value="All">Semua Jurusan</option>
            {availableMajors.map((jur) => (
              <option key={jur} value={jur}>
                {jur}
              </option>
            ))}
          </select>
        </div>

        {/* Tabel Anggota */}
        {filteredMembers.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#A89F91]">
            <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
            Tidak ada anggota yang cocok dengan filter kelas ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/20 text-[#D4AF37] font-cinzel text-[11px] uppercase">
                  <th className="py-3 px-2 w-10 text-center">Pilih</th>
                  <th className="py-3 px-3">Nama Anggota</th>
                  <th className="py-3 px-3">Kode QR (NISN / ID)</th>
                  <th className="py-3 px-3">Kelas / Unit</th>
                  <th className="py-3 px-3 text-right">Cetak Satuan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/10">
                {filteredMembers.map((m) => {
                  const checked = Boolean(selectedIds[m.id]);
                  const isPreviewed = previewMember?.id === m.id;
                  return (
                    <tr
                      key={m.id}
                      className={`transition-colors ${
                        isPreviewed ? 'bg-[#D4AF37]/10' : 'hover:bg-[#D4AF37]/[0.04]'
                      }`}
                    >
                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => toggleSelect(m.id)}
                          aria-label={`Pilih ${m.name}`}
                          className="p-1 text-[#D4AF37] hover:scale-110 transition-transform cursor-pointer"
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4 text-[#A89F91]" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-[#F4E8C1] block">{m.name}</span>
                        <span className="text-[10px] font-mono text-[#A89F91]">@{m.username}</span>
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-emerald-400">
                        {getMemberQrValue(m)}
                      </td>
                      <td className="py-3 px-3 text-[#C8BFA9]">{getMemberClassDisplay(m)}</td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewMemberId(m.id)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/5 text-[#F4E8C1] border border-white/15 hover:border-[#D4AF37]/60 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-[#D4AF37]" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadKtaPng(m, { variant: cardVariant, schoolSettings })
                            }
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#D4AF37]/15 text-[#F4E8C1] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3 text-[#D4AF37]" />
                            PNG
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadKtaSinglePdf(m, { variant: cardVariant, schoolSettings })
                            }
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
