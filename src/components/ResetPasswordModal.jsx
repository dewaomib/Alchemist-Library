import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Dices,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
  X
} from 'lucide-react';
import { api } from '../lib/apiClient';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import {
  buildResetLoginInfoText,
  generateReadablePassword,
  resolveDefaultMemberPassword
} from '../utils/passwordUtils';

export default function ResetPasswordModal({
  isOpen,
  members = [],
  onClose,
  onSuccess
}) {
  const { settings: schoolSettings } = useSchoolSettings();
  const [mode, setMode] = useState('default'); // 'default' | 'custom' | 'random'
  const [customPassword, setCustomPassword] = useState('');
  const [showPassword, setShowPassword] = useState(true);
  const [uniqueRandomPerUser, setUniqueRandomPerUser] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetResults, setResetResults] = useState(null);
  const [copiedId, setCopiedId] = useState('');

  const targetList = Array.isArray(members) ? members : members ? [members] : [];
  const isBulk = targetList.length > 1;
  const singleMember = targetList.length === 1 ? targetList[0] : null;

  useEffect(() => {
    if (isOpen) {
      setMode('default');
      setCustomPassword('');
      setShowPassword(true);
      setUniqueRandomPerUser(true);
      setErrorMsg('');
      setResetResults(null);
      setCopiedId('');
    }
  }, [isOpen, targetList.length]);

  if (!isOpen || targetList.length === 0) return null;

  const handleGenerateRandom = () => {
    const generated = generateReadablePassword(8);
    setMode('custom');
    setCustomPassword(generated);
    setShowPassword(true);
    setErrorMsg('');
  };

  const handleSubmitReset = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (mode === 'custom' && customPassword.trim().length < 6) {
      setErrorMsg('Password baru manual minimal 6 karakter.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const res = await api.resetMemberPasswords({
        userIds: targetList.map((m) => m.id),
        mode,
        customPassword: mode === 'custom' ? customPassword.trim() : undefined,
        uniqueRandomPerUser
      });
      const list = res?.results || [];
      setResetResults(list);
      onSuccess?.(list);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal mereset password anggota.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyText = async (text, key = 'all') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? '' : prev)), 2500);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? '' : prev)), 2500);
    }
  };

  const defaultPreview = singleMember
    ? resolveDefaultMemberPassword(singleMember)
    : 'NISN masing-masing siswa (fallback: username)';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reset Password Anggota"
      className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        className="w-full max-w-xl rounded-2xl border p-6 sm:p-7 space-y-5 relative shadow-2xl max-h-[92vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: 'var(--theme-border-strong)'
        }}
      >
        <button
          type="button"
          onClick={() => !isSubmitting && onClose?.()}
          aria-label="Tutup"
          className="absolute top-4 right-4 p-2 rounded-full bg-black/30 border border-white/10 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* HEADER */}
        <div className="flex items-start gap-3 pr-8">
          <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/45 flex items-center justify-center text-[#D4AF37] shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-cinzel text-lg font-bold text-[#F4E8C1]">
              {resetResults
                ? 'Password Berhasil Direset!'
                : isBulk
                  ? `Reset Password Massal (${targetList.length} Anggota)`
                  : 'Reset Password Anggota'}
            </h3>
            <p className="text-xs text-[#A89F91] mt-0.5">
              {resetResults
                ? 'Password baru telah disimpan dalam bentuk hash aman (bcrypt). Salin info login di bawah untuk dibagikan.'
                : isBulk
                  ? `Mengatur ulang kata sandi untuk ${targetList.length} anggota yang dicentang.`
                  : `${singleMember?.name || ''} • NISN: ${singleMember?.nisn || '-'} (@${
                      singleMember?.username || ''
                    })`}
            </p>
          </div>
        </div>

        {/* STAGE 2: RINGKASAN HASIL RESET + SALIN INFO LOGIN */}
        {resetResults ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Berhasil mereset <strong>{resetResults.length}</strong> akun dan tercatat di Audit Log sistem.
              </span>
            </div>

            {resetResults.length === 1 ? (
              <div className="p-4 rounded-xl bg-black/30 border border-[#D4AF37]/30 space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[#A89F91]">Nama Siswa:</span>
                  <span className="font-bold text-[#F4E8C1]">{resetResults[0].nama}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A89F91]">NISN:</span>
                  <span className="font-mono text-emerald-400">{resetResults[0].nisn || '-'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#A89F91]">Username Login:</span>
                  <span className="font-mono text-[#D4AF37]">@{resetResults[0].username}</span>
                </div>
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[#A89F91]">Password Baru:</span>
                  <span className="px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 font-mono text-sm font-extrabold text-emerald-300 tracking-wider select-all">
                    {resetResults[0].newPassword}
                  </span>
                </div>
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-[#D4AF37]/25 bg-black/30">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#1E1916] border-b border-[#D4AF37]/20 text-[#D4AF37] font-cinzel text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">Nama Siswa</th>
                      <th className="py-2 px-3">NISN / Username</th>
                      <th className="py-2 px-3">Password Baru</th>
                      <th className="py-2 px-2 text-right">Salin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {resetResults.map((row) => (
                      <tr key={row.id} className="hover:bg-white/5">
                        <td className="py-2 px-3 font-semibold text-[#F4E8C1]">{row.nama}</td>
                        <td className="py-2 px-3 font-mono text-[11px] text-[#A89F91]">
                          {row.nisn !== '-' ? row.nisn : `@${row.username}`}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-emerald-300 select-all">
                          {row.newPassword}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                buildResetLoginInfoText([row], schoolSettings?.nama_sekolah),
                                row.id
                              )
                            }
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-[#D4AF37]/20 text-[#D4AF37] cursor-pointer"
                            title="Salin info login siswa ini"
                          >
                            {copiedId === row.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    buildResetLoginInfoText(resetResults, schoolSettings?.nama_sekolah),
                    'all'
                  )
                }
                className="px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/45 hover:bg-emerald-500/30 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedId === 'all' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Info Login Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>
                      {resetResults.length > 1
                        ? `Salin Semua Info Login (${resetResults.length})`
                        : 'Salin Info Login'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 cursor-pointer"
              >
                Selesai &amp; Tutup
              </button>
            </div>
          </div>
        ) : (
          /* STAGE 1: PILIH METODE RESET PASSWORD */
          <form onSubmit={handleSubmitReset} className="space-y-4">
            {isBulk && (
              <div className="p-3 rounded-xl bg-black/30 border border-[#D4AF37]/20 text-xs flex items-center gap-2">
                <Users className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span className="text-[#C8BFA9]">
                  Target: <strong className="text-[#F4E8C1]">{targetList.length} akun</strong> (
                  {targetList
                    .slice(0, 3)
                    .map((m) => m.name)
                    .join(', ')}
                  {targetList.length > 3 ? ` +${targetList.length - 3} lainnya` : ''})
                </span>
              </div>
            )}

            {/* OPSI 1: RESET KE PASSWORD DEFAULT (NISN) */}
            <label
              onClick={() => setMode('default')}
              className={`block p-4 rounded-xl border cursor-pointer transition-all ${
                mode === 'default'
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37] shadow'
                  : 'bg-black/25 border-white/10 hover:border-[#D4AF37]/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="resetMode"
                  checked={mode === 'default'}
                  onChange={() => setMode('default')}
                  className="mt-1 accent-[#D4AF37]"
                />
                <div className="space-y-1 text-xs">
                  <p className="font-cinzel font-bold text-sm text-[#F4E8C1]">
                    1. Reset ke Password Default (NISN Siswa)
                  </p>
                  <p className="text-[#A89F91] leading-relaxed">
                    Mengatur ulang kata sandi menggunakan nomor <strong>NISN</strong> siswa tersebut (atau username jika anggota tidak memiliki NISN).
                  </p>
                  <p className="text-[11px] font-mono text-emerald-400 pt-0.5">
                    Password Default: <strong>{defaultPreview}</strong>
                  </p>
                </div>
              </div>
            </label>

            {/* OPSI 2: BUAT PASSWORD BARU MANUAL / ACAK 8 KARAKTER */}
            <div
              onClick={() => {
                if (mode === 'default') setMode('custom');
              }}
              className={`p-4 rounded-xl border cursor-pointer transition-all space-y-3 ${
                mode === 'custom' || mode === 'random'
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37] shadow'
                  : 'bg-black/25 border-white/10 hover:border-[#D4AF37]/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="resetMode"
                  checked={mode === 'custom' || mode === 'random'}
                  onChange={() => setMode('custom')}
                  className="mt-1 accent-[#D4AF37]"
                />
                <div className="flex-1 space-y-1 text-xs">
                  <p className="font-cinzel font-bold text-sm text-[#F4E8C1]">
                    2. Buat Password Baru / Generate Password Acak
                  </p>
                  <p className="text-[#A89F91]">
                    Isi password manual minimal 6 karakter atau tekan tombol Generate untuk menghasilkan 8 karakter alfanumerik yang mudah dibaca.
                  </p>
                </div>
              </div>

              {(mode === 'custom' || mode === 'random') && (
                <div className="pl-7 space-y-3">
                  {isBulk && (
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('random');
                          setUniqueRandomPerUser(true);
                        }}
                        className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          mode === 'random'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45'
                            : 'bg-black/30 text-[#A89F91] border-white/10'
                        }`}
                      >
                        Acak Unik per Siswa (8 Karakter)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          mode === 'custom'
                            ? 'bg-[#D4AF37]/20 text-[#F4E8C1] border-[#D4AF37]/50'
                            : 'bg-black/30 text-[#A89F91] border-white/10'
                        }`}
                      >
                        Satu Password Manual / Acak Bersama
                      </button>
                    </div>
                  )}

                  {mode === 'custom' ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Lock className="w-3.5 h-3.5 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={customPassword}
                          onChange={(e) => setCustomPassword(e.target.value)}
                          placeholder="Ketik password baru (min. 6 karakter)"
                          className="w-full pl-8 pr-9 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={handleGenerateRandom}
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        <span>Generate Password Acak</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2">
                      Setiap siswa akan memperoleh password acak unik 8 karakter (tanpa karakter ambigu 0/O/1/l/I) yang dapat langsung disalin pada ringkasan hasil.
                    </p>
                  )}
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-[11px] text-[#A89F91] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tersimpan terenkripsi (bcrypt hash)</span>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-1.5 shadow disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Memproses...' : 'Terapkan Reset Password'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
