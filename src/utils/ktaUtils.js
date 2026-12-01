/**
 * Utilitas Kartu Tanda Anggota (KTA) Digital:
 * - Generate QR Code unik (NISN / ID Anggota)
 * - Ekstraksi kode anggota dari hasil scan QR/Barcode kamera
 * - Perhitungan masa berlaku kartu anggota (sinkron dengan pengaturan sekolah)
 * - Render & Unduh KTA PNG (high-DPI 300 DPI CR80) dengan logo & warna tema sekolah dinamis
 * - Unduh KTA PDF satuan (ukuran kartu CR80 85.6 × 54 mm)
 * - Cetak Massal KTA PDF ukuran A4 (8 kartu / lembar dengan garis potong)
 */
import { normalizeNisn } from './libraryUtils.js';
import {
  darkenHex,
  DEFAULT_SCHOOL_SETTINGS,
  hexToRgb,
  lightenHex,
  normalizeHexColor,
  normalizeSchoolSettings,
  resolveKtaValidityText,
  rgbaFromHex
} from './schoolSettingsUtils.js';

export const SCHOOL_KTA_INFO = {
  schoolName: DEFAULT_SCHOOL_SETTINGS.nama_sekolah,
  libraryName: DEFAULT_SCHOOL_SETTINGS.nama_perpustakaan,
  archiveSubtitle: "The Grand Alchemist's Archive",
  address: DEFAULT_SCHOOL_SETTINGS.alamat_lengkap
};

/**
 * Nilai QR Code unik per anggota: mengutamakan NISN teks, lalu ID Kartu/Guild, lalu username.
 */
export function getMemberQrValue(member) {
  if (!member) return '';
  const nisn = normalizeNisn(member.nisn || '');
  if (nisn) return nisn;
  const card = String(member.cardCode || member.guildId || member.guild_id || '').trim();
  if (card) return card;
  return String(member.username || member.id || '').trim();
}

/**
 * Ekstrak kode anggota (NISN / ID Kartu / Username) dari hasil pindaian QR Code.
 */
export function extractMemberCodeFromScan(rawValue) {
  const text = String(rawValue || '').trim();
  if (!text) return '';

  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const parsed = JSON.parse(text);
      const found =
        parsed.nisn || parsed.cardCode || parsed.guildId || parsed.id || parsed.username;
      if (found) return String(found).trim();
    } catch {
      // lanjut ke parser biasa
    }
  }

  const nisnMatch = text.match(/NISN[:=]([0-9]+)/i);
  if (nisnMatch && nisnMatch[1]) return nisnMatch[1].trim();
  const idMatch = text.match(/(?:ID|CARD)[:=]([A-Za-z0-9._-]+)/i);
  if (idMatch && idMatch[1]) return idMatch[1].trim();

  return text;
}

export function getMemberInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Hitung masa berlaku KTA otomatis berdasarkan tingkat kelas / peran anggota.
 */
export function computeKtaValidity(member, referenceDate = new Date()) {
  const now = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0..11
  const academicStartYear = currentMonth >= 6 ? currentYear : currentYear - 1;

  const role = String(member?.role || 'siswa').toLowerCase();
  const kelasNum = Number(member?.kelas || member?.level || 0);

  let yearsRemaining = 3;
  if (role === 'siswa') {
    if (kelasNum === 9 || kelasNum === 12) yearsRemaining = 1;
    else if (kelasNum === 8 || kelasNum === 11) yearsRemaining = 2;
    else yearsRemaining = 3;
  } else {
    yearsRemaining = 3;
  }

  const expiryYear = academicStartYear + yearsRemaining;
  return {
    validUntilISO: `${expiryYear}-06-30`,
    validUntilLabel: `30 Juni ${expiryYear}`,
    academicYearLabel: `${academicStartYear}/${academicStartYear + 1}`
  };
}

export function getMemberRoleLabel(member) {
  const role = String(member?.role || 'siswa').toLowerCase();
  if (role === 'admin') return 'PUSTAKAWAN / ADMIN';
  if (role === 'guru') return 'GURU / PENDIDIK';
  return 'ANGGOTA SISWA';
}

export function getMemberClassDisplay(member) {
  if (!member) return '-';
  if (member.className && member.className !== 'Umum') return member.className;
  if (member.classLabel && member.classLabel !== 'Umum') return member.classLabel;
  if (member.jenjang && member.kelas) {
    const jur = member.jurusan && member.jurusan !== 'Semua Jurusan' ? ` ${member.jurusan}` : '';
    return `${member.jenjang} Kelas ${member.kelas}${jur}`;
  }
  return member.role === 'guru'
    ? 'Dewan Guru'
    : member.role === 'admin'
      ? 'Pengurus Perpustakaan'
      : 'Anggota Umum';
}

/**
 * Bangun palet warna harmonis KTA Digital berdasarkan warna tema sekolah (`warna_tema_kta`)
 * dan gaya kartu ('modern' | 'classic').
 */
export function buildKtaThemePalette(schoolSettings, variant = 'modern') {
  const settings = normalizeSchoolSettings(schoolSettings);
  const accent = normalizeHexColor(settings.warna_tema_kta, '#1E3A8A');
  const isModern = variant === 'modern';

  if (isModern) {
    return {
      accent,
      accentLight: lightenHex(accent, 0.42),
      accentSoft: lightenHex(accent, 0.65),
      bgStart: darkenHex(accent, 0.72),
      bgMid: darkenHex(accent, 0.18),
      bgEnd: darkenHex(accent, 0.56),
      headerBg: 'rgba(9, 14, 28, 0.58)',
      borderColor: rgbaFromHex(lightenHex(accent, 0.35), 0.58),
      stripeGradient: `linear-gradient(90deg, ${lightenHex(accent, 0.45)} 0%, ${accent} 55%, #10B981 100%)`,
      cardGradient: `linear-gradient(135deg, ${darkenHex(accent, 0.72)} 0%, ${darkenHex(accent, 0.18)} 55%, ${darkenHex(accent, 0.56)} 100%)`,
      rgbAccent: hexToRgb(accent),
      rgbAccentLight: hexToRgb(lightenHex(accent, 0.42)),
      rgbBgStart: hexToRgb(darkenHex(accent, 0.74)),
      rgbHeader: hexToRgb(darkenHex(accent, 0.32))
    };
  }

  return {
    accent,
    accentLight: lightenHex(accent, 0.45),
    accentSoft: '#F4E8C1',
    bgStart: '#14110E',
    bgMid: darkenHex(accent, 0.68),
    bgEnd: '#12241D',
    headerBg: 'rgba(10, 8, 6, 0.68)',
    borderColor: rgbaFromHex(lightenHex(accent, 0.25), 0.6),
    stripeGradient: `linear-gradient(90deg, #10B981 0%, ${accent} 50%, #D4AF37 100%)`,
    cardGradient: `linear-gradient(135deg, #14110E 0%, ${darkenHex(accent, 0.66)} 55%, #12241D 100%)`,
    rgbAccent: hexToRgb(accent),
    rgbAccentLight: hexToRgb(lightenHex(accent, 0.45)),
    rgbBgStart: hexToRgb('#16120E'),
    rgbHeader: hexToRgb(darkenHex(accent, 0.55))
  };
}

/**
 * Generate Data URL PNG QR Code dengan kontras tinggi & margin aman untuk scanner kamera.
 */
export async function generateQrDataUrl(value, options = {}) {
  const text = String(value || '').trim();
  if (!text) return '';
  const QRCodeMod = await import('qrcode');
  const QRCode = QRCodeMod.default || QRCodeMod;
  return QRCode.toDataURL(text, {
    width: options.width || 320,
    margin: options.margin ?? 2,
    errorCorrectionLevel: options.errorCorrectionLevel || 'M',
    color: {
      dark: options.dark || '#0F172A',
      light: options.light || '#FFFFFF'
    }
  });
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Konversi Data URL (PNG/JPG/WEBP) atau URL gambar menjadi format PNG aman untuk jsPDF.addImage.
 */
export async function prepareImageForPdf(src) {
  const clean = String(src || '').trim();
  if (!clean || typeof document === 'undefined') return null;

  if (/^data:image\/png;base64,/i.test(clean)) {
    return { dataUrl: clean, format: 'PNG' };
  }
  if (/^data:image\/jpe?g;base64,/i.test(clean)) {
    return { dataUrl: clean, format: 'JPEG' };
  }

  try {
    const img = await loadImage(clean);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width || 240;
    canvas.height = img.naturalHeight || img.height || 240;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/png'), format: 'PNG' };
  } catch {
    return null;
  }
}

function truncateCanvasText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let cut = str;
  while (cut.length > 3 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

/**
 * Render kartu KTA resolusi tinggi (1012 × 638 px ≈ 300 DPI untuk ukuran kartu CR80 85.6 × 54 mm)
 * menggunakan HTML5 Canvas 2D dengan logo, nama sekolah, warna tema, dan masa berlaku dinamis.
 */
export async function renderKtaCanvasDataUrl(member, options = {}) {
  const variant = options.variant || 'modern';
  const isModern = variant === 'modern';
  const school = normalizeSchoolSettings(options.schoolSettings);
  const palette = buildKtaThemePalette(school, variant);

  const qrValue = getMemberQrValue(member);
  const qrDataUrl =
    options.qrDataUrl || (await generateQrDataUrl(qrValue, { width: 320, margin: 2 }));
  const validity = computeKtaValidity(member);
  const validityText = resolveKtaValidityText(member, school, validity);
  const initials = getMemberInitials(member?.name || member?.nama);
  const roleLabel = getMemberRoleLabel(member);
  const classDisplay = getMemberClassDisplay(member);
  const displayName = member?.name || member?.nama || 'Anggota Perpustakaan';
  const cardId = member?.cardCode || member?.guildId || member?.username || '-';
  const nisnText = member?.nisn || '-';

  const W = 1012;
  const H = 638;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Outer rounded card clipping
  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, W, H, 32);
  ctx.clip();

  // Background gradient dinamis sesuai warna_tema_kta
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(0.55, palette.bgMid);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative glow orb
  const orb1 = ctx.createRadialGradient(840, 120, 20, 840, 120, 320);
  orb1.addColorStop(0, rgbaFromHex(palette.accentLight, 0.34));
  orb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, H);

  // Header band
  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(0, 0, W, 140);

  // Top accent stripe
  const stripeGrad = ctx.createLinearGradient(0, 0, W, 0);
  stripeGrad.addColorStop(0, palette.accentLight);
  stripeGrad.addColorStop(0.5, palette.accent);
  stripeGrad.addColorStop(1, isModern ? '#10B981' : '#D4AF37');
  ctx.fillStyle = stripeGrad;
  ctx.fillRect(0, 0, W, 10);

  // Header Logo Sekolah atau Emblem Fallback
  let drewSchoolLogo = false;
  if (school.logo_sekolah) {
    try {
      const logoImg = await loadImage(school.logo_sekolah);
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRectPath(ctx, 42, 34, 74, 74, 18);
      ctx.fill();
      ctx.save();
      drawRoundedRectPath(ctx, 46, 38, 66, 66, 14);
      ctx.clip();
      const ratio = Math.min(62 / logoImg.width, 62 / logoImg.height);
      const dw = logoImg.width * ratio;
      const dh = logoImg.height * ratio;
      ctx.drawImage(logoImg, 42 + (74 - dw) / 2, 34 + (74 - dh) / 2, dw, dh);
      ctx.restore();
      drewSchoolLogo = true;
    } catch {
      drewSchoolLogo = false;
    }
  }

  if (!drewSchoolLogo) {
    ctx.fillStyle = palette.accent;
    drawRoundedRectPath(ctx, 42, 34, 74, 74, 18);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 79, 72);
  }

  // Header Texts (Nama Sekolah & Perpustakaan Dinamis)
  const headerTextMaxW = 550;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.accentLight;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('KARTU TANDA ANGGOTA PERPUSTAKAAN', 138, 58);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(truncateCanvasText(ctx, school.nama_sekolah.toUpperCase(), headerTextMaxW), 138, 95);

  ctx.fillStyle = isModern ? '#CBD5E1' : '#C8BFA9';
  ctx.font = '15px sans-serif';
  const subHeader = school.npsn
    ? `${school.nama_perpustakaan} • NPSN ${school.npsn}`
    : school.nama_perpustakaan;
  ctx.fillText(truncateCanvasText(ctx, subHeader, headerTextMaxW), 138, 120);

  // Role Pill top-right
  const pillW = 225;
  const pillX = W - pillW - 42;
  ctx.fillStyle = rgbaFromHex(palette.accent, 0.28);
  ctx.strokeStyle = palette.accentLight;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, pillX, 48, pillW, 44, 22);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roleLabel, pillX + pillW / 2, 70);

  // Divider line under header
  ctx.strokeStyle = rgbaFromHex(palette.accentLight, 0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 140);
  ctx.lineTo(W, 140);
  ctx.stroke();

  // Left section: Avatar + Identity details
  const avatarX = 42;
  const avatarY = 178;
  const avatarSize = 156;
  ctx.fillStyle = rgbaFromHex(palette.accent, 0.22);
  ctx.strokeStyle = palette.accentLight;
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, avatarX, avatarY, avatarSize, avatarSize, 26);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, avatarX + avatarSize / 2, avatarY + avatarSize / 2 + 4);

  // Member Details Column
  const infoX = 228;
  const infoMaxW = 445;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = palette.accentLight;
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('NAMA LENGKAP', infoX, 200);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(truncateCanvasText(ctx, displayName, infoMaxW), infoX, 240);

  const drawField = (label, value, x, y, maxW, mono = false) => {
    ctx.fillStyle = isModern ? '#94A3B8' : '#A89F91';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(label, x, y);
    ctx.fillStyle = mono ? '#6EE7B7' : '#FFFFFF';
    ctx.font = mono ? 'bold 23px monospace' : 'bold 21px sans-serif';
    ctx.fillText(truncateCanvasText(ctx, value, maxW), x, y + 30);
  };

  drawField('NISN', nisnText, infoX, 294, 215, true);
  drawField('ID ANGGOTA', cardId, infoX + 230, 294, 215, true);
  drawField('KELAS / UNIT', classDisplay, infoX, 376, infoMaxW, false);

  // Bottom Validity Strip on Left
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.strokeStyle = rgbaFromHex(palette.accentLight, 0.32);
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, 42, 472, 628, 114, 20);
  ctx.fill();
  ctx.stroke();

  drawField('MASA BERLAKU', validityText, 68, 514, 340, false);
  drawField('STATUS', 'AKTIF TERVERIFIKASI', 425, 514, 225, false);

  // Right Section: Pure White High-Contrast QR Box
  const qrBoxX = 702;
  const qrBoxY = 176;
  const qrBoxW = 268;
  const qrBoxH = 410;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 24);
  ctx.fill();

  if (qrDataUrl) {
    try {
      const qrImg = await loadImage(qrDataUrl);
      ctx.drawImage(qrImg, qrBoxX + 18, qrBoxY + 20, 232, 232);
    } catch {
      // Abaikan jika gagal memuat QR
    }
  }

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('SCAN QR ANGGOTA', qrBoxX + qrBoxW / 2, qrBoxY + 290);

  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 21px monospace';
  ctx.fillText(truncateCanvasText(ctx, qrValue, 240), qrBoxX + qrBoxW / 2, qrBoxY + 324);

  ctx.fillStyle = '#64748B';
  ctx.font = '14px sans-serif';
  ctx.fillText('Berlaku untuk Presensi Kiosk', qrBoxX + qrBoxW / 2, qrBoxY + 358);
  ctx.fillText('& Sirkulasi Peminjaman Buku', qrBoxX + qrBoxW / 2, qrBoxY + 380);

  // Outer subtle border
  ctx.restore();
  ctx.strokeStyle = palette.borderColor;
  ctx.lineWidth = 4;
  drawRoundedRectPath(ctx, 2, 2, W - 4, H - 4, 30);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

export async function downloadKtaPng(member, options = {}) {
  const dataUrl = await renderKtaCanvasDataUrl(member, options);
  const link = document.createElement('a');
  const code = getMemberQrValue(member).replace(/[^a-zA-Z0-9_-]+/g, '') || 'anggota';
  const safeName = String(member?.name || member?.nama || 'KTA')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30);
  link.href = dataUrl;
  link.download = `KTA_${code}_${safeName}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return dataUrl;
}

/**
 * Gambar 1 kartu KTA vektor + QR Code + Logo Sekolah + Warna Tema Dinamis pada jsPDF (85.6 × 54 mm).
 */
function drawKtaCardOnPdf(
  doc,
  member,
  qrDataUrl,
  x,
  y,
  w = 85.6,
  h = 54,
  variant = 'modern',
  schoolSettings = DEFAULT_SCHOOL_SETTINGS,
  logoPdfAsset = null
) {
  const school = normalizeSchoolSettings(schoolSettings);
  const palette = buildKtaThemePalette(school, variant);
  const validity = computeKtaValidity(member);
  const validityText = resolveKtaValidityText(member, school, validity);
  const initials = getMemberInitials(member?.name || member?.nama);
  const roleLabel = getMemberRoleLabel(member);
  const classDisplay = getMemberClassDisplay(member);
  const displayName = member?.name || member?.nama || 'Anggota';
  const cardId = member?.cardCode || member?.guildId || member?.username || '-';
  const nisnText = member?.nisn || '-';
  const qrValue = getMemberQrValue(member);

  // Card base background
  doc.setFillColor(palette.rgbBgStart.r, palette.rgbBgStart.g, palette.rgbBgStart.b);
  doc.setDrawColor(palette.rgbAccentLight.r, palette.rgbAccentLight.g, palette.rgbAccentLight.b);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, w, h, 2.6, 2.6, 'FD');

  // Header band
  doc.setFillColor(palette.rgbHeader.r, palette.rgbHeader.g, palette.rgbHeader.b);
  doc.roundedRect(x + 0.3, y + 0.3, w - 0.6, 12.6, 2.2, 2.2, 'F');
  doc.rect(x + 0.3, y + 9.2, w - 0.6, 3.7, 'F');

  // Top accent bar
  doc.setFillColor(palette.rgbAccent.r, palette.rgbAccent.g, palette.rgbAccent.b);
  doc.rect(x + 0.5, y + 0.3, w - 1, 1.2, 'F');

  // Optional Logo Sekolah on left of header
  let textStartX = x + 3.5;
  if (logoPdfAsset?.dataUrl) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(x + 3.2, y + 2.5, 8.2, 8.2, 1.4, 1.4, 'F');
      doc.addImage(logoPdfAsset.dataUrl, logoPdfAsset.format, x + 3.8, y + 3.1, 7, 7);
      textStartX = x + 13;
    } catch {
      textStartX = x + 3.5;
    }
  }

  // Header text
  const headerMaxW = w - (textStartX - x) - 24;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.7);
  doc.setTextColor(palette.rgbAccentLight.r, palette.rgbAccentLight.g, palette.rgbAccentLight.b);
  doc.text('KARTU TANDA ANGGOTA PERPUSTAKAAN', textStartX, y + 4.9);

  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  const schoolTitleLine = doc.splitTextToSize(school.nama_sekolah.toUpperCase(), headerMaxW)[0] || school.nama_sekolah;
  doc.text(schoolTitleLine, textStartX, y + 8.7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.4);
  doc.setTextColor(203, 213, 225);
  const subText = school.npsn
    ? `${school.nama_perpustakaan} • NPSN ${school.npsn}`
    : school.nama_perpustakaan;
  doc.text(doc.splitTextToSize(subText, headerMaxW)[0] || subText, textStartX, y + 11.4);

  // Role pill top-right
  doc.setFillColor(palette.rgbAccent.r, palette.rgbAccent.g, palette.rgbAccent.b);
  doc.roundedRect(x + w - 22.5, y + 3.8, 19.5, 4.8, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.3);
  doc.setTextColor(255, 255, 255);
  doc.text(roleLabel.split(' ')[0], x + w - 12.75, y + 6.8, { align: 'center' });

  // Avatar box left
  const avX = x + 3.5;
  const avY = y + 15.4;
  doc.setFillColor(palette.rgbHeader.r, palette.rgbHeader.g, palette.rgbHeader.b);
  doc.setDrawColor(palette.rgbAccentLight.r, palette.rgbAccentLight.g, palette.rgbAccentLight.b);
  doc.setLineWidth(0.35);
  doc.roundedRect(avX, avY, 13.5, 13.5, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(initials, avX + 6.75, avY + 8.3, { align: 'center' });

  // Member details center
  const txtX = x + 19.2;
  const maxTxtW = 39;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.7);
  doc.setTextColor(palette.rgbAccentLight.r, palette.rgbAccentLight.g, palette.rgbAccentLight.b);
  doc.text('NAMA ANGGOTA', txtX, y + 17.6);

  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  const nameLines = doc.splitTextToSize(displayName, maxTxtW).slice(0, 2);
  doc.text(nameLines, txtX, y + 21.1);

  const metaStartY = nameLines.length > 1 ? y + 27.6 : y + 25.5;
  doc.setFontSize(4.5);
  doc.setTextColor(148, 163, 184);
  doc.text('NISN / ID ANGGOTA', txtX, metaStartY);
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(110, 231, 183);
  doc.text(`${nisnText !== '-' ? nisnText : cardId}`, txtX, metaStartY + 3.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.5);
  doc.setTextColor(148, 163, 184);
  doc.text('KELAS / UNIT', txtX, metaStartY + 7.2);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.9);
  doc.setTextColor(255, 255, 255);
  const classFit = doc.splitTextToSize(classDisplay, maxTxtW)[0] || classDisplay;
  doc.text(classFit, txtX, metaStartY + 10.3);

  // Validity footer bar on left
  doc.setFillColor(10, 12, 18);
  doc.roundedRect(x + 3.5, y + h - 10.8, 54.5, 7.6, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(4.2);
  doc.setTextColor(148, 163, 184);
  doc.text('MASA BERLAKU', x + 5.2, y + h - 7.5);
  doc.text('ID KARTU', x + 36, y + h - 7.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5);
  doc.setTextColor(255, 255, 255);
  const validLine = doc.splitTextToSize(validityText, 29)[0] || validityText;
  doc.text(validLine, x + 5.2, y + h - 4.7);
  doc.setFont('courier', 'bold');
  doc.setTextColor(palette.rgbAccentLight.r, palette.rgbAccentLight.g, palette.rgbAccentLight.b);
  doc.text(String(cardId).slice(0, 13), x + 36, y + h - 4.7);

  // Pure white QR container right (22.5 × 35.8 mm)
  const qrBoxX = x + w - 25.5;
  const qrBoxY = y + 15.2;
  const qrBoxW = 22.5;
  const qrBoxH = 35.6;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 2, 2, 'F');

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', qrBoxX + 1.5, qrBoxY + 1.8, 19.5, 19.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.4);
  doc.setTextColor(15, 23, 42);
  doc.text('SCAN QR KTA', qrBoxX + qrBoxW / 2, qrBoxY + 24.4, { align: 'center' });

  doc.setFont('courier', 'bold');
  doc.setFontSize(5.1);
  doc.setTextColor(palette.rgbAccent.r, palette.rgbAccent.g, palette.rgbAccent.b);
  const shortQr = String(qrValue).slice(0, 14);
  doc.text(shortQr, qrBoxX + qrBoxW / 2, qrBoxY + 28.1, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(3.8);
  doc.setTextColor(100, 116, 139);
  doc.text('Presensi & Pinjam', qrBoxX + qrBoxW / 2, qrBoxY + 32.3, { align: 'center' });
}

/**
 * Unduh KTA satuan ukuran resmi CR80 (85.6 × 54 mm) sebagai PDF.
 */
export async function downloadKtaSinglePdf(member, options = {}) {
  const { jsPDF } = await import('jspdf');
  const school = normalizeSchoolSettings(options.schoolSettings);
  const qrValue = getMemberQrValue(member);
  const [qrDataUrl, logoPdfAsset] = await Promise.all([
    generateQrDataUrl(qrValue, { width: 320, margin: 1 }),
    school.logo_sekolah ? prepareImageForPdf(school.logo_sekolah) : Promise.resolve(null)
  ]);

  const doc = new jsPDF({ unit: 'mm', format: [85.6, 54], orientation: 'landscape' });

  drawKtaCardOnPdf(
    doc,
    member,
    qrDataUrl,
    0,
    0,
    85.6,
    54,
    options.variant || 'modern',
    school,
    logoPdfAsset
  );

  const code = qrValue.replace(/[^a-zA-Z0-9_-]+/g, '') || 'anggota';
  const safeName = String(member?.name || member?.nama || 'KTA')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30);
  doc.save(`KTA_${code}_${safeName}.pdf`);
}

/**
 * Cetak Massal KTA dalam layout siap cetak kertas A4 (2 kolom × 4 baris = 8 kartu per lembar A4)
 * lengkap dengan header sekolah dinamis dan garis potong (crop marks) presisi.
 */
export async function downloadKtaBulkA4Pdf(membersList = [], options = {}) {
  const list = Array.isArray(membersList) ? membersList : [];
  if (list.length === 0) {
    throw new Error('Pilih minimal satu anggota untuk dicetak KTA-nya.');
  }

  const { jsPDF } = await import('jspdf');
  const school = normalizeSchoolSettings(options.schoolSettings);
  const logoPdfAsset = school.logo_sekolah ? await prepareImageForPdf(school.logo_sekolah) : null;

  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const variant = options.variant || 'modern';
  const batchTitle = options.batchTitle || 'Cetak Massal KTA Perpustakaan';

  const cardW = 85.6;
  const cardH = 54;
  const cols = 2;
  const rows = 4;
  const perPage = cols * rows;
  const gapX = 12;
  const gapY = 10;
  const marginX = (210 - (cols * cardW + (cols - 1) * gapX)) / 2;
  const marginY = 24;

  const drawPageHeaderFooter = (pageNum, totalPages) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${school.nama_sekolah} — ${batchTitle}`, marginX, 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Ukuran CR80 (85.6 × 54 mm) • Total ${list.length} Kartu • Halaman ${pageNum}/${totalPages}`,
      210 - marginX,
      13,
      { align: 'right' }
    );
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginX, 16, 210 - marginX, 16);

    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Petunjuk cetak: Gunakan skala 100% (Actual Size) pada kertas PVC/Art Carton A4 lalu potong mengikuti garis putus-putus.',
      105,
      290,
      { align: 'center' }
    );
  };

  const totalPages = Math.ceil(list.length / perPage);

  for (let idx = 0; idx < list.length; idx += 1) {
    const member = list[idx];
    const pageIndex = Math.floor(idx / perPage);
    const posInPage = idx % perPage;

    if (idx > 0 && posInPage === 0) {
      doc.addPage();
    }
    if (posInPage === 0) {
      drawPageHeaderFooter(pageIndex + 1, totalPages);
    }

    const col = posInPage % cols;
    const row = Math.floor(posInPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = marginY + row * (cardH + gapY);

    doc.setDrawColor(180, 188, 200);
    doc.setLineWidth(0.15);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.rect(x - 1, y - 1, cardW + 2, cardH + 2);
    doc.setLineDashPattern([], 0);

    const qrValue = getMemberQrValue(member);
    const qrDataUrl = await generateQrDataUrl(qrValue, { width: 260, margin: 1 });
    drawKtaCardOnPdf(
      doc,
      member,
      qrDataUrl,
      x,
      y,
      cardW,
      cardH,
      variant,
      school,
      logoPdfAsset
    );
  }

  const slug = String(options.filenameSlug || 'Massal')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 32);
  doc.save(`KTA_A4_${slug}_${list.length}_Anggota.pdf`);
}
