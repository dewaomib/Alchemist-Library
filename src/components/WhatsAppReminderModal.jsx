import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  MessageCircle,
  Phone,
  Save,
  Send,
  UserRound,
  Users,
  Wallet,
  X
} from 'lucide-react';
import { formatDateID, getContactOptions } from '../utils/loanUtils';
import {
  buildLoanReminderTemplate,
  getDueStatusIndicator,
  normalizeWhatsAppPhone,
  whatsappService
} from '../services/whatsappService';
import { api } from '../lib/apiClient';
import { useSchoolSettings } from '../context/SchoolSettingsContext';

export default function WhatsAppReminderModal({
  isOpen,
  onClose,
  loan,
  book,
  member,
  onMemberPhoneSaved,
  onSent
}) {
  const { settings: schoolSettings } = useSchoolSettings();
  const [customPhone, setCustomPhone] = useState('');
  const [savedPhoneOverride, setSavedPhoneOverride] = useState('');
  const [isSavingPhone, setIsSavingPhone] = useState(false);

  const effectiveMember = useMemo(() => {
    if (!member && !savedPhoneOverride) return member;
    if (!savedPhoneOverride) return member;
    return { ...(member || {}), phone: savedPhoneOverride };
  }, [member, savedPhoneOverride]);

  const effectiveLoan = useMemo(() => {
    if (!loan || !savedPhoneOverride) return loan;
    return { ...loan, borrowerPhone: savedPhoneOverride };
  }, [loan, savedPhoneOverride]);

  const contactOptions = useMemo(
    () => getContactOptions(effectiveLoan, effectiveMember),
    [effectiveLoan, effectiveMember]
  );

  const [recipientId, setRecipientId] = useState('student');
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');

  const timing = loan ? getDueStatusIndicator(loan) : null;

  useEffect(() => {
    if (!isOpen || !loan) return;
    setSavedPhoneOverride('');
    setCustomPhone(
      normalizeWhatsAppPhone(loan.borrowerPhone || member?.phone || '') || ''
    );
    const first = contactOptions[0]?.id || 'student';
    setRecipientId(first);
    setFeedback('');
    setMessage('');
  }, [isOpen, loan?.id]);

  useEffect(() => {
    if (!isOpen || !loan) return;
    const recipient =
      contactOptions.find((option) => option.id === recipientId) ||
      contactOptions[0] || { id: 'student' };
    const dynamicLibraryName = schoolSettings?.nama_sekolah
      ? `${schoolSettings.nama_perpustakaan || 'Perpustakaan'} ${schoolSettings.nama_sekolah}`
      : undefined;
    setMessage(
      buildLoanReminderTemplate({
        loan: effectiveLoan,
        book,
        member: effectiveMember,
        recipient: recipient.id,
        libraryName: dynamicLibraryName
      })
    );
  }, [
    isOpen,
    loan?.id,
    recipientId,
    book?.id,
    effectiveMember,
    effectiveLoan,
    contactOptions,
    schoolSettings?.nama_sekolah,
    schoolSettings?.nama_perpustakaan
  ]);

  const selectedContact =
    contactOptions.find((option) => option.id === recipientId) || contactOptions[0];

  if (!isOpen || !loan) return null;

  const targetPhone =
    selectedContact?.phone || normalizeWhatsAppPhone(customPhone);

  const handleSaveMemberPhone = async () => {
    const normalized = normalizeWhatsAppPhone(customPhone);
    if (!normalized) {
      setFeedback('Masukkan nomor WhatsApp valid (contoh: 6281234567890 atau 081234567890).');
      return;
    }
    const targetUserId = member?.id || loan?.borrowerId || loan?.profileId;
    if (!targetUserId) {
      setSavedPhoneOverride(normalized);
      setFeedback(`Nomor WhatsApp +${normalized} siap digunakan.`);
      return;
    }

    setIsSavingPhone(true);
    setFeedback('');
    try {
      const res = await api.updateUser(targetUserId, { phone: normalized });
      setSavedPhoneOverride(res?.user?.phone || normalized);
      setCustomPhone(res?.user?.phone || normalized);
      onMemberPhoneSaved?.(res?.user);
      setFeedback(`Nomor WhatsApp anggota (${res?.user?.phone || normalized}) berhasil disimpan ke database.`);
    } catch (err) {
      setSavedPhoneOverride(normalized);
      setFeedback(
        err?.message || `Nomor +${normalized} digunakan untuk sesi ini (gagal simpan otomatis).`
      );
    } finally {
      setIsSavingPhone(false);
    }
  };

  const handleSendWhatsApp = async () => {
    if (!targetPhone) {
      setFeedback('Nomor WhatsApp penerima belum tersedia. Isi nomor WA (628xxx) terlebih dahulu.');
      return;
    }

    const result = await whatsappService.sendReminder({
      phone: targetPhone,
      message,
      metadata: {
        loanId: loan.id,
        borrowerId: loan.borrowerId,
        recipient: selectedContact?.id || 'student',
        overdueDays: timing?.overdueDays || 0,
        estimatedFine: timing?.fineAmount || 0
      },
      openInBrowser: true
    });

    if (!result.ok) {
      setFeedback(result.error || 'Gagal menyiapkan pengiriman WhatsApp.');
      return;
    }

    setFeedback(
      `WhatsApp dibuka untuk +${result.phone} via ${result.provider === 'wa_me' ? 'wa.me' : 'Gateway API'}. Tekan Kirim pada aplikasi WhatsApp.`
    );
    onSent?.({
      loan,
      recipient: selectedContact || { id: 'student', phone: result.phone },
      message,
      result
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setFeedback('Template pesan pengingat berhasil disalin ke clipboard.');
    } catch {
      setFeedback('Browser memblokir clipboard. Silakan salin teks secara manual.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kirim Pengingat WhatsApp"
      className="fixed inset-0 z-[68] bg-black/85 backdrop-blur-md flex items-start sm:items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl my-4 overflow-hidden"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: '#25D366',
          boxShadow: 'var(--theme-shadow-modal)'
        }}
      >
        <header
          className="px-4 sm:px-6 py-4 border-b flex items-start justify-between gap-3"
          style={{
            borderColor: 'var(--theme-border)',
            backgroundColor: 'var(--theme-surface-alt)'
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#25D366]/15 border border-[#25D366]/45 text-[#25D366] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-cinzel font-bold text-lg text-[#F4E8C1]">
                Kirim Pengingat WhatsApp
              </h2>
              <p className="text-[11px] sm:text-xs text-[#A89F91] mt-0.5">
                Template otomatis berisi Nama Siswa, Judul Buku, Tanggal Pinjam, Jatuh Tempo &amp; Estimasi Denda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-black/30 border border-white/10 text-[#A89F91] hover:text-[#F4E8C1] hover:border-[#25D366]/50 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-4 sm:p-6 space-y-4">
          {/* Ringkasan Peminjaman & Estimasi Denda */}
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-cinzel font-bold text-sm text-[#F4E8C1]">
                {book?.title || loan.bookTitle}
              </h3>
              {timing && (
                <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${timing.badgeClass}`}>
                  {timing.label}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#A89F91]">
              <span>
                Peminjam: <strong className="text-[#F4E8C1]">{loan.borrowerName || loan.requesterName}</strong>
              </span>
              <span>
                Kelas: <strong className="text-[#F4E8C1]">{loan.className || '-'}</strong>
              </span>
              <span>
                Tgl Pinjam: <strong className="text-[#F4E8C1]">{loan.borrowedDate || '-'}</strong>
              </span>
              <span>
                Jatuh Tempo: <strong className="text-amber-300">{formatDateID(loan.dueDate)}</strong>
              </span>
            </div>

            {timing?.isLate && timing.fineAmount > 0 && (
              <div className="pt-2 border-t border-white/10 flex items-center gap-2 text-xs text-rose-300 font-semibold">
                <Wallet className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  Estimasi Denda Keterlambatan: <strong>{timing.formattedFine}</strong> (
                  {timing.overdueDays} hari keterlambatan)
                </span>
              </div>
            )}
          </div>

          {/* Pilihan Penerima atau Input Nomor WA 628xxx */}
          <div className="space-y-2.5">
            <p className="text-[10px] font-cinzel text-[#D4AF37]">
              NOMOR WHATSAPP PENERIMA (FORMAT 628XXX):
            </p>
            {contactOptions.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {contactOptions.map((option) => {
                  const isActive = recipientId === option.id;
                  const Icon = option.id === 'homeroom' ? Users : UserRound;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setRecipientId(option.id)}
                      className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#25D366]/15 border-[#25D366]/70'
                          : 'bg-black/25 border-white/10 hover:border-[#25D366]/35'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-[10px] font-cinzel font-bold text-[#F4E8C1]">
                        <Icon className="w-3.5 h-3.5 text-[#25D366]" />
                        {option.label}
                        {isActive && <Check className="w-3 h-3 text-[#25D366] ml-auto" />}
                      </span>
                      <span className="block text-[10px] text-[#A89F91] truncate mt-0.5">
                        {option.name}
                      </span>
                      <span className="flex items-center gap-1 text-[10px] font-mono text-emerald-300 mt-0.5">
                        <Phone className="w-2.5 h-2.5" />
                        {option.phone}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Nomor WhatsApp siswa belum tersimpan di database. Masukkan nomor WhatsApp (`628xxx` atau `08xxx`) di bawah lalu simpan agar langsung bisa mengirim pengingat.
                </span>
              </div>
            )}

            {/* Quick Edit / Simpan Nomor WA */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Phone className="w-3.5 h-3.5 text-[#25D366] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="Contoh: 6281234567890 (otomatis dikonversi ke 628xxx)"
                  className="w-full pl-8 pr-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#25D366]/35 text-[#F4E8C1] focus:outline-none focus:border-[#25D366]"
                />
              </div>
              <button
                type="button"
                disabled={isSavingPhone || !customPhone.trim()}
                onClick={handleSaveMemberPhone}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingPhone ? 'Menyimpan...' : 'Simpan No. WA'}</span>
              </button>
            </div>
          </div>

          {/* Template Pesan */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[10px] font-cinzel text-[#D4AF37]">
                TEMPLATE PESAN OTOMATIS (DAPAT DIEDIT):
              </label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-[10px] text-[#A89F91] hover:text-[#F4E8C1] flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                Salin pesan
              </button>
            </div>
            <textarea
              rows={11}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className="w-full p-3 rounded-xl text-[11px] leading-relaxed bg-[#12100E] border border-[#25D366]/30 text-[#F4E8C1] focus:outline-none focus:border-[#25D366]/70"
            />
          </div>

          {feedback && (
            <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300">
              {feedback}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
            <p className="text-[10px] text-[#A89F91] flex items-center gap-1.5">
              <Send className="w-3 h-3" />
              <span>
                Menggunakan <code>wa.me</code> (bebas biaya, siap dihubungkan ke API Gateway).
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 rounded-xl text-xs font-cinzel font-semibold bg-white/5 text-[#F4E8C1] border border-white/10 hover:border-white/25 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleSendWhatsApp}
                disabled={!targetPhone}
                className={`px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold flex items-center gap-1.5 transition-all ${
                  targetPhone
                    ? 'bg-[#25D366] text-[#0B1F12] hover:brightness-110 cursor-pointer'
                    : 'bg-white/10 text-[#A89F91] cursor-not-allowed'
                }`}
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim Pengingat WA</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
