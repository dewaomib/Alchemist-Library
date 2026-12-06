import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  GraduationCap,
  LogIn,
  RotateCcw,
  Send,
  Shield,
  Sparkles,
  X
} from 'lucide-react';
import { askAstralLibrarian, fetchAIStatus, getAIStatus } from '../lib/libraryAI';
import {
  AIBookCard,
  AIFormattedText,
  AIStatusBadge,
  BrewingIndicator
} from './AIChatParts';

const QUICK_PROMPTS_BY_ROLE = {
  siswa: [
    'Rekomendasikan buku seru untuk dibaca hari ini',
    'Buku apa saja yang bisa dibaca digital sekarang?'
  ],
  guru: [
    'Carikan buku dengan stok banyak untuk tugas kelas',
    'Rekomendasi literasi sains & sejarah'
  ],
  tamu: [
    'Bagaimana cara meminjam buku di sini?',
    'Koleksi buku paling populer apa saja?'
  ]
};

const READER_COMPANION_PROMPTS = [
  'Ringkas bab yang sedang kubaca ini',
  'Jelaskan istilah sulit di bab ini',
  'Buatkan kuis pemahaman singkat dari bab ini'
];

function buildWelcomeMessage(role, booksCount, readerContext) {
  if (readerContext?.book) {
    return (
      `✨ **Mode Pendamping E-Grimoire Aktif!**\n\n` +
      `Saya sedang membaca konteks **"${readerContext.book.title}"** (*${
        readerContext.currentChapter?.title || 'Bab I'
      }*).\n` +
      `Kamu bisa langsung minta ringkasan bab, penjelasan istilah sulit, atau kuis pemahaman singkat!`
    );
  }
  if (role === 'guru') {
    return (
      `Salam hormat, **Guild Mentor**! 📜\n\n` +
      `Saya **The Astral Librarian**, siap membantu Anda mencari paket buku dengan stok cukup untuk satu kelas, referensi KBM, atau memeriksa ketersediaan dari **${booksCount} koleksi** perpustakaan.`
    );
  }
  if (role === 'siswa') {
    return (
      `Halo, **Cendekiawan Muda**! ✨\n\n` +
      `Saya **The Astral Librarian**! Tanyakan ketersediaan buku di rak (*misal: "Apakah buku Bumi masih ada di rak?"*), cari e-book siap baca digital, atau minta rekomendasi bacaan seru hari ini.`
    );
  }
  return (
    `Selamat datang, **Pengunjung Tamu**! 🧭\n\n` +
    `Saya **The Astral Librarian** — pemandu perpustakaan digital Anda. Tanyakan jam operasional, cara meminjam buku, koleksi populer, atau cek ketersediaan dari **${booksCount} buku** di katalog kami!`
  );
}

export default function AstralLibrarianWidget({
  isOpen,
  onOpenChange,
  role = 'tamu',
  books = [],
  loans = [],
  quests = [],
  schoolSettings = null,
  readerContext = null, // { book, currentChapter, digitalPages }
  onClearReaderContext,
  onInspectBook,
  onOpenReader,
  onOpenPdfViewer,
  onPromptLogin
}) {
  const effectiveRole = role === 'guru' || role === 'siswa' ? role : 'tamu';
  const initialStatus = getAIStatus();
  const [activeMode, setActiveMode] = useState(initialStatus.mode);
  const [fallbackReason, setFallbackReason] = useState('');
  const [input, setInput] = useState('');
  const [isBrewing, setIsBrewing] = useState(false);
  const [messages, setMessages] = useState(() => [
    {
      id: 'astral-welcome',
      role: 'assistant',
      content: buildWelcomeMessage(effectiveRole, books.length, readerContext),
      recommendedBooks: [],
      mode: initialStatus.mode
    }
  ]);

  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const lastContextKeyRef = useRef(
    `${effectiveRole}:${readerContext?.book?.id || 'none'}:${readerContext?.currentChapter?.chapterNumber || 0}`
  );

  // Sync welcome context message when switching role or opening from a specific E-Grimoire book/chapter
  useEffect(() => {
    const nextKey = `${effectiveRole}:${readerContext?.book?.id || 'none'}:${
      readerContext?.currentChapter?.chapterNumber || 0
    }`;
    if (nextKey === lastContextKeyRef.current) return;
    lastContextKeyRef.current = nextKey;

    const status = getAIStatus();
    if (readerContext?.book) {
      setMessages((prev) => [
        ...prev,
        {
          id: `astral-ctx-${Date.now()}`,
          role: 'assistant',
          content: buildWelcomeMessage(effectiveRole, books.length, readerContext),
          recommendedBooks: [],
          mode: status.mode
        }
      ]);
    } else {
      setMessages([
        {
          id: `astral-role-${Date.now()}`,
          role: 'assistant',
          content: buildWelcomeMessage(effectiveRole, books.length, null),
          recommendedBooks: [],
          mode: status.mode
        }
      ]);
    }
  }, [effectiveRole, readerContext, books.length]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isBrewing, isOpen]);

  useEffect(() => {
    let cancelled = false;
    fetchAIStatus().then((status) => {
      if (!cancelled && status?.mode) {
        setActiveMode(status.mode);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 160);
    }
  }, [isOpen]);

  const sendMessage = async (promptText) => {
    const clean = String(promptText ?? input).trim();
    if (!clean || isBrewing) return;

    const userMsg = {
      id: `visitor-u-${Date.now()}`,
      role: 'user',
      content: clean
    };
    const priorHistory = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsBrewing(true);

    try {
      const response = await askAstralLibrarian({
        message: clean,
        history: priorHistory,
        role: effectiveRole,
        context: {
          books,
          loans,
          quests,
          schoolSettings,
          activeBook: readerContext?.book || null,
          activeChapter: readerContext?.currentChapter || null,
          digitalPages: readerContext?.digitalPages || null
        }
      });

      setActiveMode(response.mode || initialStatus.mode);
      setFallbackReason(response.mode === 'gemini' ? '' : response.fallbackReason || '');
      setMessages((prev) => [
        ...prev,
        {
          id: `visitor-a-${Date.now()}`,
          role: 'assistant',
          content: response.text,
          recommendedBooks: response.recommendedBooks || [],
          mode: response.mode || initialStatus.mode
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `visitor-err-${Date.now()}`,
          role: 'assistant',
          content:
            'Maaf, sambungan astral sedang berfluktuasi sejenak. Silakan kirim ulang pertanyaanmu!',
          recommendedBooks: [],
          mode: 'local'
        }
      ]);
    } finally {
      setIsBrewing(false);
    }
  };

  const handleResetChat = () => {
    const status = getAIStatus();
    setActiveMode(status.mode);
    setMessages([
      {
        id: `astral-reset-${Date.now()}`,
        role: 'assistant',
        content: buildWelcomeMessage(effectiveRole, books.length, readerContext),
        recommendedBooks: [],
        mode: status.mode
      }
    ]);
  };

  const handleReadFromCard = (cardBook) => {
    const fullBook = books.find((b) => b.id === cardBook.id) || cardBook;
    if (fullBook.pdfUrl && onOpenPdfViewer) {
      onOpenPdfViewer(fullBook);
      onOpenChange?.(false);
    } else if (onOpenReader) {
      onOpenReader(fullBook);
      onOpenChange?.(false);
    }
  };

  const quickChips = readerContext?.book
    ? READER_COMPANION_PROMPTS
    : QUICK_PROMPTS_BY_ROLE[effectiveRole] || QUICK_PROMPTS_BY_ROLE.tamu;

  const RoleIcon =
    effectiveRole === 'guru'
      ? GraduationCap
      : effectiveRole === 'siswa'
        ? Shield
        : Compass;

  const roleLabel =
    effectiveRole === 'guru'
      ? 'Layanan Guru'
      : effectiveRole === 'siswa'
        ? 'Layanan Siswa'
        : 'Pemandu Tamu';

  return (
    <>
      {/* FLOATING MAGICAL ORB BUTTON (BOTTOM-RIGHT) */}
      {!isOpen && (
        <div className="fixed bottom-5 right-5 z-[65] flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => onOpenChange?.(true)}
            aria-label="Buka The Astral Librarian — AI Layanan Perpustakaan"
            className="group relative flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-[#12100E] border-2 border-[#D4AF37] text-[#F4E8C1] shadow-[0_0_28px_rgba(212,175,55,0.42)] hover:shadow-[0_0_38px_rgba(16,185,129,0.55)] hover:scale-105 transition-all duration-300 cursor-pointer"
          >
            {/* Pulsing Aura Ring */}
            <span className="pointer-events-none absolute -inset-1 rounded-full bg-gradient-to-r from-[#D4AF37]/30 via-emerald-500/25 to-purple-500/30 blur-md opacity-70 group-hover:opacity-100 animate-pulse" />

            <span className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#D4AF37]/35 via-purple-500/25 to-emerald-500/30 border border-[#D4AF37]/80 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#D4AF37] group-hover:rotate-12 transition-transform" />
              <span
                className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#12100E] ${
                  activeMode === 'gemini' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
            </span>

            <span className="relative text-left hidden sm:block">
              <span className="font-cinzel font-bold text-xs text-[#F4E8C1] block leading-tight">
                Astral Librarian
              </span>
              <span className="text-[10px] text-[#D4AF37] block leading-tight">
                Tanya AI • {roleLabel}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* FLOATING CHAT PANEL (OBSIDIAN WOOD & GOLD FRAME) */}
      {isOpen && (
        <section
          role="dialog"
          aria-label="The Astral Librarian — AI Layanan Perpustakaan"
          className="fixed bottom-4 right-4 left-4 sm:left-auto z-[75] sm:w-[410px] h-[min(78vh,610px)] rounded-2xl bg-[#12100E] border-2 border-[#D4AF37]/75 shadow-[0_20px_60px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
        >
          {/* Top Accent Shimmer Bar */}
          <div className="h-1.5 w-full bg-gradient-to-r from-purple-500 via-[#D4AF37] to-emerald-400 shrink-0" />

          {/* Header */}
          <header className="px-4 py-3 bg-[#161210] border-b border-[#D4AF37]/30 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-500/25 via-[#D4AF37]/25 to-emerald-500/20 border border-[#D4AF37]/70 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="font-cinzel font-bold text-sm text-[#F4E8C1] truncate">
                    The Astral Librarian
                  </h3>
                  <AIStatusBadge mode={activeMode} fallbackReason={fallbackReason} compact />
                </div>
                <p className="text-[10px] text-[#A89F91] flex items-center gap-1 truncate">
                  <RoleIcon className="w-3 h-3 text-[#D4AF37] shrink-0" />
                  <span>{roleLabel} • AI Katalog &amp; E-Grimoire</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetChat}
                className="p-1.5 rounded-lg bg-black/30 border border-[#D4AF37]/25 text-[#A89F91] hover:text-[#D4AF37] cursor-pointer"
                title="Bersihkan percakapan"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onOpenChange?.(false)}
                className="p-1.5 rounded-lg bg-black/30 border border-[#D4AF37]/25 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
                aria-label="Tutup The Astral Librarian"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Active E-Grimoire Companion Context Banner */}
          {readerContext?.book && (
            <div className="px-3.5 py-2 bg-purple-950/50 border-b border-purple-500/35 flex items-center justify-between gap-2 text-[11px] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <div className="min-w-0">
                  <p className="font-cinzel font-bold text-purple-200 truncate text-[11px]">
                    Konteks Buku: {readerContext.book.title}
                  </p>
                  <p className="text-[10px] text-purple-300/80 truncate">
                    {readerContext.currentChapter?.title || 'Bab I'}
                  </p>
                </div>
              </div>
              {onClearReaderContext && (
                <button
                  type="button"
                  onClick={onClearReaderContext}
                  className="px-2 py-0.5 rounded-md text-[10px] bg-black/40 border border-purple-400/35 text-purple-200 hover:bg-purple-500/20 shrink-0 cursor-pointer"
                  title="Kembali ke mode pencarian perpustakaan umum"
                >
                  Umum
                </button>
              )}
            </div>
          )}

          {/* Guest Mode Friendly Login Bar */}
          {effectiveRole === 'tamu' && !readerContext?.book && onPromptLogin && (
            <div className="px-3.5 py-1.5 bg-[#0E0C0A] border-b border-[#D4AF37]/20 flex items-center justify-between gap-2 text-[10px] text-[#A89F91] shrink-0">
              <span>Mode Tamu • Ingin meminjam buku fisik?</span>
              <button
                type="button"
                onClick={() => {
                  onOpenChange?.(false);
                  onPromptLogin();
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 font-semibold cursor-pointer shrink-0"
              >
                <LogIn className="w-3 h-3" />
                <span>Masuk Akun</span>
              </button>
            </div>
          )}

          {/* Messages Feed */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-[#12100E]"
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 border ${
                      isUser
                        ? 'bg-[#D4AF37]/20 border-[#D4AF37]/60 text-[#F4E8C1] rounded-tr-sm'
                        : 'bg-[#1A1512] border-[#D4AF37]/30 text-[#F4E8C1] rounded-tl-sm shadow'
                    }`}
                  >
                    <AIFormattedText text={msg.content} />
                  </div>

                  {/* Interactive Book Recommendation Cards */}
                  {!isUser &&
                    Array.isArray(msg.recommendedBooks) &&
                    msg.recommendedBooks.length > 0 && (
                      <div className="w-full max-w-[96%] space-y-2">
                        {msg.recommendedBooks.map((bookCard) => (
                          <AIBookCard
                            key={bookCard.id}
                            book={bookCard}
                            variant="visitor"
                            onInspectBook={(b) => {
                              onInspectBook?.(b.id);
                              onOpenChange?.(false);
                            }}
                            onReadDigital={handleReadFromCard}
                          />
                        ))}
                      </div>
                    )}
                </div>
              );
            })}

            {isBrewing && <BrewingIndicator label="Brewing response..." />}
          </div>

          {/* Dynamic Quick Prompt Chips */}
          <div className="px-3.5 py-2 bg-[#161210] border-t border-[#D4AF37]/20 space-y-1.5 shrink-0">
            <div className="flex flex-wrap gap-1.5">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isBrewing}
                  onClick={() => sendMessage(chip)}
                  className="px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] bg-[#1E1916] text-[#F4E8C1] border border-[#D4AF37]/30 hover:border-[#D4AF37] hover:bg-[#D4AF37]/15 transition-all text-left cursor-pointer disabled:opacity-50"
                >
                  ✦ {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Input Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 bg-[#0E0C0A] border-t border-[#D4AF37]/25 flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isBrewing}
              placeholder={
                readerContext?.book
                  ? 'Tanya ringkasan, istilah sulit, atau kuis bab ini...'
                  : effectiveRole === 'guru'
                    ? 'Cari buku stok >= 3 eks. untuk kelas...'
                    : 'Tanya stok buku, lokasi rak, atau rekomendasi...'
              }
              className="flex-1 px-3 py-2 rounded-xl text-xs bg-[#1E1916] border border-[#D4AF37]/35 text-[#F4E8C1] placeholder-[#A89F91]/70 focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={isBrewing || !input.trim()}
              className="px-3.5 py-2 rounded-xl font-cinzel font-bold text-xs bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-1 shadow disabled:opacity-50 cursor-pointer shrink-0"
              aria-label="Kirim pesan ke The Astral Librarian"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
