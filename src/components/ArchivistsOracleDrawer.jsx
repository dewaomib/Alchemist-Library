import React, { useEffect, useRef, useState } from 'react';
import {
  Crown,
  RotateCcw,
  Send,
  Sparkles,
  X,
  Database,
  AlertTriangle,
  Clock
} from 'lucide-react';
import { askArchivistOracle, fetchAIStatus, getAIStatus } from '../lib/libraryAI';
import {
  AIBookCard,
  AIFormattedText,
  AIStatusBadge,
  BrewingIndicator
} from './AIChatParts';

const ADMIN_QUICK_PROMPTS = [
  'Cek buku yang stok fisiknya habis atau menipis',
  'Rangkum antrean peminjaman yang butuh persetujuan',
  'Buatkan rekomendasi pengadaan buku baru bulan ini'
];

export default function ArchivistsOracleDrawer({
  isOpen,
  onClose,
  books = [],
  loans = [],
  members = [],
  quests = [],
  schoolSettings = null,
  onInspectBook,
  onOpenReader,
  onOpenPdfViewer,
  onJumpToInventory,
  onJumpToQueue
}) {
  const initialStatus = getAIStatus();
  const [activeMode, setActiveMode] = useState(initialStatus.mode);
  const [fallbackReason, setFallbackReason] = useState('');
  const [input, setInput] = useState('');
  const [isBrewing, setIsBrewing] = useState(false);
  const [messages, setMessages] = useState(() => [
    {
      id: 'oracle-welcome',
      role: 'assistant',
      content:
        `Selamat datang di **The Archivist's Oracle**, Grand Archivist! 👑\n\n` +
        `Saya terhubung langsung ke data inventaris (**${books.length} judul koleksi**) dan sirkulasi perpustakaan.\n` +
        `Pilih salah satu tombol cepat di bawah atau tanyakan audit stok, prioritas antrean persetujuan pinjaman, maupun strategi pengadaan buku baru.`,
      recommendedBooks: [],
      mode: initialStatus.mode
    }
  ]);

  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isBrewing, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => inputRef.current?.focus(), 180);
    let cancelled = false;
    fetchAIStatus().then((status) => {
      if (!cancelled && status?.mode) {
        setActiveMode(status.mode);
        setMessages((prev) =>
          prev.map((m, idx) => (idx === 0 && m.id === 'oracle-welcome' ? { ...m, mode: status.mode } : m))
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const pendingCount = loans.filter((l) => l.status === 'pending').length;
  const lowOrZeroCount = books.filter((b) => {
    const total = Number(b.totalStock ?? b.total_stok ?? 0);
    const avail = Number(b.availableStock ?? b.stok_fisik ?? 0);
    return total > 0 && avail <= 2;
  }).length;

  const sendMessage = async (promptText) => {
    const clean = String(promptText ?? input).trim();
    if (!clean || isBrewing) return;

    const userMsg = {
      id: `admin-u-${Date.now()}`,
      role: 'user',
      content: clean
    };

    const priorHistory = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsBrewing(true);

    try {
      const response = await askArchivistOracle({
        message: clean,
        history: priorHistory,
        context: {
          books,
          loans,
          members,
          quests,
          schoolSettings
        }
      });

      setActiveMode(response.mode || initialStatus.mode);
      setFallbackReason(response.mode === 'gemini' ? '' : response.fallbackReason || '');
      setMessages((prev) => [
        ...prev,
        {
          id: `admin-a-${Date.now()}`,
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
          id: `admin-err-${Date.now()}`,
          role: 'assistant',
          content:
            'Maaf, terjadi gangguan singkat saat memproses analisis. Silakan coba kirim ulang pertanyaan Anda.',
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
        id: `oracle-reset-${Date.now()}`,
        role: 'assistant',
        content:
          `Sesi **The Archivist's Oracle** telah disegarkan. Saat ini terdapat **${books.length} judul koleksi**, **${lowOrZeroCount} buku stok habis/menipis**, dan **${pendingCount} antrean pending**. Apa yang ingin Anda audit terlebih dahulu?`,
        recommendedBooks: [],
        mode: status.mode
      }
    ]);
  };

  const handleReadBookFromCard = (cardBook) => {
    const fullBook = books.find((b) => b.id === cardBook.id) || cardBook;
    if (fullBook.pdfUrl && onOpenPdfViewer) {
      onOpenPdfViewer(fullBook);
    } else if (onOpenReader) {
      onOpenReader(fullBook);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="The Archivist's Oracle — AI Manajemen Admin"
      className="fixed inset-0 z-[75] flex justify-end"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over Obsidian & Gold Drawer */}
      <aside className="relative z-10 w-full max-w-lg h-full bg-[#12100E] border-l-2 border-[#D4AF37]/60 shadow-[0_0_50px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        {/* Top Ornamental Accent */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#D4AF37] via-amber-400 to-emerald-500 shrink-0" />

        {/* Drawer Header */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#161210] border-b border-[#D4AF37]/30 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D4AF37]/25 to-emerald-500/15 border border-[#D4AF37]/70 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(212,175,55,0.28)]">
              <Crown className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-cinzel font-bold text-sm sm:text-base text-[#F4E8C1] truncate">
                  The Archivist&apos;s Oracle
                </h2>
                <AIStatusBadge mode={activeMode} fallbackReason={fallbackReason} compact />
              </div>
              <p className="text-[11px] text-[#A89F91] truncate">
                AI Spesialis Manajemen Stok, Antrean &amp; Pengadaan Admin
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              className="p-2 rounded-lg bg-black/30 border border-[#D4AF37]/25 text-[#A89F91] hover:text-[#D4AF37] hover:border-[#D4AF37]/60 transition-all cursor-pointer"
              title="Mulai ulang percakapan Oracle"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-black/30 border border-[#D4AF37]/25 text-[#A89F91] hover:text-[#F4E8C1] hover:border-rose-500/50 transition-all cursor-pointer"
              aria-label="Tutup panel Oracle"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="px-4 sm:px-5 py-2 bg-[#0E0C0A] border-b border-[#D4AF37]/20 flex flex-wrap items-center justify-between gap-2 text-[10px] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[#A89F91]">
              <Database className="w-3 h-3 text-[#D4AF37]" />
              <strong className="text-[#F4E8C1]">{books.length}</strong> Koleksi
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <AlertTriangle className="w-3 h-3" />
              <strong>{lowOrZeroCount}</strong> Stok ≤ 2
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <Clock className="w-3 h-3" />
              <strong>{pendingCount}</strong> Pending
            </span>
          </div>

          {pendingCount > 0 && onJumpToQueue && (
            <button
              type="button"
              onClick={() => {
                onJumpToQueue();
                onClose();
              }}
              className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 font-semibold cursor-pointer"
            >
              Buka Antrean →
            </button>
          )}
        </div>

        {/* Chat Messages Feed */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 bg-[#12100E]"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-3 border ${
                    isUser
                      ? 'bg-[#D4AF37]/20 border-[#D4AF37]/60 text-[#F4E8C1] rounded-tr-sm'
                      : 'bg-[#1A1512] border-[#D4AF37]/30 text-[#F4E8C1] rounded-tl-sm shadow-md'
                  }`}
                >
                  {!isUser && (
                    <div className="flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-[#D4AF37]/15">
                      <span className="inline-flex items-center gap-1 text-[10px] font-cinzel font-bold text-[#D4AF37]">
                        <Sparkles className="w-3 h-3" />
                        <span>The Archivist&apos;s Oracle</span>
                      </span>
                      {msg.mode && <AIStatusBadge mode={msg.mode} compact />}
                    </div>
                  )}
                  <AIFormattedText text={msg.content} />
                </div>

                {/* Interactive Book Cards */}
                {!isUser && Array.isArray(msg.recommendedBooks) && msg.recommendedBooks.length > 0 && (
                  <div className="w-full max-w-[95%] space-y-2 pl-1">
                    {msg.recommendedBooks.map((bookCard) => (
                      <AIBookCard
                        key={bookCard.id}
                        book={bookCard}
                        variant="admin"
                        onInspectBook={(b) => {
                          onInspectBook?.(b.id);
                          onClose();
                        }}
                        onReadDigital={handleReadBookFromCard}
                        onManageInventory={() => {
                          onJumpToInventory?.();
                          onClose();
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {isBrewing && <BrewingIndicator label="Oracle sedang mengaudit pustaka..." />}
        </div>

        {/* Admin Quick Prompt Chips */}
        <div className="px-4 sm:px-5 py-2.5 bg-[#161210] border-t border-[#D4AF37]/20 space-y-2 shrink-0">
          <p className="text-[10px] font-cinzel uppercase tracking-wider text-[#D4AF37]/80">
            Perintah Audit Cepat Admin:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ADMIN_QUICK_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={isBrewing}
                onClick={() => sendMessage(chip)}
                className="px-2.5 py-1.5 rounded-xl text-[11px] bg-[#1E1916] text-[#F4E8C1] border border-[#D4AF37]/30 hover:border-[#D4AF37] hover:bg-[#D4AF37]/15 transition-all text-left cursor-pointer disabled:opacity-50"
              >
                ✦ {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3.5 sm:px-5 bg-[#0E0C0A] border-t border-[#D4AF37]/25 flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isBrewing}
            placeholder="Tanyakan audit stok, pinjaman pending, atau pengadaan..."
            className="flex-1 px-3.5 py-2.5 rounded-xl text-xs bg-[#1E1916] border border-[#D4AF37]/35 text-[#F4E8C1] placeholder-[#A89F91]/70 focus:outline-none focus:border-[#D4AF37]"
          />
          <button
            type="submit"
            disabled={isBrewing || !input.trim()}
            className="px-4 py-2.5 rounded-xl font-cinzel font-bold text-xs bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all inline-flex items-center gap-1.5 shadow-lg disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Tanya</span>
          </button>
        </form>
      </aside>
    </div>
  );
}
