import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileDown,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet
} from 'lucide-react';
import { api } from '../lib/apiClient';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import {
  buildClearanceVerifyUrl,
  downloadClearanceCertificatePdf,
  evaluateMemberClearance
} from '../utils/clearanceUtils';
import { formatIndonesianDate, formatRupiah } from '../services/whatsappService';

export default function ClearanceStatusCard({
  member,
  fallbackLoans = [],
  refreshTrigger = 0,
  onIssued
}) {
  const { settings: schoolSettings } = useSchoolSettings();
  const [clearance, setClearance] = useState(null);
  const [latestCertificate, setLatestCertificate] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isIssuing, setIsIssuing] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadStatus = useCallback(async () => {
    if (!member?.id) return;
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getClearanceStatus();
      setClearance(res?.clearance || null);
      setLatestCertificate(res?.latestCertificate || null);
    } catch {
      // Fallback evaluasi lokal bila API sementara gagal
      setClearance(evaluateMemberClearance(member, fallbackLoans));
    } finally {
      setIsLoading(false);
    }
  }, [member?.id, fallbackLoans]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, refreshTrigger]);

  const handleIssueAndDownload = async () => {
    if (!clearance?.eligible || isIssuing) return;
    setIsIssuing(true);
    setErrorMsg('');
    setFeedback('');

    try {
      const res = await api.issueClearanceCertificate({});
      const cert = res?.certificate;
      if (!cert) throw new Error('Gagal menerbitkan nomor Surat Bebas Pustaka.');

      setLatestCertificate(cert);
      if (res?.clearance) setClearance(res.clearance);

      const verifyUrl = buildClearanceVerifyUrl(cert.kode_verifikasi);
      await downloadClearanceCertificatePdf({
        certificate: cert,
        member: res?.clearance?.member || member,
        schoolSettings,
        verifyUrl
      });

      setFeedback(
        `Surat Bebas Pustaka (${cert.nomor_surat}) berhasil diterbitkan & diunduh dalam format PDF.`
      );
      onIssued?.(cert);
    } catch (err) {
      setErrorMsg(
        err?.message || 'Gagal menerbitkan Surat Bebas Pustaka. Pastikan semua tanggungan lunas.'
      );
    } finally {
      setIsIssuing(false);
    }
  };

  if (!member) return null;

  const eligible = Boolean(clearance?.eligible);
  const activeLoans = clearance?.activeLoans || [];
  const pendingLoans = clearance?.pendingLoans || [];
  const unpaidFineLoans = clearance?.unpaidFineLoans || [];
  const totalUnpaidFine = Number(clearance?.totalUnpaidFine || 0);

  return (
    <section
      className={`parchment-card rounded-2xl p-6 sm:p-7 space-y-5 border ${
        eligible ? 'border-emerald-500/40' : 'border-amber-500/40'
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center border shrink-0 ${
              eligible
                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-400'
                : 'bg-amber-500/15 border-amber-500/45 text-amber-400'
            }`}
          >
            {eligible ? (
              <ShieldCheck className="w-6 h-6" />
            ) : (
              <AlertTriangle className="w-6 h-6" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-cinzel text-lg sm:text-xl font-bold text-[#F4E8C1]">
                Surat Keterangan Bebas Pustaka
              </h2>
              {!isLoading && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    eligible
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                  }`}
                >
                  {eligible ? 'MEMENUHI SYARAT' : 'MASIH ADA TANGGUNGAN'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#A89F91] mt-1">
              Validasi otomatis status peminjaman buku aktif dan tunggakan denda untuk keperluan kelulusan, pengambilan ijazah, maupun administrasi sekolah.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={isLoading}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] border border-white/10 hover:text-[#F4E8C1] hover:border-[#D4AF37]/40 inline-flex items-center gap-1.5 w-fit cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Cek Ulang Status</span>
        </button>
      </div>

      {isLoading ? (
        <p className="text-xs text-[#D4AF37] py-4 animate-pulse">
          Memeriksa status pinjaman aktif dan tunggakan denda di PostgreSQL...
        </p>
      ) : eligible ? (
        /* STATUS LAYAK / BEBAS PUSTAKA */
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <p className="font-bold text-emerald-300 flex items-center gap-1.5 text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Anda Dinyatakan Bebas Tanggungan Perpustakaan!</span>
              </p>
              <p className="text-[#C8BFA9]">
                Pinjaman buku aktif: <strong className="text-emerald-300">0 buku</strong> • Tunggakan denda:{' '}
                <strong className="text-emerald-300">Rp 0</strong> • Riwayat pengembalian selesai:{' '}
                <strong className="text-[#F4E8C1]">{clearance?.totalReturnedLoans || 0} transaksi</strong>.
              </p>
              {latestCertificate && (
                <p className="text-[11px] text-[#A89F91] pt-1 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[#D4AF37] font-mono">
                    <QrCode className="w-3 h-3" />
                    No. Terakhir: {latestCertificate.nomor_surat}
                  </span>
                  <span>•</span>
                  <span>
                    Diterbitkan: {formatIndonesianDate(latestCertificate.tanggal_terbit, 'short')}
                  </span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleIssueAndDownload}
              disabled={isIssuing}
              className="px-5 py-3 rounded-xl text-xs sm:text-sm font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-60 cursor-pointer shrink-0"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {isIssuing
                  ? 'Menerbitkan PDF...'
                  : 'Cetak / Unduh Surat Bebas Pustaka (PDF)'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px] text-[#A89F91]">
            <div className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>Kop surat resmi sekolah &amp; nomor surat otomatis</span>
            </div>
            <div className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center gap-2">
              <QrCode className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Dilengkapi QR Code validasi keaslian digital</span>
            </div>
            <div className="p-3 rounded-xl bg-black/25 border border-white/10 flex items-center gap-2">
              <Award className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Siap cetak A4 dengan kolom TTD Kepala Perpustakaan</span>
            </div>
          </div>
        </div>
      ) : (
        /* STATUS BELUM LAYAK: RINCIAN TANGGUNGAN BUKU & DENDA */
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 space-y-1">
            <p className="font-bold text-sm text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Surat Bebas Pustaka Belum Dapat Diterbitkan</span>
            </p>
            <p>
              Selesaikan terlebih dahulu seluruh pinjaman buku yang belum dikembalikan atau tunggakan denda di bawah ini ke petugas perpustakaan.
            </p>
          </div>

          {/* Rincian Buku Masih Dipinjam */}
          {activeLoans.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-cinzel font-bold text-[#D4AF37] flex items-center gap-1.5">
                <BookOpen className="w-4 h-4" />
                <span>Buku yang Masih Dipinjam / Belum Kembali ({activeLoans.length})</span>
              </p>
              <div className="space-y-2">
                {activeLoans.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-black/30 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F4E8C1]">
                        {item.bookTitle}{' '}
                        <span className="font-mono text-[10px] text-[#D4AF37]">
                          ({item.kodeBuku})
                        </span>
                      </p>
                      <p className="text-[11px] text-[#A89F91]">
                        Dipinjam: {item.borrowedDate} • Jatuh Tempo: {item.dueDateFormatted} •{' '}
                        {item.quantity} eksemplar
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      {item.overdueDays > 0 ? (
                        <span className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[11px] font-bold inline-block">
                          Terlambat {item.overdueDays} hr • Est. Denda {item.formattedFine}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[11px] font-bold inline-block">
                          Belum Dikembalikan
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pengajuan Menunggu Persetujuan */}
          {pendingLoans.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-cinzel font-bold text-amber-400 flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                <span>Pengajuan Pinjaman Masih Menunggu ({pendingLoans.length})</span>
              </p>
              <div className="space-y-1.5">
                {pendingLoans.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-black/25 border border-amber-500/25 flex items-center justify-between text-xs"
                  >
                    <span className="text-[#F4E8C1] font-medium">{item.bookTitle}</span>
                    <span className="text-[11px] text-amber-300">Menunggu verifikasi Admin</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Rincian Tunggakan Denda Belum Lunas */}
          {unpaidFineLoans.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-cinzel font-bold text-rose-400 flex items-center gap-1.5">
                <Wallet className="w-4 h-4" />
                <span>Tunggakan Denda Keterlambatan Belum Lunas ({unpaidFineLoans.length})</span>
              </p>
              <div className="space-y-2">
                {unpaidFineLoans.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-rose-950/25 border border-rose-500/35 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#F4E8C1]">{item.bookTitle}</p>
                      <p className="text-[11px] text-[#A89F91]">
                        Dikembalikan {item.returnedFormatted} • Terlambat {item.overdueDays} hari
                      </p>
                    </div>
                    <span className="font-mono font-bold text-rose-300 text-sm">
                      {item.formattedFine}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ringkasan Total Denda & Tombol Nonaktif */}
          <div className="pt-2 border-t border-[#D4AF37]/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#A89F91]">
              Total Tunggakan Denda:{' '}
              <strong className={totalUnpaidFine > 0 ? 'text-rose-400 text-sm' : 'text-emerald-400'}>
                {formatRupiah(totalUnpaidFine)}
              </strong>
            </div>
            <button
              type="button"
              disabled
              className="px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-white/5 text-[#A89F91] border border-white/10 cursor-not-allowed flex items-center gap-2 w-fit"
            >
              <FileDown className="w-4 h-4" />
              <span>Cetak / Unduh Surat Bebas Pustaka (Terkunci)</span>
            </button>
          </div>
        </div>
      )}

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
    </section>
  );
}
