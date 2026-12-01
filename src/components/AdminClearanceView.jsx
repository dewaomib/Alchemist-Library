import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  FileDown,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet
} from 'lucide-react';
import { api } from '../lib/apiClient';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import {
  buildClearanceVerifyUrl,
  downloadClearanceCertificatePdf
} from '../utils/clearanceUtils';
import { formatIndonesianDate, formatRupiah } from '../services/whatsappService';

export default function AdminClearanceView({ onLoanFinePaid }) {
  const { settings: schoolSettings } = useSchoolSettings();
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'eligible' | 'blocked'
  const [kelasFilter, setKelasFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedUserId, setExpandedUserId] = useState(null);
  const [issuingUserId, setIssuingUserId] = useState(null);
  const [payingLoanId, setPayingLoanId] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadMembersClearance = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getClearanceMembers();
      setItems(res?.items || []);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memuat status bebas pustaka anggota.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMembersClearance();
  }, [loadMembersClearance]);

  const availableClasses = useMemo(() => {
    const set = new Set();
    items.forEach((item) => {
      if (item.member?.kelas) set.add(String(item.member.kelas));
    });
    return [...set].sort((a, b) => Number(a) - Number(b));
  }, [items]);

  const counts = useMemo(() => {
    const eligible = items.filter((i) => i.clearance?.eligible).length;
    const blocked = items.length - eligible;
    const totalFine = items.reduce(
      (sum, i) => sum + Number(i.clearance?.totalUnpaidFine || 0),
      0
    );
    return { total: items.length, eligible, blocked, totalFine };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const eligible = Boolean(item.clearance?.eligible);
      if (statusFilter === 'eligible' && !eligible) return false;
      if (statusFilter === 'blocked' && eligible) return false;
      if (kelasFilter !== 'All' && String(item.member?.kelas || '') !== kelasFilter) {
        return false;
      }
      if (q) {
        const m = item.member || {};
        const hay = `${m.name || ''} ${m.nisn || ''} ${m.cardCode || ''} ${m.className || ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [items, statusFilter, kelasFilter, searchQuery]);

  const handleIssuePdf = async (item) => {
    const member = item.member;
    if (!member || !item.clearance?.eligible || issuingUserId) return;
    setIssuingUserId(member.id);
    setFeedback('');
    setErrorMsg('');

    try {
      const res = await api.issueClearanceCertificate({ userId: member.id });
      const cert = res?.certificate;
      if (!cert) throw new Error('Nomor surat gagal dibuat.');

      const verifyUrl = buildClearanceVerifyUrl(cert.kode_verifikasi);
      await downloadClearanceCertificatePdf({
        certificate: cert,
        member,
        schoolSettings,
        verifyUrl
      });

      setFeedback(
        `Surat Bebas Pustaka untuk ${member.name} (${cert.nomor_surat}) berhasil diterbitkan & diunduh.`
      );
      await loadMembersClearance();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menerbitkan Surat Bebas Pustaka.');
    } finally {
      setIssuingUserId(null);
    }
  };

  const handlePayFine = async (loanId, studentName) => {
    if (!loanId || payingLoanId) return;
    setPayingLoanId(loanId);
    setFeedback('');
    setErrorMsg('');
    try {
      const res = await api.payLoanFine(loanId);
      setFeedback(`Denda keterlambatan untuk ${studentName} telah ditandai LUNAS.`);
      onLoanFinePaid?.(res?.loan);
      await loadMembersClearance();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal melunasi denda keterlambatan.');
    } finally {
      setPayingLoanId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="parchment-card rounded-2xl p-4">
          <span className="text-xs text-[#A89F91]">Total Anggota Siswa</span>
          <p className="font-cinzel text-2xl font-bold text-[#F4E8C1] mt-1">{counts.total}</p>
        </div>
        <div className="parchment-card rounded-2xl p-4 border-emerald-500/30">
          <span className="text-xs text-[#A89F91]">Bebas Pustaka (Layak Cetak)</span>
          <p className="font-cinzel text-2xl font-bold text-emerald-400 mt-1">
            {counts.eligible}
          </p>
        </div>
        <div className="parchment-card rounded-2xl p-4 border-amber-500/30">
          <span className="text-xs text-[#A89F91]">Masih Ada Tanggungan</span>
          <p className="font-cinzel text-2xl font-bold text-amber-400 mt-1">{counts.blocked}</p>
        </div>
        <div className="parchment-card rounded-2xl p-4 border-rose-500/30">
          <span className="text-xs text-[#A89F91]">Total Tunggakan Denda</span>
          <p className="font-cinzel text-xl font-bold text-rose-400 mt-1">
            {formatRupiah(counts.totalFine)}
          </p>
        </div>
      </div>

      {/* Panel Utama */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <h2 className="font-cinzel text-xl font-bold text-[#F4E8C1] flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[#D4AF37]" />
              <span>Surat Keterangan Bebas Pustaka Otomatis</span>
            </h2>
            <p className="text-xs text-[#A89F91] mt-1">
              Validasi otomatis pinjaman buku aktif &amp; tunggakan denda setiap siswa. Penerbitan surat menghasilkan PDF berkop sekolah, nomor surat otomatis, dan QR Code validasi keaslian.
            </p>
          </div>

          <button
            type="button"
            onClick={loadMembersClearance}
            disabled={isLoading}
            className="px-4 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#12100E] text-[#F4E8C1] border border-[#D4AF37]/40 hover:border-[#D4AF37] inline-flex items-center gap-1.5 w-fit cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Periksa Ulang Semua</span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4 relative">
            <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama siswa, NISN, kelas..."
              className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={kelasFilter}
              onChange={(e) => setKelasFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
            >
              <option value="All">Semua Tingkat Kelas</option>
              {availableClasses.map((k) => (
                <option key={k} value={k}>
                  Khusus Kelas {k}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-1.5">
            {[
              { id: 'all', label: `Semua (${counts.total})` },
              { id: 'eligible', label: `Bebas Pustaka (${counts.eligible})` },
              { id: 'blocked', label: `Ada Tanggungan (${counts.blocked})` }
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  statusFilter === pill.id
                    ? 'bg-[#D4AF37]/20 text-[#F4E8C1] border-[#D4AF37]/60 font-bold'
                    : 'bg-[#12100E] text-[#A89F91] border-[#D4AF37]/20 hover:text-[#F4E8C1]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300">
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Daftar Siswa */}
        {isLoading ? (
          <p className="text-xs text-[#D4AF37] py-10 text-center animate-pulse">
            Memvalidasi status bebas pustaka seluruh siswa...
          </p>
        ) : filteredItems.length === 0 ? (
          <p className="text-xs text-[#A89F91] py-10 text-center">
            Tidak ada siswa yang sesuai dengan filter ini.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const m = item.member;
              const c = item.clearance;
              const eligible = Boolean(c?.eligible);
              const expanded = expandedUserId === m.id;
              const isIssuing = issuingUserId === m.id;

              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-4 transition-all ${
                    eligible
                      ? 'bg-black/25 border-emerald-500/25 hover:border-emerald-500/45'
                      : 'bg-rose-950/15 border-amber-500/35'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-cinzel font-bold text-sm text-[#F4E8C1]">
                          {m.name}
                        </span>
                        <span className="text-[11px] font-mono text-emerald-400">
                          NISN: {m.nisn || m.cardCode || '-'}
                        </span>
                        <span className="text-[11px] text-[#A89F91]">• {m.className}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {eligible ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 font-bold">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Bebas Tanggungan (0 Buku • Rp 0 Denda)
                          </span>
                        ) : (
                          <>
                            {c.activeLoans.length > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/40 font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                {c.activeLoans.length} Pinjaman Belum Kembali
                              </span>
                            )}
                            {c.pendingLoans.length > 0 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/40 font-bold">
                                {c.pendingLoans.length} Pengajuan Pending
                              </span>
                            )}
                            {c.totalUnpaidFine > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/40 font-bold">
                                <Wallet className="w-3 h-3" />
                                Tunggakan Denda {formatRupiah(c.totalUnpaidFine)}
                              </span>
                            )}
                          </>
                        )}

                        {item.latestCertificate && (
                          <span className="text-[#A89F91] inline-flex items-center gap-1 font-mono text-[10px]">
                            <QrCode className="w-3 h-3 text-[#D4AF37]" />
                            {item.latestCertificate.nomor_surat} (
                            {formatIndonesianDate(item.latestCertificate.tanggal_terbit, 'short')})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!eligible && (
                        <button
                          type="button"
                          onClick={() => setExpandedUserId(expanded ? null : m.id)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold bg-black/35 text-[#F4E8C1] border border-[#D4AF37]/30 hover:border-[#D4AF37] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{expanded ? 'Tutup Rincian' : 'Lihat Tanggungan'}</span>
                          {expanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={!eligible || isIssuing}
                        onClick={() => handleIssuePdf(item)}
                        className={`px-4 py-2 rounded-xl text-xs font-cinzel font-bold inline-flex items-center gap-1.5 transition-all ${
                          eligible
                            ? 'bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 shadow cursor-pointer'
                            : 'bg-white/5 text-[#A89F91] border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        <FileDown className="w-4 h-4" />
                        <span>
                          {isIssuing
                            ? 'Mencetak...'
                            : eligible
                              ? 'Cetak / Unduh SBP (PDF)'
                              : 'Belum Memenuhi Syarat'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Detail Tanggungan Siswa (Buku & Denda) */}
                  {!eligible && expanded && (
                    <div className="mt-4 pt-3 border-t border-[#D4AF37]/15 space-y-3 text-xs">
                      {c.activeLoans.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-bold text-amber-300">
                            Pinjaman Aktif Belum Dikembalikan:
                          </p>
                          {c.activeLoans.map((l) => (
                            <div
                              key={l.id}
                              className="p-2.5 rounded-lg bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="text-[#F4E8C1]">
                                {l.bookTitle}{' '}
                                <span className="text-[#A89F91]">
                                  (Jatuh tempo: {l.dueDateFormatted})
                                </span>
                              </span>
                              <span className="text-rose-300 font-semibold">
                                {l.overdueDays > 0
                                  ? `Telat ${l.overdueDays} hr • Est. ${l.formattedFine}`
                                  : 'Sedang dipinjam'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {c.unpaidFineLoans.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-bold text-rose-300">
                            Denda Keterlambatan Belum Lunas:
                          </p>
                          {c.unpaidFineLoans.map((l) => (
                            <div
                              key={l.id}
                              className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/35 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div>
                                <span className="text-[#F4E8C1] font-semibold block">
                                  {l.bookTitle}
                                </span>
                                <span className="text-[11px] text-[#A89F91]">
                                  Kembali {l.returnedFormatted} • Terlambat {l.overdueDays} hari •{' '}
                                  <strong className="text-rose-300">{l.formattedFine}</strong>
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={payingLoanId === l.id}
                                onClick={() => handlePayFine(l.id, m.name)}
                                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {payingLoanId === l.id ? 'Memproses...' : 'Tandai Denda Lunas'}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
