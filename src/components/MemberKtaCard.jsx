import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  CalendarDays,
  CreditCard,
  Download,
  FileText,
  QrCode,
  Sparkles
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import {
  buildKtaThemePalette,
  computeKtaValidity,
  downloadKtaPng,
  downloadKtaSinglePdf,
  generateQrDataUrl,
  getMemberClassDisplay,
  getMemberInitials,
  getMemberQrValue,
  getMemberRoleLabel
} from '../utils/ktaUtils';
import {
  normalizeSchoolSettings,
  resolveKtaValidityText,
  rgbaFromHex
} from '../utils/schoolSettingsUtils';

export default function MemberKtaCard({
  member,
  variant,
  showActions = true,
  compact = false,
  settingsOverride = null,
  onDownloaded
}) {
  const { isModern } = useTheme();
  const { settings: contextSettings } = useSchoolSettings();
  const school = normalizeSchoolSettings(settingsOverride || contextSettings);
  const resolvedVariant = variant || (isModern ? 'modern' : 'classic');
  const palette = buildKtaThemePalette(school, resolvedVariant);

  const [qrUrl, setQrUrl] = useState('');
  const [isDownloadingPng, setIsDownloadingPng] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [feedback, setFeedback] = useState('');

  const qrValue = getMemberQrValue(member);
  const validity = computeKtaValidity(member);
  const validityText = resolveKtaValidityText(member, school, validity);
  const initials = getMemberInitials(member?.name || member?.nama);
  const roleLabel = getMemberRoleLabel(member);
  const classDisplay = getMemberClassDisplay(member);
  const displayName = member?.name || member?.nama || 'Anggota Perpustakaan';
  const cardId = member?.cardCode || member?.guildId || member?.username || '-';
  const nisn = member?.nisn || '-';

  useEffect(() => {
    let active = true;
    if (!qrValue) {
      setQrUrl('');
      return undefined;
    }
    generateQrDataUrl(qrValue, { width: 280, margin: 2 })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrValue]);

  const handleDownloadPng = async () => {
    if (!member || isDownloadingPng) return;
    setIsDownloadingPng(true);
    setFeedback('');
    try {
      await downloadKtaPng(member, {
        variant: resolvedVariant,
        qrDataUrl: qrUrl,
        schoolSettings: school
      });
      setFeedback('KTA Digital (PNG resolusi tinggi) berhasil diunduh.');
      onDownloaded?.('png', member);
    } catch (err) {
      setFeedback(err?.message || 'Gagal mengunduh KTA PNG.');
    } finally {
      setIsDownloadingPng(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!member || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setFeedback('');
    try {
      await downloadKtaSinglePdf(member, {
        variant: resolvedVariant,
        schoolSettings: school
      });
      setFeedback('KTA Digital (PDF ukuran kartu CR80) berhasil diunduh.');
      onDownloaded?.('pdf', member);
    } catch (err) {
      setFeedback(err?.message || 'Gagal mengunduh KTA PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!member) return null;

  return (
    <div className="space-y-3">
      {/* KARTU TANDA ANGGOTA RESPONSIVE (CR80 PROPORTION — DINAMIS SESUAI PENGATURAN SEKOLAH) */}
      <div
        className={`relative rounded-2xl overflow-hidden border shadow-2xl select-none transition-all ${
          compact ? 'max-w-md' : 'max-w-xl'
        } w-full`}
        style={{
          background: palette.cardGradient,
          borderColor: palette.borderColor
        }}
      >
        {/* Top Accent Line */}
        <div
          className="h-1.5 w-full"
          style={{
            background: palette.stripeGradient
          }}
        />

        {/* Header Sekolah Dinamis */}
        <div
          className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 border-b"
          style={{
            backgroundColor: palette.headerBg,
            borderColor: rgbaFromHex(palette.accentLight, 0.28)
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            {school.logo_sekolah ? (
              <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
                <img
                  src={school.logo_sekolah}
                  alt={`Logo ${school.nama_sekolah}`}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-md"
                style={{
                  backgroundColor: palette.accent,
                  color: '#FFFFFF'
                }}
              >
                <Sparkles className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p
                className="text-[9px] sm:text-[10px] font-bold tracking-[0.16em] uppercase truncate"
                style={{ color: palette.accentLight }}
              >
                Kartu Tanda Anggota Perpustakaan
              </p>
              <h3 className="text-sm sm:text-base font-extrabold tracking-wide text-white truncate uppercase">
                {school.nama_sekolah}
              </h3>
              <p className="text-[10px] text-slate-300 truncate">
                {school.nama_perpustakaan}
                {school.npsn ? ` • NPSN ${school.npsn}` : ''}
              </p>
            </div>
          </div>

          <span
            className="px-2.5 py-1 rounded-full text-[9px] sm:text-[10px] font-bold tracking-wider border shrink-0"
            style={{
              backgroundColor: rgbaFromHex(palette.accent, 0.28),
              borderColor: palette.accentLight,
              color: '#FFFFFF'
            }}
          >
            {roleLabel}
          </span>
        </div>

        {/* Body: Identitas + QR Code */}
        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          {/* Kolom Kiri: Avatar & Identitas */}
          <div className="sm:col-span-8 space-y-3.5 min-w-0">
            <div className="flex items-center gap-3.5">
              {/* Avatar Default / Inisial */}
              <div
                className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-2xl flex flex-col items-center justify-center shrink-0 border-2 shadow-inner"
                style={{
                  backgroundColor: rgbaFromHex(palette.accent, 0.22),
                  borderColor: palette.accentLight
                }}
              >
                <span className="text-xl sm:text-2xl font-extrabold tracking-wider text-white">
                  {initials}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <span
                  className="text-[9px] font-bold tracking-widest uppercase block"
                  style={{ color: palette.accentLight }}
                >
                  Nama Lengkap
                </span>
                <p className="text-base sm:text-lg font-extrabold text-white leading-snug truncate">
                  {displayName}
                </p>
                <p className="text-xs text-slate-200/90 truncate mt-0.5">{classDisplay}</p>
              </div>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-left">
              <div
                className="px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.3)',
                  borderColor: 'rgba(255, 255, 255, 0.14)'
                }}
              >
                <span className="text-[9px] uppercase tracking-wider text-slate-300/80 block">
                  NISN
                </span>
                <span
                  className="text-xs sm:text-sm font-mono font-bold block truncate"
                  style={{ color: '#6EE7B7' }}
                >
                  {nisn}
                </span>
              </div>

              <div
                className="px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.3)',
                  borderColor: 'rgba(255, 255, 255, 0.14)'
                }}
              >
                <span className="text-[9px] uppercase tracking-wider text-slate-300/80 block">
                  ID Anggota
                </span>
                <span
                  className="text-xs sm:text-sm font-mono font-bold block truncate"
                  style={{ color: palette.accentSoft }}
                >
                  {cardId}
                </span>
              </div>
            </div>

            {/* Masa Berlaku Strip */}
            <div
              className="px-3 py-2 rounded-xl flex flex-wrap items-center justify-between gap-2 text-[11px] border"
              style={{
                backgroundColor: 'rgba(0, 0, 0, 0.38)',
                borderColor: rgbaFromHex(palette.accentLight, 0.3)
              }}
            >
              <span className="flex items-center gap-1.5 text-slate-200 min-w-0">
                <CalendarDays className="w-3.5 h-3.5 shrink-0" style={{ color: '#FCD34D' }} />
                <span className="truncate">
                  Berlaku: <strong className="text-white">{validityText}</strong>
                </span>
              </span>
              <span
                className="inline-flex items-center gap-1 text-[10px] font-bold shrink-0"
                style={{ color: '#6EE7B7' }}
              >
                <BadgeCheck className="w-3.5 h-3.5" />
                Aktif
              </span>
            </div>
          </div>

          {/* Kolom Kanan: QR Code Kontras Tinggi (Pure White Box) */}
          <div className="sm:col-span-4 flex flex-col items-center justify-center">
            <div className="bg-white rounded-2xl p-2.5 shadow-lg border border-slate-200 flex flex-col items-center w-full max-w-[165px]">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`QR Code KTA ${displayName}`}
                  className="w-32 h-32 sm:w-28 sm:h-28 object-contain"
                />
              ) : (
                <div className="w-28 h-28 flex items-center justify-center text-slate-400">
                  <QrCode className="w-10 h-10 animate-pulse" />
                </div>
              )}
              <span className="text-[9px] font-bold tracking-wider text-slate-800 uppercase mt-1">
                Scan QR Anggota
              </span>
              <span
                className="text-[10px] font-mono font-bold truncate max-w-full"
                style={{ color: palette.accent }}
              >
                {qrValue}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Tombol Unduh KTA (PNG & PDF) */}
      {showActions && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={isDownloadingPng}
              className="px-4 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center gap-1.5 shadow disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloadingPng ? 'Menyiapkan PNG...' : 'Download KTA (PNG)'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="px-4 py-2 rounded-xl text-xs font-cinzel font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 transition-all flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isDownloadingPdf ? 'Menyiapkan PDF...' : 'Download KTA (PDF)'}</span>
            </button>

            <span className="text-[11px] text-[#A89F91] flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Siap dipindai di Kiosk Presensi &amp; Meja Sirkulasi</span>
            </span>
          </div>

          {feedback && (
            <p className="text-xs text-emerald-400 font-medium">{feedback}</p>
          )}
        </div>
      )}
    </div>
  );
}
