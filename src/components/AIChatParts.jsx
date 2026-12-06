import React from 'react';
import {
  BookOpen,
  Eye,
  FlaskConical,
  MapPin,
  Sparkles,
  Layers
} from 'lucide-react';

// ============================================================================
// SAFE INLINE MARKDOWN RENDERER (**bold**, *italic*, bullets, quotes)
// ============================================================================
function renderInlineSegments(line) {
  const parts = String(line || '').split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#F4E8C1]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic opacity-90">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function AIFormattedText({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[#E7DEC3]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        if (line.trim() === '---') {
          return <hr key={idx} className="border-[#D4AF37]/25 my-1.5" />;
        }
        if (line.trim().startsWith('> ')) {
          return (
            <blockquote
              key={idx}
              className="pl-3 py-1 border-l-2 border-[#D4AF37]/60 bg-black/25 rounded-r-lg text-[11px] italic text-[#D7CCB0]"
            >
              {renderInlineSegments(line.trim().slice(2))}
            </blockquote>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {renderInlineSegments(line)}
          </p>
        );
      })}
    </div>
  );
}

// ============================================================================
// AI STATUS BADGE (Emerald = Gemini API Active, Amber = Local Library Engine)
// ============================================================================
function describeFallbackReason(reason = '') {
  if (!reason || reason === 'NO_API_KEY') {
    return 'API Key Gemini belum terdeteksi di .env / Environment Variables Vercel (isi GEMINI_API_KEY atau VITE_GEMINI_API_KEY).';
  }
  if (reason === 'INVALID_API_KEY' || reason === 'API_KEY_FORBIDDEN') {
    return 'API Key Gemini ditolak oleh Google (cek apakah key valid/aktif & tidak dibatasi domain).';
  }
  if (reason === 'QUOTA_EXCEEDED') {
    return 'Kuota gratis Gemini API sedang penuh (HTTP 429) — otomatis beralih sementara ke Local Library Engine.';
  }
  return `Gemini sedang tidak dapat dijangkau (${reason}) — otomatis menggunakan Local Library Engine.`;
}

export function AIStatusBadge({ mode = 'local', compact = false, fallbackReason = '' }) {
  const isGemini = mode === 'gemini';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
        isGemini
          ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/45 shadow-[0_0_10px_rgba(16,185,129,0.25)]'
          : 'bg-amber-950/80 text-amber-300 border-amber-500/45 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
      }`}
      title={
        isGemini
          ? 'Terhubung langsung ke Google Gemini 2.5 Flash API dengan konteks database perpustakaan'
          : describeFallbackReason(fallbackReason)
      }
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          isGemini ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'
        }`}
      />
      <span>
        {isGemini
          ? compact
            ? 'Gemini Active'
            : 'Gemini 2.5 Flash'
          : compact
            ? 'Local Engine'
            : 'Local Library Engine'}
      </span>
    </span>
  );
}

// ============================================================================
// ANIMATED TYPING INDICATOR ("Brewing response...")
// ============================================================================
export function BrewingIndicator({ label = 'Brewing response...' }) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/45 flex items-center justify-center shrink-0">
        <FlaskConical className="w-3.5 h-3.5 text-[#D4AF37] animate-pulse" />
      </div>
      <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-[#1A1512] border border-[#D4AF37]/30 inline-flex items-center gap-2.5">
        <span className="text-[11px] font-cinzel text-[#D4AF37] italic tracking-wide">
          {label}
        </span>
        <span className="inline-flex items-center gap-1">
          <span
            className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce"
            style={{ animationDelay: '0ms' }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] animate-bounce"
            style={{ animationDelay: '140ms' }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce"
            style={{ animationDelay: '280ms' }}
          />
        </span>
      </div>
    </div>
  );
}

// ============================================================================
// INTERACTIVE BOOK RECOMMENDATION CARD INSIDE AI REPLIES
// ============================================================================
export function AIBookCard({
  book,
  onInspectBook,
  onReadDigital,
  onManageInventory,
  variant = 'visitor' // 'visitor' | 'admin'
}) {
  if (!book) return null;

  const avail = Number(book.availableStock ?? 0);
  const total = Number(book.totalStock ?? 0);
  const isPureDigital = Boolean(book.isPureDigital || (total === 0 && book.pdfUrl));
  const isOutOfStock = !isPureDigital && avail <= 0;
  const isLowStock = !isPureDigital && avail > 0 && avail <= 2;

  return (
    <div className="p-2.5 rounded-xl bg-[#12100E] border border-[#D4AF37]/30 hover:border-[#D4AF37]/65 transition-all flex items-start gap-2.5 group">
      {/* Mini Cover */}
      <div className="w-10 h-14 rounded-lg bg-[#1E1916] border border-[#D4AF37]/35 overflow-hidden flex items-center justify-center shrink-0">
        {book.coverUrl ? (
          <img
            src={book.coverUrl}
            alt={book.title}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <Sparkles className="w-4 h-4 text-[#D4AF37]/80" />
        )}
      </div>

      {/* Info */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-1.5">
          <h4 className="font-cinzel font-bold text-[11px] text-[#F4E8C1] leading-snug line-clamp-2 group-hover:text-[#D4AF37] transition-colors">
            {book.title}
          </h4>
        </div>

        <p className="text-[10px] text-[#A89F91] truncate">
          {book.author}
          {book.jenjang && book.jenjang !== 'Umum' ? ` • ${book.jenjang} Kls ${book.kelas}` : ''}
        </p>

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {isPureDigital ? (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35">
              E-Book Digital
            </span>
          ) : isOutOfStock ? (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/35">
              Stok Fisik Habis (0/{total})
            </span>
          ) : isLowStock ? (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/35">
              Menipis: {avail}/{total} eks.
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
              Tersedia {avail} eks.
            </span>
          )}

          {book.shelf && (
            <span className="inline-flex items-center gap-0.5 text-[9px] text-[#A89F91] truncate max-w-[140px]">
              <MapPin className="w-2.5 h-2.5 text-[#D4AF37] shrink-0" />
              <span className="truncate">{book.shelf}</span>
            </span>
          )}
        </div>

        {/* Interactive Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {onInspectBook && (
            <button
              type="button"
              onClick={() => onInspectBook(book)}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-[#D4AF37]/15 text-[#F4E8C1] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 transition-all inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3 text-[#D4AF37]" />
              <span>Detail</span>
            </button>
          )}
          {onReadDigital && (
            <button
              type="button"
              onClick={() => onReadDigital(book)}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-purple-500/15 text-purple-200 border border-purple-500/40 hover:bg-purple-500/25 transition-all inline-flex items-center gap-1 cursor-pointer"
            >
              <BookOpen className="w-3 h-3 text-purple-300" />
              <span>{book.pdfUrl ? 'Baca PDF / Digital' : 'Baca E-Grimoire'}</span>
            </button>
          )}
          {variant === 'admin' && onManageInventory && (
            <button
              type="button"
              onClick={() => onManageInventory(book)}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-all inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3 h-3" />
              <span>Kelola Stok</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
