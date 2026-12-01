import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CheckSquare,
  Database,
  Download,
  Eye,
  EyeOff,
  History,
  Layers,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import { api } from '../lib/apiClient';

const CONFIRM_PHRASE = 'RESET DATA PERPUSTAKAAN';

function formatAuditDate(iso) {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

export default function SystemResetView({ currentUser, onResetCompleted }) {
  const [summary, setSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState('');

  // Checklist modul selektif
  const [modules, setModules] = useState({
    clearLoans: false,
    clearVisitors: false,
    clearMembers: false,
    clearBooks: false
  });

  // Backup status
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [lastBackupTime, setLastBackupTime] = useState('');

  // Modal verifikasi ganda
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [isExecutingReset, setIsExecutingReset] = useState(false);
  const [modalError, setModalError] = useState('');
  const [lastResetResult, setLastResetResult] = useState(null);

  const loadSummary = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getSystemSummary();
      setSummary(res || null);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memuat ringkasan data sistem.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const isAdmin = String(currentUser?.role || '').toLowerCase() === 'admin';
  if (!isAdmin) {
    return (
      <section className="parchment-card rounded-2xl p-8 text-center space-y-3 border-rose-500/40">
        <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="font-cinzel text-lg font-bold text-[#F4E8C1]">
          Akses Terbatas — Khusus Super Admin / Admin Utama
        </h2>
        <p className="text-xs text-[#A89F91]">
          Hanya Administrator Utama perpustakaan yang diizinkan mengakses menu Pemeliharaan &amp; Factory Reset Sistem.
        </p>
      </section>
    );
  }

  const counts = summary?.counts || {};
  const auditLogs = summary?.auditLogs || [];

  const toggleModule = (key) => {
    setModules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllDemoModules = () => {
    setModules({
      clearLoans: true,
      clearVisitors: true,
      clearMembers: true,
      clearBooks: true
    });
  };

  const clearSelection = () => {
    setModules({
      clearLoans: false,
      clearVisitors: false,
      clearMembers: false,
      clearBooks: false
    });
  };

  const selectedCount = Object.values(modules).filter(Boolean).length;

  const handleDownloadBackup = async () => {
    if (isDownloadingBackup) return;
    setIsDownloadingBackup(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const snapshot = await api.downloadSystemBackup();
      const jsonStr = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const now = new Date();
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Backup_Perpustakaan_${stamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      setLastBackupTime(timeStr);
      setFeedback(
        `Backup penuh berhasil diunduh (Backup_Perpustakaan_${stamp}.json). Simpan berkas ini di tempat aman sebelum menjalankan Factory Reset.`
      );
      await loadSummary();
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mengunduh backup data sistem.');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const openConfirmModal = () => {
    if (selectedCount === 0) return;
    setAdminPassword('');
    setConfirmInput('');
    setModalError('');
    setShowPassword(false);
    setIsConfirmModalOpen(true);
  };

  const isConfirmReady =
    adminPassword.trim().length > 0 && confirmInput === CONFIRM_PHRASE && !isExecutingReset;

  const handleExecuteFactoryReset = async (e) => {
    e.preventDefault();
    if (!isConfirmReady) return;

    setIsExecutingReset(true);
    setModalError('');
    setErrorMsg('');
    setFeedback('');

    try {
      const res = await api.runFactoryReset({
        password: adminPassword,
        confirmText: confirmInput,
        modules
      });

      setLastResetResult(res);
      setIsConfirmModalOpen(false);
      setAdminPassword('');
      setConfirmInput('');
      clearSelection();

      setFeedback(
        'Factory Reset selesai secara atomik! Data uji coba yang dipilih telah dibersihkan, sedangkan akun Admin & Pengaturan Identitas Sekolah tetap terjaga utuh.'
      );

      await loadSummary();
      await onResetCompleted?.(res);
    } catch (err) {
      setModalError(err?.message || 'Verifikasi gagal atau terjadi kesalahan saat Factory Reset.');
    } finally {
      setIsExecutingReset(false);
    }
  };

  const moduleItems = [
    {
      key: 'clearLoans',
      title: '1. Riwayat Transaksi Peminjaman, Pengembalian, Denda & Surat Bebas Pustaka',
      desc: 'Menghapus seluruh catatan peminjaman siswa/guru, status keterlambatan, denda, dan riwayat penerbitan Surat Bebas Pustaka uji coba.',
      countLabel: `${counts.loansCount ?? 0} pinjaman • ${counts.clearanceCount ?? 0} surat SBP`,
      icon: Layers,
      accent: 'amber'
    },
    {
      key: 'clearVisitors',
      title: '2. Log Buku Tamu / Presensi Pengunjung Perpustakaan',
      desc: 'Mengosongkan seluruh catatan check-in Kiosk QR, kunjungan manual, tamu umum, dan statistik pengunjung testing.',
      countLabel: `${counts.visitorsCount ?? 0} log kunjungan`,
      icon: UserCheck,
      accent: 'sky'
    },
    {
      key: 'clearMembers',
      title: '3. Data Anggota / Siswa & Guru Uji Coba (Opsional)',
      desc: 'Menghapus seluruh akun Siswa & Guru non-admin beserta jurnal literasi & bookmark mereka. Akun Admin tidak pernah disentuh.',
      countLabel: `${counts.nonAdminMembersCount ?? 0} akun siswa/guru`,
      icon: Users,
      accent: 'purple'
    },
    {
      key: 'clearBooks',
      title: '4. Data Katalog Buku & Eksemplar Uji Coba (Opsional)',
      desc: 'Mengosongkan seluruh koleksi buku dummy, ulasan, dan bookmark agar sekolah bisa langsung mengimpor katalog buku asli via Excel.',
      countLabel: `${counts.booksCount ?? 0} judul buku • ${counts.reviewsCount ?? 0} ulasan`,
      icon: BookOpen,
      accent: 'rose'
    }
  ];

  return (
    <div className="space-y-6">
      {/* DANGER ZONE HEADER */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 border-2 border-rose-500/45 bg-rose-950/15 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-400 shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40">
                DANGER ZONE • SERAH TERIMA APLIKASI KE SEKOLAH
              </span>
              <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#F4E8C1] mt-1">
                Factory Reset &amp; Pembersihan Data Uji Coba Terproteksi
              </h2>
              <p className="text-xs text-[#C8BFA9] mt-1 max-w-2xl leading-relaxed">
                Gunakan panel ini menjelang serah terima resmi aplikasi kepada pihak sekolah untuk membersihkan data testing secara selektif dalam satu{' '}
                <strong>transaksi database atomik</strong>.{' '}
                <strong className="text-rose-300">
                  Proses penghapusan bersifat permanen dan tidak dapat dibatalkan!
                </strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadSummary}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-black/30 text-[#F4E8C1] border border-white/15 hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 w-fit cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang Hitungan</span>
          </button>
        </div>

        {/* WHITELIST PROTECTION BANNER */}
        <div className="p-4 rounded-xl bg-emerald-950/35 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-emerald-300">
                Proteksi Whitelist Wajib Aktif (Tidak Pernah Dihapus):
              </p>
              <p className="text-[#C8BFA9]">
                1) Akun Admin yang sedang login (
                <code className="text-emerald-300">@{currentUser?.username}</code>) &amp; seluruh akun ber-role{' '}
                <strong>ADMIN</strong> ({counts.adminMembersCount ?? 1} akun) &nbsp;•&nbsp; 2) Tabel{' '}
                <strong>Pengaturan Identitas &amp; Kop Surat Sekolah</strong> (
                <code className="text-emerald-300">school_settings</code>) &nbsp;•&nbsp; 3) Catatan{' '}
                <strong>Audit Log Sistem</strong>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* RINGKASAN HASIL RESET TERAKHIR */}
      {lastResetResult && (
        <section className="parchment-card rounded-2xl p-5 border-emerald-500/40 space-y-3 text-xs">
          <p className="font-cinzel font-bold text-sm text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Laporan Eksekusi Factory Reset Terakhir</span>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-black/30 border border-white/10">
              <span className="text-[10px] text-[#A89F91] block">Pinjaman &amp; SBP Dihapus</span>
              <strong className="text-sm text-[#F4E8C1]">
                {lastResetResult.deletedCounts?.loans || 0} pinjaman •{' '}
                {lastResetResult.deletedCounts?.clearanceCertificates || 0} SBP
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-black/30 border border-white/10">
              <span className="text-[10px] text-[#A89F91] block">Log Pengunjung Dihapus</span>
              <strong className="text-sm text-[#F4E8C1]">
                {lastResetResult.deletedCounts?.visitorLogs || 0} kunjungan
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-black/30 border border-white/10">
              <span className="text-[10px] text-[#A89F91] block">Anggota Uji Coba Dihapus</span>
              <strong className="text-sm text-[#F4E8C1]">
                {lastResetResult.deletedCounts?.members || 0} akun
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-black/30 border border-white/10">
              <span className="text-[10px] text-[#A89F91] block">Katalog Buku Dihapus</span>
              <strong className="text-sm text-[#F4E8C1]">
                {lastResetResult.deletedCounts?.books || 0} buku
              </strong>
            </div>
          </div>
          <p className="text-[11px] text-[#A89F91]">
            Sequence reset: {(lastResetResult.resetSequences || []).length} • File gambar orphan dibersihkan:{' '}
            {lastResetResult.cleanedOrphanFilesCount || 0} • Tercatat resmi pada Audit Log Sistem.
          </p>
        </section>
      )}

      {/* LANGKAH 1: BACKUP SEBELUM RESET */}
      <section className="parchment-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="text-[10px] font-cinzel font-bold uppercase tracking-widest text-[#D4AF37]">
              LANGKAH PENGAMANAN 1 (SANGAT DISARANKAN)
            </span>
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#F4E8C1] mt-0.5 flex items-center gap-2">
              <Database className="w-4 h-4 text-[#D4AF37]" />
              <span>Download Backup Penuh Data Sebelum Reset</span>
            </h3>
            <p className="text-xs text-[#A89F91] mt-0.5">
              Mengunduh arsip lengkap seluruh tabel (Pengaturan Sekolah, Anggota tanpa password hash, Buku, Peminjaman, Buku Tamu, Jurnal, Ulasan, dan Surat Bebas Pustaka) dalam format <code>.json</code>.
            </p>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadBackup}
              disabled={isDownloadingBackup}
              className="px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/45 hover:bg-emerald-500/30 transition-all inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>
                {isDownloadingBackup
                  ? 'Menyiapkan Backup JSON...'
                  : 'Download Backup Data Sebelum Reset'}
              </span>
            </button>
            {lastBackupTime && (
              <span className="text-[11px] text-emerald-400">
                ✓ Backup terakhir diunduh pukul {lastBackupTime}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* LANGKAH 2: CHECKLIST PEMBERSIHAN SELEKTIF */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <span className="text-[10px] font-cinzel font-bold uppercase tracking-widest text-rose-400">
              LANGKAH 2 • PILIH MODUL YANG AKAN DIBERSIHKAN
            </span>
            <h3 className="font-cinzel text-base sm:text-lg font-bold text-[#F4E8C1] mt-0.5">
              Checklist Pembersihan Data Selektif ({selectedCount} / 4 Modul Dipilih)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectAllDemoModules}
              className="px-3.5 py-2 rounded-xl text-xs font-cinzel font-bold bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25 cursor-pointer"
            >
              Pilih Semua Data Uji Coba
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] border border-white/10 hover:text-[#F4E8C1] cursor-pointer"
              >
                Bersihkan Pilihan
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {moduleItems.map((item) => {
            const checked = Boolean(modules[item.key]);
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleModule(item.key)}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                  checked
                    ? 'bg-rose-950/30 border-rose-500/55 shadow-md'
                    : 'bg-black/25 border-[#D4AF37]/20 hover:border-[#D4AF37]/45'
                }`}
              >
                <div className="pt-0.5 shrink-0">
                  {checked ? (
                    <CheckSquare className="w-5 h-5 text-rose-400" />
                  ) : (
                    <Square className="w-5 h-5 text-[#A89F91]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <span className="font-cinzel font-bold text-xs sm:text-sm text-[#F4E8C1]">
                      {item.title}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#A89F91] leading-relaxed">{item.desc}</p>
                  <span className="inline-block text-[10px] font-mono px-2 py-0.5 rounded-md bg-black/35 border border-white/10 text-emerald-300 mt-1">
                    Data saat ini: {item.countLabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-rose-300/90 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Tindakan ini memerlukan re-autentikasi Password Admin dan kalimat konfirmasi persis.
            </span>
          </p>

          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={openConfirmModal}
            className={`px-6 py-3 rounded-xl text-xs sm:text-sm font-cinzel font-bold inline-flex items-center justify-center gap-2 transition-all shadow-lg ${
              selectedCount > 0
                ? 'bg-rose-600 text-white hover:bg-rose-500 cursor-pointer'
                : 'bg-white/5 text-[#A89F91] border border-white/10 cursor-not-allowed'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            <span>Jalankan Factory Reset ({selectedCount} Modul)</span>
          </button>
        </div>
      </section>

      {/* RIWAYAT AUDIT LOG SISTEM */}
      <section className="parchment-card rounded-2xl p-6 space-y-4">
        <div className="border-b border-[#D4AF37]/20 pb-3 flex items-center justify-between">
          <div>
            <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
              <History className="w-4 h-4 text-[#D4AF37]" />
              <span>Audit Log Pemeliharaan &amp; Administrasi Sistem ({auditLogs.length})</span>
            </h3>
            <p className="text-[11px] text-[#A89F91]">
              Catatan permanen setiap perubahan Pengaturan Sekolah, Reset Password, Import Excel, Backup, dan Factory Reset.
            </p>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-[#A89F91] text-center py-6">
            Belum ada riwayat aktivitas pemeliharaan sistem yang tercatat.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/20 text-[#D4AF37] font-cinzel text-[11px] uppercase">
                  <th className="py-2.5 px-3">Waktu</th>
                  <th className="py-2.5 px-3">Aksi</th>
                  <th className="py-2.5 px-3">Pelaksana</th>
                  <th className="py-2.5 px-3">Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/10">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#D4AF37]/[0.04]">
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#A89F91] whitespace-nowrap">
                      {formatAuditDate(log.createdAt)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          log.action === 'FACTORY_RESET'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : log.action === 'DOWNLOAD_BACKUP'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-[#D4AF37]/15 text-[#D4AF37] border-[#D4AF37]/35'
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#F4E8C1] whitespace-nowrap">
                      {log.actorName}{' '}
                      <span className="text-[10px] font-mono text-[#A89F91]">
                        (@{log.actorUsername})
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#C8BFA9]">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL VERIFIKASI GANDA FACTORY RESET */}
      {isConfirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Keamanan Factory Reset"
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleExecuteFactoryReset}
            className="w-full max-w-lg rounded-2xl border-2 border-rose-500/60 p-6 sm:p-7 space-y-5 relative shadow-2xl"
            style={{ backgroundColor: 'var(--theme-surface)' }}
          >
            <button
              type="button"
              onClick={() => !isExecutingReset && setIsConfirmModalOpen(false)}
              aria-label="Tutup"
              className="absolute top-4 right-4 p-2 rounded-full bg-black/30 border border-white/10 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-400 shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-cinzel text-lg font-bold text-rose-300">
                  Verifikasi Ganda Factory Reset
                </h3>
                <p className="text-xs text-[#A89F91] mt-0.5">
                  Penghapusan data terpilih bersifat <strong>PERMANEN</strong> dan dieksekusi dalam transaksi database atomik.
                </p>
              </div>
            </div>

            {/* Daftar modul yang akan dihapus */}
            <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/35 space-y-1.5 text-xs">
              <p className="font-bold text-rose-300">Modul yang akan dibersihkan permanen:</p>
              <ul className="list-disc list-inside text-rose-100/90 space-y-1 text-[11px]">
                {modules.clearLoans && (
                  <li>
                    Seluruh transaksi peminjaman, pengembalian, denda &amp; surat bebas pustaka (
                    {counts.loansCount ?? 0} pinjaman)
                  </li>
                )}
                {modules.clearVisitors && (
                  <li>
                    Seluruh log buku tamu / presensi pengunjung ({counts.visitorsCount ?? 0} log)
                  </li>
                )}
                {modules.clearMembers && (
                  <li>
                    Seluruh data siswa &amp; guru non-admin ({counts.nonAdminMembersCount ?? 0}{' '}
                    akun)
                  </li>
                )}
                {modules.clearBooks && (
                  <li>
                    Seluruh katalog buku &amp; eksemplar ({counts.booksCount ?? 0} judul buku)
                  </li>
                )}
              </ul>
              <p className="text-[11px] text-emerald-300 pt-1">
                ✓ Aman: Akun Admin (@{currentUser?.username}) &amp; Pengaturan Sekolah tidak dihapus.
              </p>
            </div>

            {/* Verifikasi 1: Password Akun Admin */}
            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                1. PASSWORD AKUN ADMIN AKTIF (@{currentUser?.username}):
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Masukkan password admin untuk re-autentikasi"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1] focus:outline-none focus:border-rose-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
                  aria-label="Tampilkan password"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Verifikasi 2: Ketik Kalimat Persis */}
            <div>
              <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                2. KETIK KALIMAT KONFIRMASI PERSIS:
              </label>
              <div className="mb-1.5 px-3 py-1.5 rounded-lg bg-black/40 border border-rose-500/35 text-xs font-mono font-bold text-rose-300 select-all">
                {CONFIRM_PHRASE}
              </div>
              <input
                type="text"
                required
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
                placeholder={`Ketik persis: ${CONFIRM_PHRASE}`}
                className="w-full px-3 py-2.5 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1] focus:outline-none focus:border-rose-400"
              />
              {confirmInput.length > 0 && confirmInput !== CONFIRM_PHRASE && (
                <p className="text-[11px] text-rose-400 mt-1">
                  Kalimat konfirmasi belum cocok 100% (perhatikan huruf kapital dan spasi).
                </p>
              )}
            </div>

            {modalError && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/45 text-xs text-rose-200">
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={isExecutingReset}
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!isConfirmReady}
                className={`px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold inline-flex items-center gap-1.5 transition-all ${
                  isConfirmReady
                    ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-lg cursor-pointer'
                    : 'bg-white/10 text-[#A89F91] cursor-not-allowed'
                }`}
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {isExecutingReset ? 'Menjalankan Reset...' : 'Ya, Hapus Data Permanen'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
