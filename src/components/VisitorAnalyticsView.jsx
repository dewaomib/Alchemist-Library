import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Download,
  FileSpreadsheet,
  FileText,
  MonitorPlay,
  QrCode,
  RefreshCw,
  Search,
  TrendingUp,
  UserCheck,
  Users
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../lib/apiClient';
import { useTheme } from '../context/ThemeContext';
import { useSchoolSettings } from '../context/SchoolSettingsContext';
import {
  buildVisitorAnalytics,
  formatVisitTimeID,
  getCategoryLabel,
  VISITOR_CATEGORIES,
  VISITOR_PURPOSES
} from '../utils/visitorUtils';

function toInputDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function VisitorAnalyticsView({ onOpenKiosk }) {
  const { isModern } = useTheme();
  const { settings: schoolSettings } = useSchoolSettings();
  const todayStr = useMemo(() => toInputDate(new Date()), []);
  const thirtyDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toInputDate(d);
  }, []);

  const [fromDate, setFromDate] = useState(thirtyDaysAgoStr);
  const [toDate, setToDate] = useState(todayStr);
  const [kategoriFilter, setKategoriFilter] = useState('ALL');
  const [tujuanFilter, setTujuanFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [logs, setLogs] = useState([]);
  const [analytics, setAnalytics] = useState(() => buildVisitorAnalytics([]));
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [exportFeedback, setExportFeedback] = useState('');

  const loadVisitors = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getVisitors({
        from: fromDate,
        to: toDate,
        kategori: kategoriFilter,
        tujuan: tujuanFilter,
        search: searchQuery.trim()
      });
      const fetchedLogs = res?.logs || [];
      setLogs(fetchedLogs);
      setAnalytics(
        res?.analytics ||
          buildVisitorAnalytics(fetchedLogs, { fromDate, toDate })
      );
    } catch (err) {
      setErrorMsg(err?.message || 'Gagal memuat data buku tamu pengunjung.');
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, toDate, kategoriFilter, tujuanFilter, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(loadVisitors, 180);
    return () => clearTimeout(timer);
  }, [loadVisitors]);

  const applyPresetRange = (preset) => {
    const now = new Date();
    if (preset === 'today') {
      const t = toInputDate(now);
      setFromDate(t);
      setToDate(t);
    } else if (preset === '7d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      setFromDate(toInputDate(start));
      setToDate(toInputDate(now));
    } else if (preset === '30d') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      setFromDate(toInputDate(start));
      setToDate(toInputDate(now));
    } else if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(toInputDate(start));
      setToDate(toInputDate(now));
    } else {
      setFromDate('');
      setToDate('');
    }
  };

  const periodLabel =
    fromDate && toDate
      ? `${fromDate} s.d. ${toDate}`
      : fromDate
        ? `Sejak ${fromDate}`
        : toDate
          ? `Hingga ${toDate}`
          : 'Seluruh Periode';

  // EXPORT EXCEL (.xlsx)
  const handleExportExcel = () => {
    try {
      const summaryRows = [
        {
          Indikator: 'Sekolah / Perpustakaan',
          Nilai: `${schoolSettings?.nama_sekolah || 'Perpustakaan Sekolah'} — ${
            schoolSettings?.nama_perpustakaan || 'Perpustakaan'
          }`
        },
        { Indikator: 'Rentang Tanggal', Nilai: periodLabel },
        { Indikator: 'Total Kunjungan', Nilai: analytics.totalVisits },
        { Indikator: 'Pengunjung Unik', Nilai: analytics.uniqueVisitors },
        { Indikator: 'Kunjungan Hari Ini', Nilai: analytics.todayVisits },
        { Indikator: 'Check-in via QR KTA', Nilai: analytics.qrVisits }
      ];

      const dailyRows = (analytics.dailySeries || []).map((d) => ({
        Tanggal: d.key,
        Label: d.label,
        Jumlah_Kunjungan: d.count
      }));

      const classRows = (analytics.classBreakdown || []).map((c) => ({
        Kelas_atau_Unit: c.label,
        Jumlah_Kunjungan: c.count,
        Persentase: `${c.percent}%`
      }));

      const logRows = logs.map((l, idx) => ({
        No: idx + 1,
        Waktu_Kunjungan: formatVisitTimeID(l.waktu_kunjungan),
        Nama_Pengunjung: l.nama_pengunjung,
        NISN_atau_ID: l.nisn_atau_id || '-',
        Kategori: getCategoryLabel(l.kategori_pengunjung),
        Kelas_atau_Instansi: l.kelas_label || '-',
        Tujuan_Kunjungan: l.tujuan,
        Metode_CheckIn: l.metode_checkin,
        Catatan: l.catatan || ''
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailyRows), 'Statistik_Harian');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(classRows), 'Per_Kelas');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(logRows), 'Log_Kunjungan');
      XLSX.writeFile(wb, `Laporan_Pengunjung_Perpustakaan_${fromDate || 'all'}_${toDate || 'all'}.xlsx`);
      setExportFeedback('Laporan Excel (.xlsx) berhasil diunduh.');
    } catch (err) {
      setExportFeedback(err?.message || 'Gagal mengekspor Excel.');
    }
  };

  // EXPORT CSV (.csv UTF-8 BOM)
  const handleExportCsv = () => {
    try {
      const headers = [
        'No',
        'Waktu Kunjungan',
        'Nama Pengunjung',
        'NISN / ID',
        'Kategori',
        'Kelas / Instansi',
        'Tujuan Kunjungan',
        'Metode Check-In',
        'Catatan'
      ];
      const escapeCsv = (val) => {
        const s = String(val ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [
        headers.join(','),
        ...logs.map((l, idx) =>
          [
            idx + 1,
            formatVisitTimeID(l.waktu_kunjungan),
            l.nama_pengunjung,
            l.nisn_atau_id || '-',
            getCategoryLabel(l.kategori_pengunjung),
            l.kelas_label || '-',
            l.tujuan,
            l.metode_checkin,
            l.catatan || ''
          ]
            .map(escapeCsv)
            .join(',')
        )
      ];
      const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
        type: 'text/csv;charset=utf-8;'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Laporan_Pengunjung_${fromDate || 'all'}_${toDate || 'all'}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportFeedback('Laporan CSV (.csv) berhasil diunduh.');
    } catch (err) {
      setExportFeedback(err?.message || 'Gagal mengekspor CSV.');
    }
  };

  // EXPORT PDF (.pdf)
  const handleExportPdf = () => {
    try {
      const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text('LAPORAN BUKU TAMU & STATISTIK PENGUNJUNG PERPUSTAKAAN', 105, 16, {
        align: 'center'
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${schoolSettings?.nama_sekolah || 'Perpustakaan Sekolah'} • ${
          schoolSettings?.nama_perpustakaan || "The Grand Alchemist's Archive"
        }`,
        105,
        22,
        {
          align: 'center'
        }
      );
      doc.text(`Periode Laporan: ${periodLabel}`, 105, 27, { align: 'center' });

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.5);
      doc.line(14, 30, 196, 30);

      // Ringkasan KPI
      autoTable(doc, {
        startY: 34,
        head: [['Total Kunjungan', 'Pengunjung Unik', 'Kunjungan Hari Ini', 'Check-in QR KTA']],
        body: [
          [
            String(analytics.totalVisits),
            String(analytics.uniqueVisitors),
            String(analytics.todayVisits),
            String(analytics.qrVisits)
          ]
        ],
        theme: 'grid',
        headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 8.5 },
        styles: { halign: 'center', fontSize: 9.5, fontStyle: 'bold' }
      });

      // Rekap per Kelas / Tingkatan
      const classStartY = (doc.lastAutoTable?.finalY || 52) + 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text('Rekap Kunjungan per Kelas / Tingkatan', 14, classStartY);

      autoTable(doc, {
        startY: classStartY + 2,
        head: [['Kelas / Tingkatan', 'Jumlah Kunjungan', 'Porsi (%)']],
        body:
          analytics.classBreakdown.length > 0
            ? analytics.classBreakdown
                .slice(0, 12)
                .map((c) => [c.label, String(c.count), `${c.percent}%`])
            : [['Belum ada data kunjungan', '0', '0%']],
        theme: 'striped',
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontSize: 8.5 },
        styles: { fontSize: 8.5 }
      });

      // Detail Log Kunjungan
      const logStartY = (doc.lastAutoTable?.finalY || 110) + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`Log Kunjungan Detail (${logs.length} Catatan)`, 14, logStartY);

      autoTable(doc, {
        startY: logStartY + 2,
        head: [['No', 'Waktu', 'Nama Pengunjung', 'NISN / ID', 'Kategori', 'Kelas / Unit', 'Tujuan']],
        body:
          logs.length > 0
            ? logs.slice(0, 250).map((l, i) => [
                String(i + 1),
                formatVisitTimeID(l.waktu_kunjungan),
                l.nama_pengunjung,
                l.nisn_atau_id || '-',
                getCategoryLabel(l.kategori_pengunjung),
                l.kelas_label || '-',
                l.tujuan
              ])
            : [['-', '-', 'Tidak ada log kunjungan pada periode ini', '-', '-', '-', '-']],
        theme: 'grid',
        headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 7.5 },
        styles: { fontSize: 7.3, cellPadding: 1.8 }
      });

      doc.save(`Laporan_Pengunjung_Perpustakaan_${fromDate || 'all'}_${toDate || 'all'}.pdf`);
      setExportFeedback('Laporan PDF (.pdf) berhasil diunduh.');
    } catch (err) {
      setExportFeedback(err?.message || 'Gagal mengekspor PDF.');
    }
  };

  const maxDaily = Math.max(1, ...(analytics.dailySeries || []).map((d) => d.count));
  const maxMonthly = Math.max(1, ...(analytics.monthlySeries || []).map((m) => m.count));
  const qrShare =
    analytics.totalVisits > 0
      ? Math.round((analytics.qrVisits / analytics.totalVisits) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* HEADER & EXPORT CONTROLS */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
          <div>
            <h2 className="font-cinzel text-xl font-bold text-[#F4E8C1] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#D4AF37]" />
              <span>Buku Tamu &amp; Statistik Pengunjung Perpustakaan</span>
            </h2>
            <p className="text-xs text-[#A89F91] mt-1">
              Pantau trafik harian, tren bulanan, distribusi kelas, dan ekspor laporan akreditasi perpustakaan (Excel, CSV, PDF).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenKiosk && (
              <button
                type="button"
                onClick={onOpenKiosk}
                className="px-4 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 transition-all flex items-center gap-1.5 shadow cursor-pointer"
              >
                <MonitorPlay className="w-4 h-4" />
                <span>Buka Layar Kiosk Presensi</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25 flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-rose-500/15 text-rose-300 border border-rose-500/40 hover:bg-rose-500/25 flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* FILTER RENTANG TANGGAL & KATEGORI */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'today', label: 'Hari Ini' },
              { id: '7d', label: '7 Hari Terakhir' },
              { id: '30d', label: '30 Hari Terakhir' },
              { id: 'month', label: 'Bulan Ini' },
              { id: 'all', label: 'Semua Waktu' }
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPresetRange(p.id)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#12100E] text-[#A89F91] border border-[#D4AF37]/25 hover:border-[#D4AF37] hover:text-[#F4E8C1] transition-all cursor-pointer"
              >
                {p.label}
              </button>
            ))}

            <button
              type="button"
              onClick={loadVisitors}
              className="ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-[#F4E8C1] border border-white/10 hover:border-[#D4AF37]/50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                DARI TANGGAL:
              </label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                SAMPAI TANGGAL:
              </label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                KATEGORI:
              </label>
              <select
                value={kategoriFilter}
                onChange={(e) => setKategoriFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              >
                <option value="ALL">Semua Kategori</option>
                {VISITOR_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                TUJUAN KUNJUNGAN:
              </label>
              <select
                value={tujuanFilter}
                onChange={(e) => setTujuanFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
              >
                <option value="ALL">Semua Tujuan</option>
                {VISITOR_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-cinzel text-[#D4AF37] mb-1">
                CARI PENGUNJUNG:
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Nama, NISN, kelas..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-[#12100E] border border-[#D4AF37]/30 text-[#F4E8C1]"
                />
              </div>
            </div>
          </div>

          {exportFeedback && (
            <p className="text-xs text-emerald-400 font-medium">{exportFeedback}</p>
          )}
          {errorMsg && <p className="text-xs text-rose-400 font-medium">{errorMsg}</p>}
        </div>
      </section>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="parchment-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#A89F91]">
            <span>Total Kunjungan</span>
            <Users className="w-4 h-4 text-[#D4AF37]" />
          </div>
          <p className="font-cinzel text-2xl font-bold text-[#F4E8C1] mt-1">
            {analytics.totalVisits}
          </p>
          <p className="text-[10px] text-[#A89F91] mt-0.5">{periodLabel}</p>
        </div>

        <div className="parchment-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#A89F91]">
            <span>Pengunjung Unik</span>
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="font-cinzel text-2xl font-bold text-emerald-400 mt-1">
            {analytics.uniqueVisitors}
          </p>
          <p className="text-[10px] text-[#A89F91] mt-0.5">
            Anggota: {analytics.memberVisits} • Tamu: {analytics.guestVisits}
          </p>
        </div>

        <div className="parchment-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#A89F91]">
            <span>Kunjungan Hari Ini</span>
            <CalendarDays className="w-4 h-4 text-sky-400" />
          </div>
          <p className="font-cinzel text-2xl font-bold text-sky-400 mt-1">
            {analytics.todayVisits}
          </p>
          <p className="text-[10px] text-[#A89F91] mt-0.5">
            Bulan ini: {analytics.thisMonthVisits} kunjungan
          </p>
        </div>

        <div className="parchment-card rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#A89F91]">
            <span>Check-in QR KTA</span>
            <QrCode className="w-4 h-4 text-purple-400" />
          </div>
          <p className="font-cinzel text-2xl font-bold text-[#D4AF37] mt-1">
            {analytics.qrVisits}{' '}
            <span className="text-xs font-sans text-emerald-400">({qrShare}%)</span>
          </p>
          <p className="text-[10px] text-[#A89F91] mt-0.5">Integrasi KTA Digital</p>
        </div>
      </div>

      {/* GRAFIK HARIAN & BULANAN */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Grafik Harian */}
        <section className="xl:col-span-7 parchment-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <span>Grafik Kunjungan Harian</span>
              </h3>
              <p className="text-[11px] text-[#A89F91]">
                Jumlah check-in pengunjung per hari ({analytics.dailySeries.length} hari)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="flex items-end gap-2 h-48 min-w-[420px] pt-6 px-1">
              {(analytics.dailySeries || []).slice(-18).map((item) => {
                const heightPct = Math.max(4, Math.round((item.count / maxDaily) * 100));
                return (
                  <div
                    key={item.key}
                    className="flex-1 flex flex-col items-center justify-end h-full group min-w-[26px]"
                    title={`${item.label}: ${item.count} kunjungan`}
                  >
                    <span className="text-[10px] font-bold text-[#D4AF37] mb-1">
                      {item.count > 0 ? item.count : ''}
                    </span>
                    <div
                      className="w-full max-w-[28px] rounded-t-lg transition-all duration-300 group-hover:brightness-115"
                      style={{
                        height: `${item.count === 0 ? 4 : heightPct}%`,
                        background:
                          item.count === 0
                            ? 'rgba(148, 163, 184, 0.2)'
                            : isModern
                              ? 'linear-gradient(180deg, #2563EB 0%, #059669 100%)'
                              : 'linear-gradient(180deg, #D4AF37 0%, #10B981 100%)'
                      }}
                    />
                    <span className="text-[9px] text-[#A89F91] mt-1.5 whitespace-nowrap">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Grafik Bulanan */}
        <section className="xl:col-span-5 parchment-card rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-cinzel text-base font-bold text-[#F4E8C1] flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#D4AF37]" />
              <span>Tren Pengunjung Bulanan</span>
            </h3>
            <p className="text-[11px] text-[#A89F91]">Akumulasi kunjungan 6 bulan terakhir</p>
          </div>

          <div className="flex items-end gap-3 h-48 pt-6 px-1">
            {(analytics.monthlySeries || []).map((item) => {
              const heightPct = Math.max(4, Math.round((item.count / maxMonthly) * 100));
              return (
                <div
                  key={item.key}
                  className="flex-1 flex flex-col items-center justify-end h-full group"
                  title={`${item.label}: ${item.count} kunjungan`}
                >
                  <span className="text-[11px] font-bold text-[#F4E8C1] mb-1">
                    {item.count}
                  </span>
                  <div
                    className="w-full max-w-[40px] rounded-t-xl transition-all duration-300"
                    style={{
                      height: `${item.count === 0 ? 4 : heightPct}%`,
                      background:
                        item.count === 0
                          ? 'rgba(148, 163, 184, 0.2)'
                          : isModern
                            ? 'linear-gradient(180deg, #3B82F6 0%, #1D4ED8 100%)'
                            : 'linear-gradient(180deg, #F59E0B 0%, #B45309 100%)'
                    }}
                  />
                  <span className="text-[10px] text-[#A89F91] mt-1.5 text-center leading-tight">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* GRAFIK PER KELAS / TINGKATAN & TUJUAN KUNJUNGAN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="parchment-card rounded-2xl p-6 space-y-4">
          <h3 className="font-cinzel text-base font-bold text-[#F4E8C1]">
            Statistik Pengunjung per Kelas / Tingkatan
          </h3>
          {analytics.classBreakdown.length === 0 ? (
            <p className="text-xs text-[#A89F91] py-6 text-center">
              Belum ada data kunjungan pada periode yang dipilih.
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.classBreakdown.slice(0, 8).map((row) => (
                <div key={row.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#F4E8C1] truncate">{row.label}</span>
                    <span className="text-[#D4AF37] font-bold shrink-0">
                      {row.count} ({row.percent}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-black/35 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(4, row.percent)}%`,
                        background: isModern
                          ? 'linear-gradient(90deg, #2563EB, #059669)'
                          : 'linear-gradient(90deg, #D4AF37, #10B981)'
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="parchment-card rounded-2xl p-6 space-y-4">
          <h3 className="font-cinzel text-base font-bold text-[#F4E8C1]">
            Distribusi Tujuan Kunjungan
          </h3>
          {analytics.purposeBreakdown.length === 0 ? (
            <p className="text-xs text-[#A89F91] py-6 text-center">
              Belum ada data tujuan kunjungan.
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.purposeBreakdown.map((row) => (
                <div key={row.key} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-[#F4E8C1] truncate">{row.label}</span>
                    <span className="text-emerald-400 font-bold shrink-0">
                      {row.count} ({row.percent}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-black/35 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(4, row.percent)}%`,
                        background: isModern
                          ? 'linear-gradient(90deg, #0284C7, #7C3AED)'
                          : 'linear-gradient(90deg, #10B981, #8B5CF6)'
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* TABEL LOG KUNJUNGAN */}
      <section className="parchment-card rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/20 pb-3">
          <h3 className="font-cinzel text-base font-bold text-[#F4E8C1]">
            Riwayat Log Kunjungan ({logs.length} Catatan)
          </h3>
          <span className="text-xs text-[#A89F91]">{periodLabel}</span>
        </div>

        {isLoading ? (
          <p className="text-xs text-[#D4AF37] py-10 text-center animate-pulse">
            Memuat data kunjungan dari database PostgreSQL...
          </p>
        ) : logs.length === 0 ? (
          <p className="text-xs text-[#A89F91] py-10 text-center">
            Belum ada data kunjungan sesuai filter. Buka <strong>Layar Kiosk Presensi</strong> untuk mencatat pengunjung baru.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#D4AF37]/20 text-[#D4AF37] font-cinzel text-[11px] uppercase">
                  <th className="py-3 px-3">Waktu Kunjungan</th>
                  <th className="py-3 px-3">Nama Pengunjung</th>
                  <th className="py-3 px-3">NISN / ID</th>
                  <th className="py-3 px-3">Kategori</th>
                  <th className="py-3 px-3">Kelas / Instansi</th>
                  <th className="py-3 px-3">Tujuan</th>
                  <th className="py-3 px-3">Metode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D4AF37]/10">
                {logs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-[#D4AF37]/[0.05] transition-colors"
                  >
                    <td className="py-3 px-3 font-mono text-[11px] text-[#A89F91] whitespace-nowrap">
                      {formatVisitTimeID(entry.waktu_kunjungan)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#F4E8C1]">
                      {entry.nama_pengunjung}
                    </td>
                    <td className="py-3 px-3 font-mono text-emerald-400">
                      {entry.nisn_atau_id || '-'}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          entry.kategori_pengunjung === 'GURU'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                            : entry.kategori_pengunjung === 'TAMU_UMUM'
                              ? 'bg-purple-500/15 text-purple-300 border-purple-500/35'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        }`}
                      >
                        {getCategoryLabel(entry.kategori_pengunjung)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#C8BFA9]">{entry.kelas_label || '-'}</td>
                    <td className="py-3 px-3 text-[#F4E8C1]">
                      <span>{entry.tujuan}</span>
                      {entry.catatan && (
                        <span className="block text-[10px] text-[#A89F91] italic">
                          {entry.catatan}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-black/35 border border-white/10 text-[#D4AF37]">
                        {entry.metode_checkin}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
