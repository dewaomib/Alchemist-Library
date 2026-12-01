import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Building2,
  CheckCircle2,
  CreditCard,
  Eye,
  FileCheck2,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Stamp,
  Trash2,
  Upload
} from 'lucide-react';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import { useTheme } from '../context/ThemeContext';
import MemberKtaCard from './MemberKtaCard';
import {
  buildSchoolLetterheadConfig,
  DEFAULT_SCHOOL_SETTINGS,
  KTA_COLOR_PRESETS,
  KTA_VALIDITY_PRESETS,
  normalizeHexColor,
  normalizeSchoolSettings,
  readFileAsDataUrl,
  validateSchoolImageFile
} from '../utils/schoolSettingsUtils';

const SAMPLE_PREVIEW_MEMBER = {
  id: 'preview-student',
  name: 'Arya Pratama Kusuma',
  nama: 'Arya Pratama Kusuma',
  nisn: '0081234567',
  username: '0081234567',
  cardCode: 'ARC-234567',
  role: 'siswa',
  jenjang: 'SMK',
  kelas: '11',
  jurusan: 'TKJ',
  className: 'SMK Kelas 11 TKJ'
};

function ImageUploadSlot({
  label,
  helper,
  value,
  onChange,
  onError,
  isTransparentAsset = false,
  badgeText = 'PNG / JPG / WEBP • Maks. 2MB'
}) {
  const inputRef = useRef(null);
  const [fileInfo, setFileInfo] = useState('');

  const handleFilePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateSchoolImageFile(file);
    if (!validation.valid) {
      onError?.(validation.error);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      onChange?.(dataUrl);
      const kb = (file.size / 1024).toFixed(0);
      setFileInfo(`${file.name} (${kb} KB)`);
      onError?.('');
    } catch (err) {
      onError?.(err?.message || 'Gagal membaca berkas gambar.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="p-4 rounded-xl bg-black/25 border border-[#D4AF37]/25 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-cinzel font-bold text-[#F4E8C1]">{label}</h4>
          <p className="text-[11px] text-[#A89F91] mt-0.5">{helper}</p>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 shrink-0">
          {badgeText}
        </span>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3.5">
        {/* Preview Box */}
        <div
          className="w-28 h-24 rounded-xl border border-[#D4AF37]/30 flex items-center justify-center overflow-hidden shrink-0 relative"
          style={
            isTransparentAsset
              ? {
                  backgroundColor: '#F8FAFC',
                  backgroundImage:
                    'linear-gradient(45deg, #E2E8F0 25%, transparent 25%), linear-gradient(-45deg, #E2E8F0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E2E8F0 75%), linear-gradient(-45deg, transparent 75%, #E2E8F0 75%)',
                  backgroundSize: '12px 12px',
                  backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px'
                }
              : { backgroundColor: '#FFFFFF' }
          }
        >
          {value ? (
            <img
              src={value}
              alt={label}
              className="max-w-full max-h-full object-contain p-1.5"
            />
          ) : (
            <div className="text-center px-2 text-slate-400">
              <ImageIcon className="w-6 h-6 mx-auto opacity-60" />
              <span className="text-[10px] block mt-1">Belum ada</span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex-1 w-full space-y-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFilePick}
            className="hidden"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#D4AF37]/15 text-[#F4E8C1] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 inline-flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>{value ? 'Ganti Gambar' : 'Unggah Gambar'}</span>
            </button>

            {value && (
              <button
                type="button"
                onClick={() => {
                  onChange?.('');
                  setFileInfo('');
                }}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25 inline-flex items-center gap-1 cursor-pointer transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>

          {fileInfo ? (
            <p className="text-[11px] text-emerald-400 truncate">Terpilih: {fileInfo}</p>
          ) : value ? (
            <p className="text-[11px] text-emerald-400">
              Gambar aktif &amp; siap ditampilkan di dokumen.
            </p>
          ) : (
            <p className="text-[11px] text-[#A89F91]">
              {isTransparentAsset
                ? 'Disarankan PNG berlatar transparan agar menyatu rapi di atas surat.'
                : 'Disarankan rasio 1:1 (persegi) resolusi jernih.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SchoolSettingsView({ onSaved }) {
  const { isModern } = useTheme();
  const { settings, saveSettings } = useSchoolSettings();

  const [form, setForm] = useState(() => normalizeSchoolSettings(settings));
  const [previewTab, setPreviewTab] = useState('kop'); // 'kop' | 'kta'
  const [ktaPreviewVariant, setKtaPreviewVariant] = useState(isModern ? 'modern' : 'classic');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setForm(normalizeSchoolSettings(settings));
  }, [settings]);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFeedback('');
  };

  const letterheadPreview = useMemo(() => buildSchoolLetterheadConfig(form), [form]);

  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(new Date());
    } catch {
      return '1 Desember 2026';
    }
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!String(form.nama_sekolah || '').trim()) {
      setErrorMsg('Nama sekolah wajib diisi.');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const saved = await saveSettings({
        ...form,
        warna_tema_kta: normalizeHexColor(form.warna_tema_kta, '#1E3A8A')
      });
      setForm(saved);
      setFeedback(
        'Pengaturan identitas & kop surat sekolah berhasil disimpan! KTA Digital dan Surat Bebas Pustaka otomatis diperbarui.'
      );
      onSaved?.(saved);
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal menyimpan pengaturan sekolah ke database.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefaults = () => {
    setForm(normalizeSchoolSettings(DEFAULT_SCHOOL_SETTINGS));
    setFeedback('Form dikembalikan ke nilai default. Klik "Simpan Pengaturan" untuk menerapkan.');
    setErrorMsg('');
  };

  const hasBothLogos = Boolean(letterheadPreview.logoInstansi && letterheadPreview.logoSekolah);
  const singleLogo = letterheadPreview.logoSekolah || letterheadPreview.logoInstansi || '';

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-cinzel tracking-widest uppercase text-[#D4AF37]">
            <Building2 className="w-4 h-4" />
            <span>KONFIGURASI IDENTITAS SEKOLAH &amp; KOP SURAT DINAMIS</span>
          </div>
          <h2 className="font-cinzel text-xl sm:text-2xl font-bold text-[#F4E8C1] mt-1">
            Pengaturan Sekolah, Kop Surat &amp; Tema KTA Digital
          </h2>
          <p className="text-xs text-[#A89F91] mt-1 max-w-2xl leading-relaxed">
            Seluruh data di bawah disimpan secara terpusat di tabel PostgreSQL{' '}
            <code className="text-[#D4AF37]">school_settings</code> dan otomatis mengisi tampilan{' '}
            <strong>KTA Digital</strong> (UI, PNG, PDF satuan &amp; massal A4) serta{' '}
            <strong>Surat Keterangan Bebas Pustaka (PDF)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetToDefaults}
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-white/5 text-[#A89F91] border border-white/10 hover:text-[#F4E8C1] hover:border-[#D4AF37]/40 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Isi Default</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-2 shadow-lg disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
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
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Split Grid: Form (Left) + Real-time Live Preview (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* FORM COLUMN */}
        <form onSubmit={handleSave} className="xl:col-span-7 space-y-6">
          {/* GROUP 1: PROFIL & ALAMAT SEKOLAH */}
          <section className="parchment-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#D4AF37]/20 pb-3">
              <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#D4AF37]" />
                <span>1. Profil &amp; Alamat Resmi Sekolah</span>
              </h3>
              <p className="text-[11px] text-[#A89F91] mt-0.5">
                Digunakan sebagai identitas utama pada header aplikasi, Kop Surat resmi, dan KTA Digital.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NAMA INSTANSI INDUK (BARIS ATAS KOP SURAT):
                </label>
                <input
                  type="text"
                  value={form.nama_instansi_induk}
                  onChange={(e) => setField('nama_instansi_induk', e.target.value)}
                  placeholder="Contoh: PEMERINTAH PROVINSI JAWA BARAT / DINAS PENDIDIKAN"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NAMA SEKOLAH *:
                </label>
                <input
                  type="text"
                  required
                  value={form.nama_sekolah}
                  onChange={(e) => setField('nama_sekolah', e.target.value)}
                  placeholder="Contoh: SMK NEGERI 1 NUSANTARA"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NPSN (NOMOR POKOK SEKOLAH NASIONAL):
                </label>
                <input
                  type="text"
                  value={form.npsn}
                  onChange={(e) => setField('npsn', e.target.value)}
                  placeholder="Contoh: 20212345"
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NAMA PERPUSTAKAAN SEKOLAH:
                </label>
                <input
                  type="text"
                  value={form.nama_perpustakaan}
                  onChange={(e) => setField('nama_perpustakaan', e.target.value)}
                  placeholder="Contoh: PERPUSTAKAAN GRAHA PUSTAKA"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  ALAMAT LENGKAP:
                </label>
                <input
                  type="text"
                  value={form.alamat_lengkap}
                  onChange={(e) => setField('alamat_lengkap', e.target.value)}
                  placeholder="Jl. Merdeka No. 10, Kecamatan..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  KOTA / KABUPATEN:
                </label>
                <input
                  type="text"
                  value={form.kota_kabupaten}
                  onChange={(e) => setField('kota_kabupaten', e.target.value)}
                  placeholder="Contoh: Kota Bandung"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  PROVINSI:
                </label>
                <input
                  type="text"
                  value={form.provinsi}
                  onChange={(e) => setField('provinsi', e.target.value)}
                  placeholder="Contoh: Jawa Barat"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  KODE POS:
                </label>
                <input
                  type="text"
                  value={form.kode_pos}
                  onChange={(e) => setField('kode_pos', e.target.value)}
                  placeholder="Contoh: 40111"
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  TELEPON SEKOLAH:
                </label>
                <input
                  type="text"
                  value={form.telepon}
                  onChange={(e) => setField('telepon', e.target.value)}
                  placeholder="Contoh: (022) 420-1234"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  EMAIL SEKOLAH / PERPUSTAKAAN:
                </label>
                <input
                  type="email"
                  value={form.email_sekolah}
                  onChange={(e) => setField('email_sekolah', e.target.value)}
                  placeholder="perpus@smkn1.sch.id"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  WEBSITE SEKOLAH:
                </label>
                <input
                  type="text"
                  value={form.website}
                  onChange={(e) => setField('website', e.target.value)}
                  placeholder="https://smkn1.sch.id"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </section>

          {/* GROUP 2: PEJABAT PERPUSTAKAAN & GAYA KTA DIGITAL */}
          <section className="parchment-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#D4AF37]/20 pb-3">
              <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                <Award className="w-4 h-4 text-[#D4AF37]" />
                <span>2. Pejabat Perpustakaan &amp; Pengaturan KTA Digital</span>
              </h3>
              <p className="text-[11px] text-[#A89F91] mt-0.5">
                Menentukan penandatangan Surat Bebas Pustaka, warna aksen KTA, dan aturan masa berlaku kartu.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NAMA KEPALA PERPUSTAKAAN:
                </label>
                <input
                  type="text"
                  value={form.nama_kepala_perpustakaan}
                  onChange={(e) => setField('nama_kepala_perpustakaan', e.target.value)}
                  placeholder="Contoh: Dra. Siti Aminah, M.Pd."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-cinzel text-[#D4AF37] mb-1">
                  NIP / NIY KEPALA PERPUSTAKAAN:
                </label>
                <input
                  type="text"
                  value={form.nip_kepala_perpustakaan}
                  onChange={(e) => setField('nip_kepala_perpustakaan', e.target.value)}
                  placeholder="Contoh: NIP. 19780415 200501 2 004"
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {/* Warna Tema KTA */}
              <div className="sm:col-span-2 space-y-2 pt-1">
                <label className="flex items-center gap-1.5 text-[11px] font-cinzel text-[#D4AF37]">
                  <Palette className="w-3.5 h-3.5" />
                  <span>WARNA TEMA AKSEN KTA DIGITAL:</span>
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#12100E] border border-[#D4AF37]/30">
                    <input
                      type="color"
                      value={normalizeHexColor(form.warna_tema_kta, '#1E3A8A')}
                      onChange={(e) => setField('warna_tema_kta', e.target.value.toUpperCase())}
                      aria-label="Pilih warna tema KTA"
                      className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={form.warna_tema_kta}
                      onChange={(e) => setField('warna_tema_kta', e.target.value)}
                      maxLength={7}
                      className="w-20 bg-transparent text-xs font-mono font-bold text-[#F4E8C1] focus:outline-none uppercase"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {KTA_COLOR_PRESETS.map((preset) => {
                      const active =
                        normalizeHexColor(form.warna_tema_kta) === normalizeHexColor(preset.hex);
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          onClick={() => setField('warna_tema_kta', preset.hex)}
                          title={`${preset.label} (${preset.hex})`}
                          className={`w-7 h-7 rounded-lg border-2 transition-transform cursor-pointer ${
                            active
                              ? 'scale-110 border-white ring-2 ring-[#D4AF37]'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Masa Berlaku KTA */}
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-[11px] font-cinzel text-[#D4AF37]">
                  MASA BERLAKU KTA DIGITAL:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {KTA_VALIDITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setField('masa_berlaku_kta', preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border transition-all cursor-pointer ${
                        form.masa_berlaku_kta === preset
                          ? 'bg-[#D4AF37]/20 text-[#F4E8C1] border-[#D4AF37] font-bold'
                          : 'bg-[#12100E] text-[#A89F91] border-[#D4AF37]/25 hover:text-[#F4E8C1]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={form.masa_berlaku_kta}
                  onChange={(e) => setField('masa_berlaku_kta', e.target.value)}
                  placeholder='Contoh: "Selama Menjadi Siswa Aktif" atau "3 Tahun"'
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </section>

          {/* GROUP 3: UPLOAD LOGO, TTD & STEMPEL */}
          <section className="parchment-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="border-b border-[#D4AF37]/20 pb-3">
              <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                <Stamp className="w-4 h-4 text-[#D4AF37]" />
                <span>3. Upload Logo, Tanda Tangan &amp; Stempel Perpustakaan</span>
              </h3>
              <p className="text-[11px] text-[#A89F91] mt-0.5">
                Validasi otomatis: hanya menerima format PNG, JPG/JPEG, atau WEBP dengan ukuran maksimal 2 MB per berkas.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5">
              <ImageUploadSlot
                label="Logo Resmi Sekolah"
                helper="Tampil pada Header KTA Digital (UI, PNG, PDF A4) dan sisi kanan/kiri Kop Surat."
                value={form.logo_sekolah}
                onChange={(val) => setField('logo_sekolah', val)}
                onError={setErrorMsg}
              />

              <ImageUploadSlot
                label="Logo Instansi Induk / Dinas / Yayasan (Opsional)"
                helper="Jika diisi bersama Logo Sekolah, tampil di sisi kiri Kop Surat sementara Logo Sekolah di sisi kanan."
                value={form.logo_instansi}
                onChange={(val) => setField('logo_instansi', val)}
                onError={setErrorMsg}
              />

              <ImageUploadSlot
                label="Tanda Tangan Kepala Perpustakaan (PNG Transparan)"
                helper="Otomatis disisipkan di atas nama Kepala Perpustakaan pada PDF Surat Bebas Pustaka."
                value={form.ttd_kepala_perpustakaan}
                onChange={(val) => setField('ttd_kepala_perpustakaan', val)}
                onError={setErrorMsg}
                isTransparentAsset
                badgeText="PNG Transparan • Maks. 2MB"
              />

              <ImageUploadSlot
                label="Stempel Resmi Perpustakaan (PNG Transparan)"
                helper="Otomatis di-overlay secara rapi di sisi tanda tangan pada PDF Surat Bebas Pustaka."
                value={form.stempel_perpustakaan}
                onChange={(val) => setField('stempel_perpustakaan', val)}
                onError={setErrorMsg}
                isTransparentAsset
                badgeText="PNG Transparan • Maks. 2MB"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2.5 rounded-xl text-xs sm:text-sm font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-2 shadow-lg disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan ke Database...' : 'Simpan Semua Pengaturan'}</span>
              </button>
            </div>
          </section>
        </form>

        {/* LIVE PREVIEW COLUMN (STICKY REAL-TIME) */}
        <aside className="xl:col-span-5 xl:sticky xl:top-24 space-y-4">
          <section className="parchment-card rounded-2xl p-5 space-y-4 border-[#D4AF37]/35">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/20 pb-3">
              <div>
                <h3 className="font-cinzel text-sm font-bold text-[#F4E8C1] flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-[#D4AF37]" />
                  <span>Live Preview Real-Time</span>
                </h3>
                <p className="text-[11px] text-[#A89F91]">
                  Pratinjau langsung sebelum menekan Simpan.
                </p>
              </div>

              <div className="inline-flex rounded-xl bg-[#12100E] border border-[#D4AF37]/30 p-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPreviewTab('kop')}
                  className={`px-3 py-1 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer transition-all ${
                    previewTab === 'kop'
                      ? 'bg-[#D4AF37] text-[#12100E]'
                      : 'text-[#A89F91] hover:text-[#F4E8C1]'
                  }`}
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Kop Surat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('kta')}
                  className={`px-3 py-1 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer transition-all ${
                    previewTab === 'kta'
                      ? 'bg-[#D4AF37] text-[#12100E]'
                      : 'text-[#A89F91] hover:text-[#F4E8C1]'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>KTA Digital</span>
                </button>
              </div>
            </div>

            {previewTab === 'kop' ? (
              /* LIVE PREVIEW KOP SURAT & BLOK TTD SURAT BEBAS PUSTAKA (SIMULASI KERTAS A4 PUTIH) */
              <div
                className="rounded-xl border border-slate-300 shadow-xl overflow-hidden text-slate-900 p-4 sm:p-5 space-y-4"
                style={{ backgroundColor: '#FFFFFF', color: '#0F172A' }}
              >
                {/* Header Kop Surat */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b-[3px] border-double border-slate-900">
                  {/* Logo Kiri */}
                  <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center">
                    {hasBothLogos ? (
                      <img
                        src={letterheadPreview.logoInstansi}
                        alt="Logo Instansi"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : singleLogo ? (
                      <img
                        src={singleLogo}
                        alt="Logo Sekolah"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg border border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[8px] font-bold text-slate-500">
                        <span>LOGO</span>
                        <span className="text-[7px] font-normal">SEKOLAH</span>
                      </div>
                    )}
                  </div>

                  {/* Teks Kop Tengah */}
                  <div className="flex-1 text-center min-w-0 px-1">
                    <p className="text-[9px] sm:text-[10px] font-bold tracking-wider uppercase text-slate-700 leading-tight truncate">
                      {letterheadPreview.foundation}
                    </p>
                    <p className="text-xs sm:text-sm font-extrabold uppercase text-slate-950 leading-tight mt-0.5 truncate">
                      {letterheadPreview.schoolName}
                    </p>
                    <p className="text-[9px] font-bold uppercase text-blue-700 leading-tight mt-0.5 truncate">
                      {letterheadPreview.libraryName}
                    </p>
                    <p className="text-[8px] text-slate-600 leading-snug mt-0.5 line-clamp-2">
                      {letterheadPreview.address}
                    </p>
                    {letterheadPreview.contact && (
                      <p className="text-[7.5px] text-slate-500 truncate">
                        {letterheadPreview.contact}
                      </p>
                    )}
                  </div>

                  {/* Logo Kanan (jika dua logo diunggah) */}
                  {hasBothLogos && (
                    <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 flex items-center justify-center">
                      <img
                        src={letterheadPreview.logoSekolah}
                        alt="Logo Sekolah"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  )}
                </div>

                {/* Cuplikan Judul Surat */}
                <div className="text-center space-y-0.5 pt-1">
                  <p className="text-xs font-extrabold underline tracking-wide text-slate-900">
                    SURAT KETERANGAN BEBAS PUSTAKA
                  </p>
                  <p className="text-[9px] text-slate-600 font-mono">
                    Nomor: 421.3/001/SBP-PERPUS/XII/2026
                  </p>
                </div>

                {/* Cuplikan Isi Singkat */}
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300 text-center">
                  <p className="text-[10px] font-bold text-emerald-800">
                    BEBAS TANGGUNGAN PERPUSTAKAAN
                  </p>
                  <p className="text-[8.5px] text-emerald-700">
                    Pinjaman Aktif: 0 Buku • Tunggakan Denda: Rp 0
                  </p>
                </div>

                {/* Preview Blok Tanda Tangan & Stempel */}
                <div className="flex items-end justify-between gap-2 pt-2">
                  <div className="p-2 rounded-lg border border-slate-200 bg-slate-50 text-[8px] text-slate-500 w-32">
                    <div className="w-10 h-10 bg-slate-900/10 rounded mb-1 flex items-center justify-center font-mono text-[8px] text-slate-700">
                      QR
                    </div>
                    <p className="font-bold text-slate-700">VALIDASI QR</p>
                    <p className="font-mono text-[7px] text-blue-700">SBP-2026-DEMO</p>
                  </div>

                  <div className="text-left w-44 relative">
                    <p className="text-[9px] text-slate-800">
                      {letterheadPreview.city}, {todayFormatted}
                    </p>
                    <p className="text-[9px] text-slate-800">Kepala Perpustakaan,</p>

                    <div className="relative h-14 my-1 flex items-center">
                      {letterheadPreview.stampImage && (
                        <img
                          src={letterheadPreview.stampImage}
                          alt="Stempel Perpustakaan"
                          className="absolute -left-3 top-0 w-14 h-14 object-contain opacity-90 pointer-events-none"
                        />
                      )}
                      {letterheadPreview.signatureImage ? (
                        <img
                          src={letterheadPreview.signatureImage}
                          alt="Tanda Tangan"
                          className="relative z-10 h-12 max-w-[130px] object-contain ml-2"
                        />
                      ) : (
                        <span className="text-[8px] italic text-slate-400">
                          (Area TTD &amp; Stempel)
                        </span>
                      )}
                    </div>

                    <div className="border-t border-dashed border-slate-400 pt-1">
                      <p className="text-[9.5px] font-bold text-slate-900 leading-tight">
                        {letterheadPreview.headLibrarianName}
                      </p>
                      {letterheadPreview.headLibrarianNip && (
                        <p className="text-[8px] text-slate-600 leading-tight">
                          {letterheadPreview.headLibrarianNip}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* LIVE PREVIEW KTA DIGITAL */
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#A89F91]">Gaya Pratinjau Kartu:</span>
                  <div className="inline-flex rounded-lg border border-[#D4AF37]/30 bg-[#12100E] p-0.5">
                    <button
                      type="button"
                      onClick={() => setKtaPreviewVariant('modern')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        ktaPreviewVariant === 'modern'
                          ? 'bg-blue-600 text-white'
                          : 'text-[#A89F91]'
                      }`}
                    >
                      Modern
                    </button>
                    <button
                      type="button"
                      onClick={() => setKtaPreviewVariant('classic')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        ktaPreviewVariant === 'classic'
                          ? 'bg-[#D4AF37] text-[#12100E]'
                          : 'text-[#A89F91]'
                      }`}
                    >
                      Klasik
                    </button>
                  </div>
                </div>

                <MemberKtaCard
                  member={SAMPLE_PREVIEW_MEMBER}
                  variant={ktaPreviewVariant}
                  settingsOverride={form}
                  showActions={false}
                />

                <p className="text-[11px] text-[#A89F91] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>
                    Warna tema, logo sekolah, nama sekolah, dan masa berlaku otomatis diterapkan saat unduh PNG, PDF satuan, maupun cetak massal A4.
                  </span>
                </p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
