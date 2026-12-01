import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

import {
  buildSchoolLetterheadConfig,
  DEFAULT_SCHOOL_SETTINGS,
  formatSchoolAddressLine,
  formatSchoolContactLine,
  MAX_SCHOOL_IMAGE_BYTES,
  normalizeHexColor,
  normalizeSchoolSettings,
  resolveKtaValidityText,
  validateImageDataUrl
} from './schoolSettingsUtils.js';
import { buildKtaThemePalette } from './ktaUtils.js';
import {
  buildResetLoginInfoText,
  generateReadablePassword,
  resolveDefaultMemberPassword
} from './passwordUtils.js';
import {
  buildStudentTemplateWorkbook,
  parseAndValidateStudentRows,
  parseStudentClassDescriptor,
  STUDENT_EXCEL_HEADERS,
  STUDENT_GUIDE_SHEET_NAME,
  STUDENT_SHEET_NAME
} from './studentExcelUtils.js';
import {
  mapSibiBookToLibraryPayload,
  normalizeSibiAssetUrl,
  parseBatchPdfUrls
} from './sibiBookUtils.js';

// =========================================================================
// 1. SCHOOL SETTINGS & DYNAMIC KOP / KTA UTILS
// =========================================================================
test('normalizeSchoolSettings falls back cleanly to defaults when partial/empty', () => {
  const normalized = normalizeSchoolSettings({});
  assert.equal(normalized.nama_sekolah, DEFAULT_SCHOOL_SETTINGS.nama_sekolah);
  assert.equal(normalized.nama_instansi_induk, DEFAULT_SCHOOL_SETTINGS.nama_instansi_induk);
  assert.equal(normalized.warna_tema_kta, '#1E3A8A');
  assert.equal(normalized.masa_berlaku_kta, 'Selama Menjadi Siswa Aktif');

  const custom = normalizeSchoolSettings({
    nama_instansi_induk: 'PEMERINTAH PROVINSI JAWA BARAT',
    nama_sekolah: 'SMKN 1 BANDUNG',
    npsn: '20219141',
    alamat_lengkap: 'Jl. Wastukancana No. 3',
    kota_kabupaten: 'Kota Bandung',
    provinsi: 'Jawa Barat',
    kode_pos: '40117',
    telepon: '(022) 4204514',
    email_sekolah: 'perpus@smkn1bandung.sch.id',
    website: 'https://smkn1bandung.sch.id',
    warna_tema_kta: '#047857',
    masa_berlaku_kta: '3 Tahun'
  });

  const letterhead = buildSchoolLetterheadConfig(custom);
  assert.equal(letterhead.foundation, 'PEMERINTAH PROVINSI JAWA BARAT');
  assert.equal(letterhead.schoolName, 'SMKN 1 BANDUNG');
  assert.match(letterhead.libraryName, /NPSN 20219141/);
  assert.match(formatSchoolAddressLine(custom), /Jl\. Wastukancana No\. 3, Kota Bandung, Jawa Barat 40117/);
  assert.match(formatSchoolContactLine(custom), /Telp\. \(022\) 4204514/);

  const palette = buildKtaThemePalette(custom, 'modern');
  assert.equal(palette.accent, '#047857');
  assert.equal(normalizeHexColor('#abc'), '#AABBCC');
});

test('validateImageDataUrl enforces PNG/JPG/WEBP formats and 2MB size limit', () => {
  const tinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  assert.equal(validateImageDataUrl(tinyPng, 'Logo').valid, true);
  assert.equal(validateImageDataUrl('', 'Logo').valid, true);

  const badSvg = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
  assert.equal(validateImageDataUrl(badSvg, 'Logo').valid, false);

  // Oversized base64 (> 2MB decoded)
  const oversizedBase64 = 'A'.repeat(Math.ceil(((MAX_SCHOOL_IMAGE_BYTES + 1024) * 4) / 3));
  const oversizedDataUrl = `data:image/png;base64,${oversizedBase64}`;
  assert.equal(validateImageDataUrl(oversizedDataUrl, 'Logo').valid, false);
});

test('resolveKtaValidityText handles fixed text, year duration, and auto mode', () => {
  assert.equal(
    resolveKtaValidityText({ kelas: '10' }, { masa_berlaku_kta: 'Selama Menjadi Siswa Aktif' }),
    'Selama Menjadi Siswa Aktif'
  );
  assert.match(
    resolveKtaValidityText({ kelas: '10' }, { masa_berlaku_kta: '3 Tahun' }),
    /^s\.d\. 30 Juni 20\d{2}$/
  );
  assert.equal(
    resolveKtaValidityText(
      { kelas: '12' },
      { masa_berlaku_kta: 'Otomatis sesuai tingkat kelas (1-3 Tahun)' },
      { validUntilLabel: '30 Juni 2027' }
    ),
    's.d. 30 Juni 2027'
  );
});

// =========================================================================
// 2. ADMIN PASSWORD RESET UTILITIES
// =========================================================================
test('generateReadablePassword produces 8-char readable alphanumeric without ambiguous chars', () => {
  for (let i = 0; i < 25; i += 1) {
    const pwd = generateReadablePassword(8);
    assert.equal(pwd.length, 8);
    assert.match(pwd, /[A-Z]/);
    assert.match(pwd, /[a-z]/);
    assert.match(pwd, /[2-9]/);
    assert.doesNotMatch(pwd, /[0Oo1lI]/);
  }
});

test('resolveDefaultMemberPassword uses NISN first and buildResetLoginInfoText formats cleanly', () => {
  assert.equal(
    resolveDefaultMemberPassword({ nisn: '0081234567', username: 'reza' }),
    '0081234567'
  );
  assert.equal(resolveDefaultMemberPassword({ nisn: '', username: 'hendra' }), 'hendra');
  assert.equal(resolveDefaultMemberPassword({}), 'perpus123');

  const singleText = buildResetLoginInfoText(
    [{ nama: 'Reza Putra', nisn: '0081234567', username: '0081234567', newPassword: 'Ab3kP9mX' }],
    'SMKN 1 Nusantara'
  );
  assert.match(singleText, /SMKN 1 Nusantara/);
  assert.match(singleText, /Reza Putra/);
  assert.match(singleText, /0081234567/);
  assert.match(singleText, /Ab3kP9mX/);
});

// =========================================================================
// 3. 2-SHEET STUDENT EXCEL TEMPLATE & VALIDATOR
// =========================================================================
test('buildStudentTemplateWorkbook creates 2 sheets with Text (@) format on NISN & No_WhatsApp', () => {
  const wb = buildStudentTemplateWorkbook();
  assert.deepEqual(wb.SheetNames, [STUDENT_SHEET_NAME, STUDENT_GUIDE_SHEET_NAME]);

  const dataSheet = wb.Sheets[STUDENT_SHEET_NAME];
  assert.ok(dataSheet);

  // Header row check
  STUDENT_EXCEL_HEADERS.forEach((expectedHeader, colIdx) => {
    const colLetter = String.fromCharCode(65 + colIdx);
    assert.equal(dataSheet[`${colLetter}1`].v, expectedHeader);
  });

  // NISN (col A) & No_WhatsApp (col E) must be Text ('s' + z: '@') including empty template rows
  assert.equal(dataSheet.A2.v, '0081234567');
  assert.equal(dataSheet.A2.t, 's');
  assert.equal(dataSheet.A2.z, '@');

  assert.equal(dataSheet.E2.v, '6281234567811');
  assert.equal(dataSheet.E2.t, 's');
  assert.equal(dataSheet.E2.z, '@');

  assert.equal(dataSheet.A50.z, '@');
  assert.equal(dataSheet.E50.z, '@');

  // Round-trip write/read buffer preserves leading zeros
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const reloaded = XLSX.read(buf, { type: 'buffer', raw: false });
  const rows = XLSX.utils.sheet_to_json(reloaded.Sheets[STUDENT_SHEET_NAME], {
    defval: '',
    raw: false
  });
  assert.equal(rows[0].NISN, '0081234567');
  assert.equal(rows[0].No_WhatsApp, '6281234567811');

  const guideRows = XLSX.utils.sheet_to_json(reloaded.Sheets[STUDENT_GUIDE_SHEET_NAME]);
  assert.ok(guideRows.length >= 7);
});

test('parseAndValidateStudentRows validates required fields, duplicate NISN, WA format & Password fallback', () => {
  const existing = [{ nisn: '0099999999', username: '0099999999', name: 'Siswa Lama' }];
  const sampleInput = [
    {
      NISN: '0081112223',
      Nama_Lengkap: 'Budi Santoso',
      Jenis_Kelamin: 'L',
      Kelas: 'SMK 10 TKJ',
      No_WhatsApp: '0812-3456-7890',
      Email: 'budi@sekolah.sch.id',
      Password_Awal: '' // harus otomatis terisi NISN!
    },
    {
      NISN: '0081112223', // duplikat dalam file
      Nama_Lengkap: 'Budi Duplikat',
      Jenis_Kelamin: 'L',
      Kelas: 'SMK 10 TKJ',
      No_WhatsApp: '6281234567891',
      Email: '',
      Password_Awal: 'rahasia'
    },
    {
      NISN: '0099999999', // duplikat DB
      Nama_Lengkap: 'Siswa Sudah Ada',
      Jenis_Kelamin: 'P',
      Kelas: 'SMA 11 IPA',
      No_WhatsApp: '6281234567892',
      Email: '',
      Password_Awal: ''
    },
    {
      NISN: '0083334445',
      Nama_Lengkap: '', // nama kosong
      Jenis_Kelamin: 'X', // gender tidak valid
      Kelas: 'SMP 8B',
      No_WhatsApp: 'abc123', // WA tidak valid
      Email: 'bukan-email', // email tidak valid
      Password_Awal: '12' // password terlalu pendek
    }
  ];

  const strictRes = parseAndValidateStudentRows(sampleInput, existing, {
    allowUpdateExisting: false
  });
  assert.equal(strictRes.summary.total, 4);
  assert.equal(strictRes.summary.valid, 1);
  assert.equal(strictRes.summary.invalid, 3);

  const validRow = strictRes.validRows[0];
  assert.equal(validRow.nisn, '0081112223');
  assert.equal(validRow.password, '0081112223');
  assert.equal(validRow.passwordUsedDefault, true);
  assert.equal(validRow.phone, '6281234567890');
  assert.equal(validRow.jenjang, 'SMK');
  assert.equal(validRow.kelas, '10');
  assert.equal(validRow.jurusan, 'TKJ');

  // With allowUpdateExisting: true, row #3 becomes valid update
  const updateRes = parseAndValidateStudentRows(sampleInput, existing, {
    allowUpdateExisting: true
  });
  assert.equal(updateRes.summary.valid, 2);
  assert.equal(updateRes.validRows[1].isUpdate, true);

  // Class parser edge cases
  const romawi = parseStudentClassDescriptor('XI BM 2');
  assert.equal(romawi.jenjang, 'SMK');
  assert.equal(romawi.kelas, '11');
  assert.equal(romawi.jurusan, 'BM');
});

// =========================================================================
// 4. SIBI KEMENDIKDASMEN & BATCH PDF URL IMPORTER UTILITIES
// =========================================================================
test('normalizeSibiAssetUrl rewrites legacy static kemdikbud/kemendikdasmen hosts to active CDN', () => {
  assert.equal(
    normalizeSibiAssetUrl(
      'https://static.buku.kemdikbud.go.id/content/pdf/bukuteks/kurikulum21/KKA_BS_KLS_10.pdf'
    ),
    'https://static-sc.cloudapp.web.id/content/pdf/bukuteks/kurikulum21/KKA_BS_KLS_10.pdf'
  );
  assert.equal(
    normalizeSibiAssetUrl(
      'https://files.cloudapp.web.id/buku/BukuPendidikan/Contoh.pdf'
    ),
    'https://files.cloudapp.web.id/buku/BukuPendidikan/Contoh.pdf'
  );
});

test('mapSibiBookToLibraryPayload maps official SIBI JSON book cleanly into library payload', () => {
  const mapped = mapSibiBookToLibraryPayload(
    {
      id: '3854',
      title: 'Koding dan Kecerdasan Artifisial untuk SMA/MA Kelas XI',
      slug: 'koding-xi',
      image: 'https://static.buku.kemdikbud.go.id/content/image/cover.png',
      attachment: 'https://static.buku.kemdikbud.go.id/content/pdf/koding_xi.pdf',
      class: '11',
      level: 'SMA/MA/SMK/MAK',
      writer: 'Tim Pusbuk',
      publisher: 'Pusat Perbukuan',
      isbn: '978-634-00-2043-4',
      curriculum: '2025',
      book_type: 'buku_siswa',
      subject: 'koding-dan-kecerdasan-artifisial'
    },
    { preferredJenjang: 'SMK', defaultStock: 0, source: 'merdeka' }
  );

  assert.equal(mapped.kodeBuku, 'SIBI-3854');
  assert.equal(mapped.jenjang, 'SMK');
  assert.equal(mapped.kelas, '11');
  assert.equal(mapped.jurusan, 'TKJ');
  assert.equal(mapped.category, 'Artificers Craft');
  assert.equal(mapped.totalStock, 0);
  assert.equal(mapped.publicationYear, 2025);
  assert.match(mapped.coverUrl, /^https:\/\/static-sc\.cloudapp\.web\.id\//);
  assert.match(mapped.pdfUrl, /^https:\/\/static-sc\.cloudapp\.web\.id\//);
});

test('parseBatchPdfUrls parses multiple lines with custom titles, auto-detects class, and rejects duplicates/invalid lines', () => {
  const input = [
    'Matematika Kelas 10 | https://drive.google.com/file/d/abc123/view',
    'https://static.buku.kemdikbud.go.id/content/pdf/IPA_SMP_KLS_8.pdf',
    'https://drive.google.com/file/d/abc123/view',
    'bukan-link-valid'
  ].join('\n');

  const rows = parseBatchPdfUrls(input, { jenjang: 'SMK', kelas: '10', defaultStock: 0 });
  assert.equal(rows.length, 4);
  assert.equal(rows[0].isValid, true);
  assert.equal(rows[0].title, 'Matematika Kelas 10');
  assert.equal(rows[1].isValid, true);
  assert.equal(rows[1].jenjang, 'SMP');
  assert.equal(rows[1].kelas, '8');
  assert.match(rows[1].pdfUrl, /^https:\/\/static-sc\.cloudapp\.web\.id\//);
  assert.equal(rows[2].isValid, false); // duplicate URL
  assert.equal(rows[3].isValid, false); // invalid URL
});
