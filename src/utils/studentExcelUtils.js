/**
 * Utilitas Template Excel (.xlsx) 2-Sheet & Validator Import Data Siswa.
 * - Sheet 1 (Data_Siswa): NISN, Nama_Lengkap, Jenis_Kelamin, Kelas, No_WhatsApp, Email, Password_Awal
 *   dengan format sel Text ('@') wajib pada kolom NISN & No_WhatsApp agar nol di depan & digit panjang terjaga.
 * - Sheet 2 (Petunjuk_Pengisian): Panduan lengkap pengisian tiap kolom.
 * - Validasi per baris: kolom wajib, format NISN, duplikasi NISN (dalam file & DB), jenis kelamin, WA, email,
 *   dan fallback Password_Awal otomatis ke NISN jika dikosongkan.
 */
import * as XLSX from 'xlsx';
import {
  normalizeJenjang,
  normalizeJurusan,
  normalizeKelas,
  normalizeNisn
} from './libraryUtils.js';
import { normalizeWhatsAppPhone } from '../services/whatsappService.js';

export const STUDENT_SHEET_NAME = 'Data_Siswa';
export const STUDENT_GUIDE_SHEET_NAME = 'Petunjuk_Pengisian';

export const STUDENT_EXCEL_HEADERS = [
  'NISN',
  'Nama_Lengkap',
  'Jenis_Kelamin',
  'Kelas',
  'No_WhatsApp',
  'Email',
  'Password_Awal'
];

export const STUDENT_TEMPLATE_SAMPLE_ROWS = [
  {
    NISN: '0081234567',
    Nama_Lengkap: 'Reza Rahadian Putra',
    Jenis_Kelamin: 'L',
    Kelas: 'SMK 10 TKJ',
    No_WhatsApp: '6281234567811',
    Email: 'reza.putra@sekolah.sch.id',
    Password_Awal: ''
  },
  {
    NISN: '0089876543',
    Nama_Lengkap: 'Putri Ayu Wulandari',
    Jenis_Kelamin: 'P',
    Kelas: 'SMA 11 IPA',
    No_WhatsApp: '6281234567812',
    Email: 'putri.wulandari@sekolah.sch.id',
    Password_Awal: 'Putri2026'
  },
  {
    NISN: '0075554321',
    Nama_Lengkap: 'Rangga Pratama Saputra',
    Jenis_Kelamin: 'L',
    Kelas: 'SMP 8A',
    No_WhatsApp: '6281234567813',
    Email: '',
    Password_Awal: ''
  }
];

export const STUDENT_GUIDE_ROWS = [
  {
    Kolom: 'NISN',
    Status: 'WAJIB',
    Format_Contoh: 'Teks 5-15 digit (misal: 0081234567)',
    Keterangan:
      'Kolom diformat sebagai Text (@) agar angka nol (0) di depan tidak hilang dan tidak berubah menjadi format ilmiah (1.23E+11). Harus unik (tidak boleh duplikat).'
  },
  {
    Kolom: 'Nama_Lengkap',
    Status: 'WAJIB',
    Format_Contoh: 'Reza Rahadian Putra',
    Keterangan: 'Nama lengkap siswa sesuai data DAPODIK / Kartu Pelajar.'
  },
  {
    Kolom: 'Jenis_Kelamin',
    Status: 'OPSIONAL',
    Format_Contoh: 'L atau P',
    Keterangan: 'Gunakan L (Laki-laki) atau P (Perempuan).'
  },
  {
    Kolom: 'Kelas',
    Status: 'WAJIB',
    Format_Contoh: 'SMK 10 TKJ / SMA 11 IPA / SMP 8A / X TKJ 1',
    Keterangan:
      'Tuliskan tingkat dan rombel/jurusan kelas siswa. Sistem otomatis mengenali jenjang (SMP/SMA/SMK), tingkat kelas (7-12), dan jurusan (TKJ/BM/TKR).'
  },
  {
    Kolom: 'No_WhatsApp',
    Status: 'OPSIONAL',
    Format_Contoh: '6281234567890 (atau 081234567890)',
    Keterangan:
      'Kolom diformat sebagai Text (@). Gunakan awalan 628xxx (awalan 08xxx otomatis dinormalisasi ke 628xxx) untuk fitur Pengingat Jatuh Tempo WhatsApp.'
  },
  {
    Kolom: 'Email',
    Status: 'OPSIONAL',
    Format_Contoh: 'siswa@sekolah.sch.id',
    Keterangan: 'Boleh dikosongkan. Sistem login tetap menggunakan NISN / Username.'
  },
  {
    Kolom: 'Password_Awal',
    Status: 'OPSIONAL',
    Format_Contoh: 'Kosongkan atau min. 4 karakter',
    Keterangan:
      'Jika Password_Awal DIKOSONGKAN, sistem otomatis mengisi password awal siswa menggunakan NISN siswa tersebut dan menyimpannya dalam bentuk hash aman (bcrypt).'
  },
  {
    Kolom: 'Catatan Login',
    Status: 'INFO',
    Format_Contoh: 'Login pakai NISN / Username',
    Keterangan:
      'Akun siswa hasil import langsung aktif dan dapat login memakai NISN (atau Username) beserta Password_Awal. Admin dapat mereset password siswa kapan saja di menu Data Siswa.'
  }
];

/**
 * Buat workbook Excel (.xlsx) asli 2-sheet dengan proteksi format Text (@) pada NISN & No_WhatsApp.
 */
export function buildStudentTemplateWorkbook() {
  const dataSheet = XLSX.utils.json_to_sheet(STUDENT_TEMPLATE_SAMPLE_ROWS, {
    header: STUDENT_EXCEL_HEADERS
  });

  // Set format sel Text ('@') untuk header & baris 2..200 pada kolom A (NISN) dan kolom E (No_WhatsApp)
  const PREFORMAT_END_ROW = 200;
  for (let rowNum = 1; rowNum <= PREFORMAT_END_ROW; rowNum += 1) {
    ['A', 'E'].forEach((colLetter) => {
      const ref = `${colLetter}${rowNum}`;
      if (dataSheet[ref]) {
        dataSheet[ref].t = 's';
        dataSheet[ref].z = '@';
        dataSheet[ref].v = String(dataSheet[ref].v ?? '');
      } else if (rowNum > 1) {
        dataSheet[ref] = { t: 's', v: '', z: '@' };
      }
    });
  }

  // Pastikan range !ref mencakup seluruh baris yang telah diformat agar Excel mempertahankan format '@'
  dataSheet['!ref'] = `A1:G${PREFORMAT_END_ROW}`;
  dataSheet['!cols'] = [
    { wch: 18 }, // NISN
    { wch: 28 }, // Nama_Lengkap
    { wch: 15 }, // Jenis_Kelamin
    { wch: 18 }, // Kelas
    { wch: 18 }, // No_WhatsApp
    { wch: 28 }, // Email
    { wch: 18 } // Password_Awal
  ];

  const guideSheet = XLSX.utils.json_to_sheet(STUDENT_GUIDE_ROWS, {
    header: ['Kolom', 'Status', 'Format_Contoh', 'Keterangan']
  });
  guideSheet['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 36 },
    { wch: 72 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, dataSheet, STUDENT_SHEET_NAME);
  XLSX.utils.book_append_sheet(workbook, guideSheet, STUDENT_GUIDE_SHEET_NAME);

  return workbook;
}

export function downloadStudentExcelTemplate(filename = 'Template_Import_Data_Siswa.xlsx') {
  const workbook = buildStudentTemplateWorkbook();
  XLSX.writeFile(workbook, filename);
}

/**
 * Normalisasi jenis kelamin: menerima L / P / Laki-laki / Perempuan.
 */
export function normalizeStudentGender(raw) {
  const val = String(raw ?? '').trim().toUpperCase();
  if (!val) return { value: '', valid: true };
  if (val === 'L' || val === 'LAKI-LAKI' || val === 'LAKI LAKI' || val === 'LK' || val === 'M') {
    return { value: 'L', valid: true };
  }
  if (val === 'P' || val === 'PEREMPUAN' || val === 'PR' || val === 'W' || val === 'F') {
    return { value: 'P', valid: true };
  }
  return { value: '', valid: false };
}

/**
 * Parsing pintar deskripsi kelas, contoh:
 * "SMK 10 TKJ", "X TKJ 1", "XI BM", "SMA 11 IPA", "SMP 8A", "12 TKR", "7B"
 */
export function parseStudentClassDescriptor(rawKelas = '', rawJenjang = '', rawJurusan = '') {
  const combined = `${rawJenjang || ''} ${rawKelas || ''} ${rawJurusan || ''}`.trim();
  const upper = combined.toUpperCase();

  // Deteksi jenjang
  let jenjang = '';
  if (/\bSMP\b/.test(upper)) jenjang = 'SMP';
  else if (/\bSMK\b/.test(upper)) jenjang = 'SMK';
  else if (/\bSMA\b/.test(upper)) jenjang = 'SMA';

  // Deteksi jurusan SMK / peminatan
  let jurusan = '';
  if (rawJurusan && String(rawJurusan).trim()) {
    jurusan = normalizeJurusan(rawJurusan, jenjang || 'SMK');
  } else if (/\bTKJ\b/.test(upper)) {
    jurusan = 'TKJ';
    if (!jenjang) jenjang = 'SMK';
  } else if (/\b(TKR|TR|OTOMOTIF)\b/.test(upper)) {
    jurusan = 'TKR/TR';
    if (!jenjang) jenjang = 'SMK';
  } else if (/\b(BM|BISNIS|AKUNTANSI|OTKP|MPLB)\b/.test(upper)) {
    jurusan = 'BM';
    if (!jenjang) jenjang = 'SMK';
  } else if (/\b(IPA|MIPA)\b/.test(upper)) {
    jurusan = 'MIPA';
    if (!jenjang) jenjang = 'SMA';
  } else if (/\bIPS\b/.test(upper)) {
    jurusan = 'IPS';
    if (!jenjang) jenjang = 'SMA';
  }

  // Deteksi angka kelas (7-12 atau Romawi VII-XII / X / XI / XII)
  let kelas = '';
  const digitMatch = upper.match(/\b(12|11|10|9|8|7)(?=[A-Z\s-]|$)/);
  if (digitMatch) {
    kelas = digitMatch[1];
  } else if (/\bXII\b/.test(upper)) {
    kelas = '12';
  } else if (/\bXI\b/.test(upper)) {
    kelas = '11';
  } else if (/\bX\b/.test(upper)) {
    kelas = '10';
  } else if (/\bIX\b/.test(upper)) {
    kelas = '9';
  } else if (/\bVIII\b/.test(upper)) {
    kelas = '8';
  } else if (/\bVII\b/.test(upper)) {
    kelas = '7';
  }

  if (!jenjang) {
    if (['7', '8', '9'].includes(kelas)) jenjang = 'SMP';
    else if (['TKJ', 'BM', 'TKR/TR'].includes(jurusan)) jenjang = 'SMK';
    else jenjang = rawJenjang ? normalizeJenjang(rawJenjang) : 'SMA';
  }

  const finalKelas = kelas || normalizeKelas(rawKelas, jenjang) || (jenjang === 'SMP' ? '7' : '10');
  const finalJurusan =
    jurusan || (jenjang === 'SMK' ? 'Semua Jurusan' : 'Semua Jurusan');

  const cleanRawKelas = String(rawKelas || '').trim();
  const kelasLabel =
    cleanRawKelas.length >= 2 && /[A-Za-z]/.test(cleanRawKelas)
      ? cleanRawKelas
      : `${jenjang} Kelas ${finalKelas}${
          finalJurusan && finalJurusan !== 'Semua Jurusan' ? ` ${finalJurusan}` : ''
        }`;

  return {
    jenjang,
    kelas: finalKelas,
    jurusan: finalJurusan,
    kelasLabel
  };
}

function getRowField(row, candidates = []) {
  for (const name of candidates) {
    if (row[name] !== undefined && row[name] !== null && String(row[name]).trim() !== '') {
      return String(row[name]).trim();
    }
  }
  const keyMap = new Map();
  Object.keys(row || {}).forEach((k) => {
    keyMap.set(k.toLowerCase().replace(/[^a-z0-9]/g, ''), row[k]);
  });
  for (const name of candidates) {
    const clean = name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const found = keyMap.get(clean);
    if (found !== undefined && found !== null && String(found).trim() !== '') {
      return String(found).trim();
    }
  }
  return '';
}

export function validateWhatsAppOptional(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { valid: true, normalized: '', error: '' };
  if (/e[+-]?\d+/i.test(text)) {
    return {
      valid: false,
      normalized: '',
      error: 'Format No_WhatsApp rusak (notasi ilmiah Excel). Format sel sebagai Text.'
    };
  }
  if (/[a-zA-Z]/.test(text)) {
    return {
      valid: false,
      normalized: '',
      error: 'No_WhatsApp tidak boleh mengandung huruf.'
    };
  }
  const normalized = normalizeWhatsAppPhone(text);
  if (!normalized || normalized.length < 10 || normalized.length > 15 || !normalized.startsWith('62')) {
    return {
      valid: false,
      normalized: '',
      error: 'No_WhatsApp tidak valid (gunakan format 628xxx atau 08xxx, 10-15 digit).'
    };
  }
  return { valid: true, normalized, error: '' };
}

export function validateEmailOptional(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return { valid: true, email: '', error: '' };
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);
  if (!ok) {
    return { valid: false, email: '', error: `Format Email "${text}" tidak valid.` };
  }
  return { valid: true, email: text.toLowerCase(), error: '' };
}

/**
 * Parse & validasi array baris Excel siswa (sinkron penuh dengan template 2-sheet dan format lama).
 */
export function parseAndValidateStudentRows(
  rawJson = [],
  existingMembers = [],
  options = {}
) {
  const allowUpdateExisting = Boolean(options.allowUpdateExisting);

  const existingNisnSet = new Set(
    (existingMembers || [])
      .map((m) => normalizeNisn(m.nisn || ''))
      .filter(Boolean)
  );
  const existingUsernameSet = new Set(
    (existingMembers || [])
      .map((m) => String(m.username || '').toLowerCase().trim())
      .filter(Boolean)
  );

  const seenNisnInFile = new Set();
  const seenUsernameInFile = new Set();
  const rows = [];

  (rawJson || []).forEach((row, idx) => {
    const rawNisn = getRowField(row, ['NISN', 'Kode_Kartu']);
    const rawName = getRowField(row, ['Nama_Lengkap', 'Nama', 'Name']);
    const rawGender = getRowField(row, ['Jenis_Kelamin', 'Gender', 'JK']);
    const rawKelas = getRowField(row, ['Kelas', 'Rombel', 'Class']);
    const rawJenjang = getRowField(row, ['Jenjang']);
    const rawJurusan = getRowField(row, ['Jurusan']);
    const rawPhone = getRowField(row, ['No_WhatsApp', 'WhatsApp', 'No_HP', 'Phone', 'Telepon']);
    const rawEmail = getRowField(row, ['Email', 'E_Mail']);
    const rawUsername = getRowField(row, ['Username']);
    const rawPassword = getRowField(row, ['Password_Awal', 'Password']);

    // Lewati baris kosong (karena pre-formatted empty cells hingga baris 200)
    if (!rawNisn && !rawName && !rawKelas && !rawUsername) {
      return;
    }

    const rowNumber = idx + 2;
    const errors = [];

    // 1. Validasi NISN
    let nisn = '';
    if (!rawNisn) {
      errors.push('Kolom wajib NISN kosong');
    } else if (/e[+-]?\d+/i.test(rawNisn)) {
      errors.push('NISN berubah menjadi format ilmiah Excel (format kolom sebagai Text)');
    } else {
      nisn = normalizeNisn(rawNisn);
      if (!/^\d{5,15}$/.test(nisn)) {
        errors.push('NISN harus berupa 5-15 digit angka teks');
      } else if (seenNisnInFile.has(nisn)) {
        errors.push(`Duplikasi NISN (${nisn}) di dalam file Excel`);
      }
    }
    if (nisn) seenNisnInFile.add(nisn);

    // 2. Validasi Nama_Lengkap
    if (!rawName) {
      errors.push('Kolom wajib Nama_Lengkap kosong');
    }

    // 3. Validasi Kelas
    if (!rawKelas) {
      errors.push('Kolom wajib Kelas kosong');
    }

    // 4. Validasi Jenis Kelamin (opsional)
    const genderCheck = normalizeStudentGender(rawGender);
    if (!genderCheck.valid) {
      errors.push(`Jenis_Kelamin "${rawGender}" tidak valid (gunakan L atau P)`);
    }

    // 5. Validasi No_WhatsApp (opsional)
    const phoneCheck = validateWhatsAppOptional(rawPhone);
    if (!phoneCheck.valid) {
      errors.push(phoneCheck.error);
    }

    // 6. Validasi Email (opsional)
    const emailCheck = validateEmailOptional(rawEmail);
    if (!emailCheck.valid) {
      errors.push(emailCheck.error);
    }

    // 7. Username & Password_Awal (fallback otomatis ke NISN jika Password_Awal kosong!)
    const username = (rawUsername || nisn)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[^a-z0-9._-]/g, '');

    if (!username || username.length < 3) {
      errors.push('Username/NISN minimal 3 karakter');
    } else if (seenUsernameInFile.has(username)) {
      errors.push(`Duplikasi Username (${username}) di dalam file Excel`);
    }
    if (username) seenUsernameInFile.add(username);

    const passwordUsedDefault = !rawPassword;
    const resolvedPassword = rawPassword || nisn;
    if (rawPassword && rawPassword.length < 4) {
      errors.push('Password_Awal minimal 4 karakter (atau kosongkan agar otomatis memakai NISN)');
    }

    // 8. Cek duplikasi terhadap database
    const existsInDb =
      (nisn && existingNisnSet.has(nisn)) || (username && existingUsernameSet.has(username));
    if (existsInDb && !allowUpdateExisting) {
      errors.push(`NISN/Username sudah terdaftar di database (duplikat)`);
    }

    const parsedClass = parseStudentClassDescriptor(rawKelas, rawJenjang, rawJurusan);

    rows.push({
      rowNumber,
      nisn,
      name: rawName || `Baris #${rowNumber}`,
      nama: rawName || `Baris #${rowNumber}`,
      jenis_kelamin: genderCheck.value,
      username,
      password: resolvedPassword,
      passwordUsedDefault,
      email: emailCheck.email,
      phone: phoneCheck.normalized,
      jenjang: parsedClass.jenjang,
      kelas: parsedClass.kelas,
      jurusan: parsedClass.jurusan,
      className: parsedClass.kelasLabel,
      classLabel: parsedClass.kelasLabel,
      cardCode: nisn ? `ARC-${nisn.slice(-6)}` : username,
      role: 'siswa',
      isUpdate: Boolean(existsInDb && allowUpdateExisting),
      isDuplicateDb: Boolean(existsInDb),
      isValid: errors.length === 0,
      errors
    });
  });

  const validRows = rows.filter((r) => r.isValid);
  const invalidRows = rows.filter((r) => !r.isValid);

  return {
    rows,
    validRows,
    invalidRows,
    summary: {
      total: rows.length,
      valid: validRows.length,
      invalid: invalidRows.length
    }
  };
}

/**
 * Baca file Excel/CSV ArrayBuffer dan pilih sheet `Data_Siswa` jika ada (fallback sheet pertama).
 */
export function extractStudentRowsFromWorkbookBuffer(buffer) {
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('Berkas Excel kosong atau tidak memiliki lembar kerja (worksheet).');
  }
  const preferredSheetName =
    workbook.SheetNames.find((name) => name.toLowerCase() === STUDENT_SHEET_NAME.toLowerCase()) ||
    workbook.SheetNames[0];
  const targetSheet = workbook.Sheets[preferredSheetName];
  return XLSX.utils.sheet_to_json(targetSheet, { defval: '', raw: false });
}
