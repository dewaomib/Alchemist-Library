/**
 * Utilitas Manajemen Reset Password Siswa oleh Admin:
 * - Generate password acak 8 karakter alfanumerik yang mudah dibaca (tanpa karakter ambigu 0/O/1/l/I)
 * - Resolusi password default berbasis NISN siswa
 * - Format pesan "Salin Info Login" untuk dibagikan ke siswa
 */
import { normalizeNisn } from './libraryUtils.js';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghjkmnpqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const ALL_READABLE_CHARS = `${UPPER_CHARS}${LOWER_CHARS}${DIGIT_CHARS}`;

function randomInt(max) {
  if (max <= 1) return 0;
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Menghasilkan password alfanumerik acak yang mudah dibaca (default 8 karakter).
 * Dijamin mengandung huruf besar, huruf kecil, dan angka, tanpa karakter ambigu (0, O, 1, l, I).
 */
export function generateReadablePassword(length = 8) {
  const safeLen = Math.max(6, Math.min(24, Number(length) || 8));
  const picks = [
    UPPER_CHARS[randomInt(UPPER_CHARS.length)],
    LOWER_CHARS[randomInt(LOWER_CHARS.length)],
    DIGIT_CHARS[randomInt(DIGIT_CHARS.length)]
  ];

  while (picks.length < safeLen) {
    picks.push(ALL_READABLE_CHARS[randomInt(ALL_READABLE_CHARS.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = picks.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    const tmp = picks[i];
    picks[i] = picks[j];
    picks[j] = tmp;
  }

  return picks.join('');
}

/**
 * Password default siswa: mengutamakan NISN siswa; fallback ke username atau "perpus123".
 */
export function resolveDefaultMemberPassword(member) {
  const nisn = normalizeNisn(member?.nisn || '');
  if (nisn && nisn.length >= 4) return nisn;
  const username = String(member?.username || '').trim();
  if (username && username.length >= 4) return username;
  return 'perpus123';
}

/**
 * Susun teks ringkasan informasi login baru siap salin (clipboard / WhatsApp).
 */
export function buildResetLoginInfoText(results = [], schoolName = 'Perpustakaan Sekolah') {
  const list = Array.isArray(results) ? results : results ? [results] : [];
  if (list.length === 0) return '';

  if (list.length === 1) {
    const item = list[0];
    const lines = [
      `Info Login Perpustakaan Digital — ${schoolName}`,
      `Nama Lengkap : ${item.nama || item.name || '-'}`,
      `NISN         : ${item.nisn || '-'}`,
      `Username     : ${item.username || '-'}`,
      `Password Baru: ${item.newPassword || '-'}`,
      '',
      'Silakan login menggunakan Username atau NISN dan Password Baru di atas.'
    ];
    return lines.join('\n');
  }

  const header = `Daftar Reset Password Anggota — ${schoolName} (${list.length} akun)\n${'='.repeat(48)}`;
  const body = list
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.nama || item.name || '-'} | NISN: ${item.nisn || '-'} | Username: ${
          item.username || '-'
        } | Password Baru: ${item.newPassword || '-'}`
    )
    .join('\n');

  return `${header}\n${body}`;
}
