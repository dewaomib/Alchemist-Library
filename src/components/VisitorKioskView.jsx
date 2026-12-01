import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  FlaskConical,
  Keyboard,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import confetti from 'canvas-confetti';
import ThemeToggle from './ThemeToggle';
import { useTheme } from '../context/ThemeContext';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import { api } from '../lib/apiClient';
import { playArcaneSound } from '../utils/soundEffects';
import {
  formatVisitTimeID,
  getCategoryLabel,
  VISITOR_PURPOSES
} from '../utils/visitorUtils';
import { extractMemberCodeFromScan } from '../utils/ktaUtils';

const KIOSK_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13
];

export default function VisitorKioskView({ onExit }) {
  const { isModern } = useTheme();
  const { settings: schoolSettings } = useSchoolSettings();
  const scannerDomId = `kiosk-qr-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const scannerRef = useRef(null);
  const scanCooldownRef = useRef(0);
  const manualInputRef = useRef(null);

  // Mode check-in: 'qr' | 'manual' | 'guest'
  const [mode, setMode] = useState('qr');
  const [selectedPurpose, setSelectedPurpose] = useState(VISITOR_PURPOSES[0]);
  const [customNote, setCustomNote] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Live clock & today summary
  const [clockNow, setClockNow] = useState(() => new Date());
  const [todayCount, setTodayCount] = useState(0);
  const [recentVisitors, setRecentVisitors] = useState([]);

  // Camera scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState('idle'); // 'idle' | 'starting' | 'scanning' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');

  // Manual autocomplete state
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Guest form state
  const [guestForm, setGuestForm] = useState({
    nama_pengunjung: '',
    kategori_pengunjung: 'TAMU_UMUM',
    kelas_label: ''
  });

  // Check-in status & Welcome pop-up
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [welcomePopup, setWelcomePopup] = useState(null);

  // Live digital clock
  useEffect(() => {
    const timer = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const fetchTodaySummary = useCallback(async () => {
    try {
      const res = await api.getVisitorTodaySummary();
      setTodayCount(Number(res?.todayCount || 0));
      setRecentVisitors(res?.recentVisitors || []);
    } catch {
      // Abaikan jika gagal sementara
    }
  }, []);

  useEffect(() => {
    fetchTodaySummary();
  }, [fetchTodaySummary]);

  // Auto-close welcome popup after 3.8s so next visitor can immediately check in
  useEffect(() => {
    if (!welcomePopup) return undefined;
    const timer = setTimeout(() => setWelcomePopup(null), 3800);
    return () => clearTimeout(timer);
  }, [welcomePopup]);

  const stopCamera = useCallback(async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (!scanner) return;
    try {
      if (scanner.isScanning) {
        await scanner.stop();
      }
    } catch {
      // Abaikan
    }
    try {
      scanner.clear();
    } catch {
      // Abaikan
    }
  }, []);

  // Perform check-in API call
  const submitCheckIn = useCallback(
    async (payload) => {
      if (isSubmitting) return;
      setIsSubmitting(true);
      setErrorMsg('');

      try {
        const res = await api.checkInVisitor({
          ...payload,
          tujuan: selectedPurpose,
          catatan:
            selectedPurpose === 'Lainnya' && customNote.trim()
              ? customNote.trim()
              : payload.catatan || ''
        });

        setTodayCount(Number(res?.todayCount || 0));
        if (res?.visit) {
          setRecentVisitors((prev) => {
            const withoutDup = prev.filter((item) => item.id !== res.visit.id);
            return [res.visit, ...withoutDup].slice(0, 8);
          });
        }

        playArcaneSound('checkin', soundEnabled);
        try {
          confetti({
            particleCount: 45,
            spread: 65,
            origin: { y: 0.55 },
            colors: isModern
              ? ['#2563EB', '#10B981', '#38BDF8']
              : ['#D4AF37', '#10B981', '#F4E8C1']
          });
        } catch {
          // Abaikan
        }

        setWelcomePopup({
          visit: res.visit,
          duplicateRecent: Boolean(res.duplicateRecent),
          memberMonthlyVisits: Number(res.memberMonthlyVisits || 1)
        });
        setSearchText('');
        setSuggestions([]);
        setCustomNote('');
        if (payload.isGuest) {
          setGuestForm({
            nama_pengunjung: '',
            kategori_pengunjung: 'TAMU_UMUM',
            kelas_label: ''
          });
        }
      } catch (err) {
        playArcaneSound('error', soundEnabled);
        setErrorMsg(err?.message || 'Gagal mencatat presensi kunjungan.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, selectedPurpose, customNote, soundEnabled, isModern]
  );

  // Keep latest submitCheckIn ref for camera callback
  const submitCheckInRef = useRef(submitCheckIn);
  useEffect(() => {
    submitCheckInRef.current = submitCheckIn;
  }, [submitCheckIn]);

  // Camera lifecycle when mode === 'qr' and cameraActive
  useEffect(() => {
    if (mode !== 'qr' || !cameraActive) {
      stopCamera();
      setCameraStatus('idle');
      return undefined;
    }

    let cancelled = false;
    setCameraStatus('starting');
    setCameraError('');

    const start = async () => {
      try {
        const list = await Html5Qrcode.getCameras().catch(() => []);
        if (cancelled) return;
        setCameras(list || []);

        const chosen =
          selectedCameraId ||
          list?.find((c) => /front|user|integrated|webcam/i.test(c.label))?.id ||
          list?.[0]?.id ||
          '';

        const scanner = new Html5Qrcode(scannerDomId, {
          formatsToSupport: KIOSK_FORMATS,
          verbose: false
        });
        scannerRef.current = scanner;

        await scanner.start(
          chosen || { facingMode: 'user' },
          {
            fps: 10,
            qrbox: (vw, vh) => {
              const size = Math.max(170, Math.min(Math.floor(Math.min(vw, vh) * 0.7), 300));
              return { width: size, height: size };
            },
            aspectRatio: 1.33
          },
          (decodedText) => {
            const nowMs = Date.now();
            if (nowMs - scanCooldownRef.current < 3500) return;
            const code = extractMemberCodeFromScan(decodedText);
            if (!code) return;
            scanCooldownRef.current = nowMs;
            submitCheckInRef.current({
              memberCode: code,
              metode_checkin: 'QR_SCAN'
            });
          },
          () => {}
        );

        if (cancelled) {
          await stopCamera();
          return;
        }
        setCameraStatus('scanning');
      } catch (err) {
        if (cancelled) return;
        setCameraStatus('error');
        const msg = String(err?.message || err || '').toLowerCase();
        if (msg.includes('permission') || msg.includes('notallowed')) {
          setCameraError(
            'Izin kamera ditolak oleh browser. Aktifkan izin kamera atau gunakan tab Input Manual NISN / Nama.'
          );
        } else if (msg.includes('notfound') || msg.includes('device')) {
          setCameraError(
            'Webcam / kamera tidak terdeteksi pada perangkat ini. Gunakan tab Input Manual NISN / Nama.'
          );
        } else {
          setCameraError(
            'Kamera tidak dapat dimulai (pastikan diakses lewat HTTPS/localhost). Anda dapat langsung menggunakan Input Manual.'
          );
        }
      }
    };

    const timer = setTimeout(start, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stopCamera();
    };
  }, [mode, cameraActive, selectedCameraId, scannerDomId, stopCamera]);

  // Autocomplete lookup when typing in manual mode
  useEffect(() => {
    if (mode !== 'manual') return undefined;
    const q = searchText.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setIsSearching(false);
      return undefined;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.lookupVisitorMembers(q);
        if (!cancelled) {
          setSuggestions(res?.members || []);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mode, searchText]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Abaikan jika browser menolak fullscreen
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const raw = searchText.trim();
    if (!raw) return;
    // Jika hanya ada 1 saran autocomplete yang sangat cocok, langsung pakai memberId
    if (suggestions.length === 1) {
      submitCheckIn({
        memberId: suggestions[0].id,
        metode_checkin: 'MANUAL'
      });
      return;
    }
    submitCheckIn({
      memberCode: raw,
      metode_checkin: 'MANUAL'
    });
  };

  const handleGuestSubmit = (e) => {
    e.preventDefault();
    if (!guestForm.nama_pengunjung.trim()) {
      setErrorMsg('Nama lengkap tamu / guru wajib diisi.');
      return;
    }
    submitCheckIn({
      isGuest: true,
      nama_pengunjung: guestForm.nama_pengunjung.trim(),
      kategori_pengunjung: guestForm.kategori_pengunjung,
      kelas_label: guestForm.kelas_label.trim(),
      metode_checkin: 'GUEST_FORM'
    });
  };

  const dateDisplay = clockNow.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const timeDisplay = clockNow.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: 'var(--theme-bg)',
        color: 'var(--theme-text)'
      }}
    >
      <style>{`
        #${scannerDomId} video {
          width: 100% !important;
          height: 100% !important;
          object-fit: cover !important;
          border-radius: 0.9rem;
        }
        #${scannerDomId} {
          width: 100% !important;
          border: 0 !important;
        }
      `}</style>

      {/* TOP BAR KIOSK LAYAR PENUH */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md px-4 sm:px-6 lg:px-8 py-3"
        style={{
          backgroundColor: 'var(--theme-bg-header)',
          borderColor: 'var(--theme-border)'
        }}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {schoolSettings?.logo_sekolah ? (
              <div className="w-11 h-11 rounded-xl bg-white p-1 flex items-center justify-center border shadow-md shrink-0 overflow-hidden">
                <img
                  src={schoolSettings.logo_sekolah}
                  alt={schoolSettings.nama_sekolah}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center border shadow-md shrink-0"
                style={{
                  background: 'var(--theme-brand-icon-bg)',
                  borderColor: 'var(--theme-border-strong)'
                }}
              >
                <FlaskConical className="w-6 h-6 text-[#D4AF37]" />
              </div>
            )}
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-cinzel font-bold uppercase tracking-widest text-emerald-400">
                <Sparkles className="w-3 h-3" />
                <span>KIOSK BUKU TAMU &amp; PRESENSI PENGUNJUNG</span>
              </span>
              <h1 className="font-cinzel text-base sm:text-xl font-bold text-[#F4E8C1] leading-tight">
                {schoolSettings?.nama_sekolah || 'PERPUSTAKAAN SEKOLAH'} — {schoolSettings?.nama_perpustakaan || 'Perpustakaan'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Jam Digital */}
            <div className="px-3.5 py-1.5 rounded-xl bg-black/30 border border-[#D4AF37]/25 text-right">
              <p className="font-mono text-sm sm:text-base font-bold text-[#D4AF37] leading-none">
                {timeDisplay}
              </p>
              <p className="text-[10px] text-[#A89F91] mt-0.5">{dateDisplay}</p>
            </div>

            <ThemeToggle compact />

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="p-2.5 rounded-xl bg-black/30 border border-[#D4AF37]/25 text-[#F4E8C1] hover:border-[#D4AF37] cursor-pointer"
              title={soundEnabled ? 'Matikan suara sambutan' : 'Aktifkan suara sambutan'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#A89F91]" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-black/30 border border-[#D4AF37]/25 text-[#F4E8C1] hover:border-[#D4AF37] flex items-center gap-1.5 cursor-pointer"
              title="Mode Layar Penuh Kiosk"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4 text-[#D4AF37]" />
              ) : (
                <Maximize2 className="w-4 h-4 text-[#D4AF37]" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
              </span>
            </button>

            {onExit && (
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onExit();
                }}
                className="px-3 py-2 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37]/15 text-[#F4E8C1] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/25 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* MAIN KIOSK CONTENT */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* KOLOM KIRI (8 COL): PILIH TUJUAN + CHECK-IN */}
          <div className="lg:col-span-8 space-y-6">
            {/* LANGKAH 1: PILIH TUJUAN KUNJUNGAN */}
            <section className="parchment-card rounded-2xl p-5 sm:p-6 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-cinzel text-sm sm:text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#12100E] text-xs font-extrabold inline-flex items-center justify-center">
                    1
                  </span>
                  <span>Pilih Tujuan Kunjungan Anda</span>
                </h2>
                <span className="text-[11px] text-emerald-400 font-semibold">
                  Aktif: {selectedPurpose}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {VISITOR_PURPOSES.map((purpose) => {
                  const active = selectedPurpose === purpose;
                  return (
                    <button
                      key={purpose}
                      type="button"
                      onClick={() => setSelectedPurpose(purpose)}
                      className={`px-3.5 py-3 rounded-xl text-xs sm:text-sm font-semibold border text-left transition-all cursor-pointer flex items-center gap-2 ${
                        active
                          ? 'bg-[#D4AF37]/20 text-[#F4E8C1] border-[#D4AF37] shadow-md'
                          : 'bg-[#12100E]/60 text-[#A89F91] border-[#D4AF37]/20 hover:border-[#D4AF37]/50 hover:text-[#F4E8C1]'
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-emerald-400' : 'opacity-30'
                        }`}
                      />
                      <span className="leading-snug">{purpose}</span>
                    </button>
                  );
                })}
              </div>

              {selectedPurpose === 'Lainnya' && (
                <input
                  type="text"
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  placeholder="Tuliskan keperluan kunjungan lainnya (opsional)..."
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs sm:text-sm bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1] focus:outline-none focus:border-[#D4AF37]"
                />
              )}
            </section>

            {/* LANGKAH 2: METODE CHECK-IN (QR SCAN / MANUAL AUTOCOMPLETE / TAMU NON-ANGGOTA) */}
            <section className="parchment-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-cinzel text-sm sm:text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#12100E] text-xs font-extrabold inline-flex items-center justify-center">
                    2
                  </span>
                  <span>Lakukan Presensi Check-In</span>
                </h2>

                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/35 border border-[#D4AF37]/25">
                  {[
                    { id: 'qr', label: 'Scan QR KTA', icon: QrCode },
                    { id: 'manual', label: 'NISN / Nama', icon: Keyboard },
                    { id: 'guest', label: 'Tamu / Guru', icon: UserPlus }
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = mode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setMode(tab.id);
                          setErrorMsg('');
                          if (tab.id === 'manual') {
                            setTimeout(() => manualInputRef.current?.focus(), 80);
                          }
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          active
                            ? 'bg-[#D4AF37] text-[#12100E] shadow'
                            : 'text-[#A89F91] hover:text-[#F4E8C1]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* TAB A: SCAN QR CODE KTA (KAMERA WEBCAM / PERANGKAT) */}
              {mode === 'qr' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#A89F91]">
                      Arahkan QR Code pada KTA Digital (HP atau kartu cetak) ke depan kamera untuk presensi instan.
                    </p>
                    <div className="flex items-center gap-2">
                      {cameras.length > 1 && cameraActive && (
                        <select
                          value={selectedCameraId}
                          onChange={(e) => setSelectedCameraId(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                        >
                          {cameras.map((cam, idx) => (
                            <option key={cam.id} value={cam.id}>
                              {cam.label || `Kamera ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setCameraActive((prev) => !prev)}
                        className={`px-4 py-2 rounded-xl text-xs font-cinzel font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                          cameraActive
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow'
                        }`}
                      >
                        {cameraActive ? (
                          <>
                            <CameraOff className="w-4 h-4" />
                            <span>Hentikan Kamera</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-4 h-4" />
                            <span>Aktifkan Kamera QR</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-black/50 min-h-[290px] flex flex-col items-center justify-center p-4">
                    <div
                      id={scannerDomId}
                      className={`w-full max-w-md mx-auto ${cameraActive ? 'block' : 'hidden'}`}
                    />

                    {!cameraActive && (
                      <div className="text-center space-y-3 py-6">
                        <div className="w-16 h-16 rounded-2xl mx-auto bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center">
                          <QrCode className="w-8 h-8 text-[#D4AF37]" />
                        </div>
                        <div>
                          <p className="font-cinzel font-bold text-base text-[#F4E8C1]">
                            Kamera Pemindai KTA Siap Diaktifkan
                          </p>
                          <p className="text-xs text-[#A89F91] max-w-md mx-auto mt-1">
                            Klik tombol <strong>Aktifkan Kamera QR</strong> di atas untuk memindai QR Code KTA anggota secara otomatis, atau beralih ke tab <strong>NISN / Nama</strong>.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setCameraActive(true)}
                            className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 inline-flex items-center gap-2 shadow cursor-pointer"
                          >
                            <Camera className="w-4 h-4" />
                            <span>Mulai Scan QR KTA</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode('manual')}
                            className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/5 text-[#F4E8C1] border border-white/15 hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Keyboard className="w-4 h-4 text-[#D4AF37]" />
                            <span>Ketik NISN / Nama</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {cameraActive && cameraStatus === 'starting' && (
                      <p className="text-xs text-[#D4AF37] mt-2 animate-pulse">
                        Membuka kamera pemindai QR Code...
                      </p>
                    )}

                    {cameraActive && cameraStatus === 'scanning' && (
                      <p className="text-xs text-emerald-400 font-semibold mt-3 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        <span>Siap Memindai — Dekatkan QR Code KTA ke kotak kamera</span>
                      </p>
                    )}

                    {cameraError && (
                      <div className="mt-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 max-w-md text-center">
                        {cameraError}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB B: INPUT MANUAL NISN / NAMA ANGGOTA DENGAN AUTOCOMPLETE */}
              {mode === 'manual' && (
                <form onSubmit={handleManualSubmit} className="space-y-4">
                  <p className="text-xs text-[#A89F91]">
                    Ketik <strong>NISN</strong>, <strong>ID Anggota</strong>, atau <strong>Nama Lengkap</strong> (atau arahkan USB Barcode/QR Scanner lalu tekan Enter).
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#D4AF37] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={manualInputRef}
                        type="text"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Contoh: 0061234501 atau ketik nama siswa/guru..."
                        autoComplete="off"
                        className="w-full pl-10 pr-4 py-3.5 rounded-xl text-sm bg-[#12100E] border border-[#D4AF37]/40 text-[#F4E8C1] placeholder-[#A89F91]/60 focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSubmitting || !searchText.trim()}
                      className="px-6 py-3.5 rounded-xl text-xs sm:text-sm font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center justify-center gap-2 shadow disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>{isSubmitting ? 'Mencatat...' : 'Check-In Sekarang'}</span>
                    </button>
                  </div>

                  {/* Hasil Autocomplete */}
                  {searchText.trim().length >= 2 && (
                    <div className="rounded-xl border border-[#D4AF37]/25 bg-[#12100E]/80 overflow-hidden">
                      <div className="px-3.5 py-2 border-b border-[#D4AF37]/15 flex items-center justify-between text-[11px] text-[#A89F91]">
                        <span>Hasil Pencarian Anggota (Klik nama untuk langsung check-in)</span>
                        {isSearching && (
                          <span className="text-[#D4AF37] animate-pulse">Mencari...</span>
                        )}
                      </div>
                      {suggestions.length === 0 && !isSearching ? (
                        <div className="p-4 text-xs text-[#A89F91] text-center">
                          Tidak ada anggota yang cocok dengan &ldquo;{searchText}&rdquo;. Jika Anda tamu non-anggota, gunakan tab{' '}
                          <button
                            type="button"
                            onClick={() => setMode('guest')}
                            className="text-[#D4AF37] underline font-semibold cursor-pointer"
                          >
                            Tamu / Guru
                          </button>
                          .
                        </div>
                      ) : (
                        <div className="divide-y divide-[#D4AF37]/10 max-h-64 overflow-y-auto">
                          {suggestions.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              disabled={isSubmitting}
                              onClick={() =>
                                submitCheckIn({
                                  memberId: m.id,
                                  metode_checkin: 'MANUAL'
                                })
                              }
                              className="w-full px-4 py-3 text-left hover:bg-[#D4AF37]/15 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-[#F4E8C1] truncate">
                                  {m.name}
                                </p>
                                <p className="text-xs text-[#A89F91] truncate">
                                  {m.className} •{' '}
                                  <span className="font-mono text-emerald-400">
                                    {m.nisn || m.cardCode}
                                  </span>
                                </p>
                              </div>
                              <span className="px-3 py-1 rounded-lg text-[11px] font-cinzel font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                                Check-In
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </form>
              )}

              {/* TAB C: TAMU NON-ANGGOTA (GURU / TAMU UMUM) */}
              {mode === 'guest' && (
                <form onSubmit={handleGuestSubmit} className="space-y-4">
                  <p className="text-xs text-[#A89F91]">
                    Untuk Guru tamu, orang tua/wali, pengawas, atau pengunjung umum yang belum memiliki kartu anggota perpustakaan.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-cinzel text-[#D4AF37] mb-1">
                        KATEGORI PENGUNJUNG:
                      </label>
                      <select
                        value={guestForm.kategori_pengunjung}
                        onChange={(e) =>
                          setGuestForm({ ...guestForm, kategori_pengunjung: e.target.value })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1]"
                      >
                        <option value="GURU">Guru / Pendidik (Non-Akun)</option>
                        <option value="TAMU_UMUM">Tamu Umum / Orang Tua / Instansi</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-cinzel text-[#D4AF37] mb-1">
                        NAMA LENGKAP:
                      </label>
                      <input
                        type="text"
                        required
                        value={guestForm.nama_pengunjung}
                        onChange={(e) =>
                          setGuestForm({ ...guestForm, nama_pengunjung: e.target.value })
                        }
                        placeholder="Masukkan nama lengkap..."
                        className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-cinzel text-[#D4AF37] mb-1">
                      ASAL INSTANSI / MATA PELAJARAN / KETERANGAN (OPSIONAL):
                    </label>
                    <input
                      type="text"
                      value={guestForm.kelas_label}
                      onChange={(e) =>
                        setGuestForm({ ...guestForm, kelas_label: e.target.value })
                      }
                      placeholder="Contoh: Dinas Pendidikan / Wali Murid Kelas 11 / Guru Bahasa Inggris"
                      className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#12100E] border border-[#D4AF37]/35 text-[#F4E8C1]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="px-6 py-3 rounded-xl text-xs sm:text-sm font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center gap-2 shadow cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>{isSubmitting ? 'Menyimpan...' : 'Catat Kunjungan Tamu'}</span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>

          {/* KOLOM KANAN (4 COL): RINGKASAN HARI INI & PENGUNJUNG TERBARU */}
          <aside className="lg:col-span-4 space-y-5">
            <div
              className="rounded-2xl p-6 border text-center space-y-2"
              style={{
                background: 'var(--theme-banner-bg)',
                borderColor: 'var(--theme-banner-border)'
              }}
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-cinzel font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                <Users className="w-3.5 h-3.5" />
                <span>PENGUNJUNG HARI INI</span>
              </div>
              <p className="font-cinzel text-5xl font-extrabold text-[#D4AF37] py-1">
                {todayCount}
              </p>
              <p className="text-xs text-[#A89F91]">
                Orang telah tercatat di Buku Tamu Digital hari ini
              </p>
            </div>

            <section className="parchment-card rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
                <h3 className="font-cinzel text-sm font-bold text-[#F4E8C1] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#D4AF37]" />
                  <span>Check-In Terbaru Hari Ini</span>
                </h3>
                <button
                  type="button"
                  onClick={fetchTodaySummary}
                  className="p-1.5 rounded-lg bg-white/5 text-[#A89F91] hover:text-[#D4AF37] cursor-pointer"
                  title="Muat ulang daftar terbaru"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {recentVisitors.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#A89F91] space-y-1.5">
                  <BookOpen className="w-7 h-7 mx-auto opacity-40" />
                  <p>Belum ada kunjungan tercatat hari ini.</p>
                  <p className="text-[11px]">Jadilah pengunjung pertama hari ini!</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {recentVisitors.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl bg-black/25 border border-[#D4AF37]/15 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-xs text-[#F4E8C1] leading-snug">
                          {v.nama_pengunjung}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                          {getCategoryLabel(v.kategori_pengunjung)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#A89F91] truncate">
                        {v.kelas_label || '-'} • <span className="text-[#D4AF37]">{v.tujuan}</span>
                      </p>
                      <p className="text-[10px] text-[#A89F91]/80 font-mono">
                        {formatVisitTimeID(v.waktu_kunjungan)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      </main>

      {/* POP-UP SAMBUTAN SINGKAT & ANIMASI SUKSES */}
      {welcomePopup && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setWelcomePopup(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md w-full rounded-3xl border-2 p-7 text-center space-y-4 shadow-2xl"
            style={{
              backgroundColor: 'var(--theme-surface)',
              borderColor: '#10B981',
              boxShadow: '0 25px 60px rgba(16, 185, 129, 0.28)'
            }}
          >
            <div className="w-16 h-16 rounded-full mx-auto bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center animate-bounce">
              <CheckCircle2 className="w-9 h-9 text-emerald-400" />
            </div>

            <div className="space-y-1">
              <p className="text-xs font-cinzel font-bold uppercase tracking-widest text-emerald-400">
                {welcomePopup.duplicateRecent
                  ? 'Presensi Sudah Tercatat'
                  : 'Check-In Berhasil!'}
              </p>
              <h2 className="font-cinzel text-2xl font-extrabold text-[#F4E8C1]">
                Selamat Datang, {welcomePopup.visit?.nama_pengunjung}!
              </h2>
              <p className="text-xs text-[#A89F91]">
                {welcomePopup.visit?.kelas_label || getCategoryLabel(welcomePopup.visit?.kategori_pengunjung)}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/30 border border-[#D4AF37]/25 space-y-1 text-xs">
              <p className="text-[#A89F91]">
                Tujuan:{' '}
                <strong className="text-[#D4AF37]">{welcomePopup.visit?.tujuan}</strong>
              </p>
              <p className="text-[#A89F91]">
                Waktu:{' '}
                <strong className="text-[#F4E8C1]">
                  {formatVisitTimeID(welcomePopup.visit?.waktu_kunjungan)}
                </strong>
              </p>
              {welcomePopup.visit?.userId && (
                <p className="text-emerald-400 font-semibold pt-1">
                  ✨ Kunjungan ke-{welcomePopup.memberMonthlyVisits} bulan ini. Selamat belajar!
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setWelcomePopup(null)}
              className="w-full py-2.5 rounded-xl text-xs font-cinzel font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-all cursor-pointer"
            >
              Selesai / Pengunjung Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
