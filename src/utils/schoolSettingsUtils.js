/**
 * Utilitas & Default Fallback untuk Pengaturan Identitas & Kop Surat Sekolah Dinamis.
 * Digunakan bersama oleh frontend (KTA Digital, Surat Bebas Pustaka, Live Preview, Navbar)
 * dan backend (API validasi & fallback singleton school_settings).
 */

export const MAX_SCHOOL_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_SCHOOL_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp'];

export const DEFAULT_SCHOOL_SETTINGS = {
  id: 1,
  nama_instansi_induk: 'YAYASAN PENDIDIKAN NUSANTARA',
  nama_sekolah: 'SMA / SMK NUSANTARA',
  npsn: '20260001',
  nama_perpustakaan: 'PERPUSTAKAAN SEKOLAH',
  alamat_lengkap: 'Jl. Pendidikan Nusantara No. 45',
  kota_kabupaten: 'Kota Nusantara',
  provinsi: 'Jawa Barat',
  kode_pos: '16910',
  telepon: '(021) 555-0192',
  email_sekolah: 'perpustakaan@smanusantara.sch.id',
  website: 'https://smanusantara.sch.id',
  logo_sekolah: '',
  logo_instansi: '',
  nama_kepala_perpustakaan: 'Drs. Hendra Wijaya, M.Pd.',
  nip_kepala_perpustakaan: 'NIP. 19780415 200501 1 008',
  ttd_kepala_perpustakaan: '',
  stempel_perpustakaan: '',
  warna_tema_kta: '#1E3A8A',
  masa_berlaku_kta: 'Selama Menjadi Siswa Aktif'
};

export const KTA_COLOR_PRESETS = [
  { label: 'Biru Akademik', hex: '#1E3A8A' },
  { label: 'Emas Pustaka', hex: '#B48E2A' },
  { label: 'Hijau Zamrud', hex: '#047857' },
  { label: 'Teal Modern', hex: '#0F766E' },
  { label: 'Merah Marun', hex: '#991B1B' },
  { label: 'Ungu Royal', hex: '#5B21B6' },
  { label: 'Biru Samudra', hex: '#0369A1' },
  { label: 'Slate Elegan', hex: '#334155' }
];

export const KTA_VALIDITY_PRESETS = [
  'Selama Menjadi Siswa Aktif',
  'Otomatis sesuai tingkat kelas (1-3 Tahun)',
  '1 Tahun',
  '2 Tahun',
  '3 Tahun'
];

export function normalizeHexColor(color, fallback = DEFAULT_SCHOOL_SETTINGS.warna_tema_kta) {
  const raw = String(color || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const r = raw[1];
    const g = raw[2];
    const b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function hexToRgb(hex) {
  const clean = normalizeHexColor(hex).slice(1);
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

export function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHexColor(hexA, hexB, ratioB = 0.5) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, Number(ratioB) || 0));
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

export function darkenHex(hex, amount = 0.45) {
  return mixHexColor(hex, '#0B0F19', amount);
}

export function lightenHex(hex, amount = 0.35) {
  return mixHexColor(hex, '#FFFFFF', amount);
}

export function rgbaFromHex(hex, alpha = 1) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Validasi file gambar yang dipilih dari input file di browser (PNG/JPG/WEBP, maks. 2MB).
 */
export function validateSchoolImageFile(file) {
  if (!file) {
    return { valid: false, error: 'Tidak ada berkas gambar yang dipilih.' };
  }
  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_SCHOOL_IMAGE_MIMES.includes(mime)) {
    return {
      valid: false,
      error: 'Format gambar harus PNG, JPG/JPEG, atau WEBP.'
    };
  }
  if (Number(file.size || 0) > MAX_SCHOOL_IMAGE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `Ukuran file terlalu besar (${mb} MB). Maksimal yang diperbolehkan adalah 2 MB.`
    };
  }
  return { valid: true, error: '' };
}

/**
 * Validasi Data URL gambar atau URL publik di sisi backend/frontend.
 */
export function validateImageDataUrl(value, fieldLabel = 'Gambar') {
  const str = String(value ?? '').trim();
  if (!str) return { valid: true, error: '', value: '' };

  if (/^https?:\/\/.+/i.test(str)) {
    if (str.length > 2048) {
      return { valid: false, error: `URL ${fieldLabel} terlalu panjang.` };
    }
    return { valid: true, error: '', value: str };
  }

  const match = str.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    return {
      valid: false,
      error: `${fieldLabel} harus berupa gambar format PNG, JPG, atau WEBP yang valid.`
    };
  }

  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Body = match[2].replace(/\s+/g, '');
  const padding = base64Body.endsWith('==') ? 2 : base64Body.endsWith('=') ? 1 : 0;
  const byteSize = Math.floor((base64Body.length * 3) / 4) - padding;

  if (byteSize > MAX_SCHOOL_IMAGE_BYTES) {
    return {
      valid: false,
      error: `Ukuran ${fieldLabel} melebihi batas maksimal 2 MB.`
    };
  }

  return {
    valid: true,
    error: '',
    mime,
    byteSize,
    value: `data:${mime};base64,${base64Body}`
  };
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });
}

export function normalizeSchoolSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const str = (key, fallback = '') => {
    const val = src[key];
    if (val === undefined || val === null) return fallback;
    const trimmed = String(val).trim();
    return trimmed === '' && fallback ? fallback : trimmed;
  };
  const optionalImg = (key) => {
    const val = src[key];
    if (val === undefined || val === null) return '';
    return String(val).trim();
  };

  return {
    id: Number(src.id || 1),
    nama_instansi_induk: str('nama_instansi_induk', DEFAULT_SCHOOL_SETTINGS.nama_instansi_induk),
    nama_sekolah: str('nama_sekolah', DEFAULT_SCHOOL_SETTINGS.nama_sekolah),
    npsn: src.npsn !== undefined && src.npsn !== null ? String(src.npsn).trim() : DEFAULT_SCHOOL_SETTINGS.npsn,
    nama_perpustakaan: str('nama_perpustakaan', DEFAULT_SCHOOL_SETTINGS.nama_perpustakaan),
    alamat_lengkap: str('alamat_lengkap', DEFAULT_SCHOOL_SETTINGS.alamat_lengkap),
    kota_kabupaten: str('kota_kabupaten', DEFAULT_SCHOOL_SETTINGS.kota_kabupaten),
    provinsi: src.provinsi !== undefined && src.provinsi !== null ? String(src.provinsi).trim() : DEFAULT_SCHOOL_SETTINGS.provinsi,
    kode_pos: src.kode_pos !== undefined && src.kode_pos !== null ? String(src.kode_pos).trim() : DEFAULT_SCHOOL_SETTINGS.kode_pos,
    telepon: src.telepon !== undefined && src.telepon !== null ? String(src.telepon).trim() : DEFAULT_SCHOOL_SETTINGS.telepon,
    email_sekolah: src.email_sekolah !== undefined && src.email_sekolah !== null ? String(src.email_sekolah).trim() : DEFAULT_SCHOOL_SETTINGS.email_sekolah,
    website: src.website !== undefined && src.website !== null ? String(src.website).trim() : DEFAULT_SCHOOL_SETTINGS.website,
    logo_sekolah: optionalImg('logo_sekolah'),
    logo_instansi: optionalImg('logo_instansi'),
    nama_kepala_perpustakaan: str(
      'nama_kepala_perpustakaan',
      DEFAULT_SCHOOL_SETTINGS.nama_kepala_perpustakaan
    ),
    nip_kepala_perpustakaan:
      src.nip_kepala_perpustakaan !== undefined && src.nip_kepala_perpustakaan !== null
        ? String(src.nip_kepala_perpustakaan).trim()
        : DEFAULT_SCHOOL_SETTINGS.nip_kepala_perpustakaan,
    ttd_kepala_perpustakaan: optionalImg('ttd_kepala_perpustakaan'),
    stempel_perpustakaan: optionalImg('stempel_perpustakaan'),
    warna_tema_kta: normalizeHexColor(src.warna_tema_kta, DEFAULT_SCHOOL_SETTINGS.warna_tema_kta),
    masa_berlaku_kta: str('masa_berlaku_kta', DEFAULT_SCHOOL_SETTINGS.masa_berlaku_kta),
    updatedBy: src.updatedBy || null,
    updatedAt: src.updatedAt || null
  };
}

export function formatSchoolAddressLine(settings) {
  const s = normalizeSchoolSettings(settings);
  const parts = [s.alamat_lengkap, s.kota_kabupaten, s.provinsi].filter(Boolean);
  const base = parts.join(', ');
  return s.kode_pos ? `${base} ${s.kode_pos}`.trim() : base;
}

export function formatSchoolContactLine(settings) {
  const s = normalizeSchoolSettings(settings);
  const parts = [];
  if (s.telepon) parts.push(`Telp. ${s.telepon}`);
  if (s.email_sekolah) parts.push(`Email: ${s.email_sekolah}`);
  if (s.website) parts.push(`Web: ${s.website.replace(/^https?:\/\//i, '')}`);
  return parts.join(' • ');
}

export function buildSchoolLetterheadConfig(settings) {
  const s = normalizeSchoolSettings(settings);
  const addressLine = formatSchoolAddressLine(s);
  const contactLine = formatSchoolContactLine(s);
  return {
    foundation: s.nama_instansi_induk,
    schoolName: s.nama_sekolah,
    npsn: s.npsn,
    libraryName: s.npsn
      ? `${s.nama_perpustakaan} • NPSN ${s.npsn}`
      : s.nama_perpustakaan,
    address: addressLine,
    contact: contactLine,
    website: contactLine || s.email_sekolah || s.website,
    city: s.kota_kabupaten || 'Nusantara',
    headLibrarianName: s.nama_kepala_perpustakaan,
    headLibrarianNip: s.nip_kepala_perpustakaan,
    logoSekolah: s.logo_sekolah || '',
    logoInstansi: s.logo_instansi || '',
    signatureImage: s.ttd_kepala_perpustakaan || '',
    stampImage: s.stempel_perpustakaan || ''
  };
}

/**
 * Menghitung teks masa berlaku KTA berdasarkan pengaturan sekolah (`masa_berlaku_kta`)
 * atau perhitungan otomatis tingkat kelas.
 */
export function resolveKtaValidityText(member, schoolSettings, autoValidity) {
  const raw = String(schoolSettings?.masa_berlaku_kta || '').trim();
  if (!raw || /otomatis/i.test(raw)) {
    return autoValidity?.validUntilLabel
      ? `s.d. ${autoValidity.validUntilLabel}`
      : 'Selama Menjadi Siswa Aktif';
  }

  const yearsMatch = raw.match(/^(\d+)\s*tahun$/i);
  if (yearsMatch) {
    const years = Math.max(1, Math.min(10, Number(yearsMatch[1])));
    const now = new Date();
    const academicStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
    return `s.d. 30 Juni ${academicStart + years}`;
  }

  return raw;
}
