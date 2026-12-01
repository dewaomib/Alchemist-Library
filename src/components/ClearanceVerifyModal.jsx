import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  QrCode,
  ShieldCheck,
  X
} from 'lucide-react';
import { api } from '../lib/apiClient';
import { formatIndonesianDate } from '../services/whatsappService';

export default function ClearanceVerifyModal({ code, onClose }) {
  const [loading, setLoading] = useState(true);
  const [certificate, setCertificate] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!code) return undefined;
    let active = true;
    setLoading(true);
    setErrorMsg('');
    api
      .verifyClearanceCertificate(code)
      .then((res) => {
        if (!active) return;
        setCertificate(res?.certificate || null);
      })
      .catch((err) => {
        if (!active) return;
        setCertificate(null);
        setErrorMsg(
          err?.message || 'Kode verifikasi Surat Bebas Pustaka tidak valid atau tidak terdaftar.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (!code) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verifikasi Keaslian Surat Bebas Pustaka"
      className="fixed inset-0 z-[75] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        className="w-full max-w-lg rounded-2xl border p-6 sm:p-7 space-y-5 relative shadow-2xl"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: certificate ? '#10B981' : 'var(--theme-border-strong)'
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute top-4 right-4 p-2 rounded-full bg-black/30 border border-white/10 text-[#A89F91] hover:text-[#F4E8C1] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center space-y-2">
          <div
            className={`w-14 h-14 rounded-2xl mx-auto flex items-center justify-center border ${
              certificate
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-400'
                : 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#D4AF37]'
            }`}
          >
            {certificate ? <ShieldCheck className="w-8 h-8" /> : <QrCode className="w-7 h-7" />}
          </div>
          <h2 className="font-cinzel text-xl font-bold text-[#F4E8C1]">
            Verifikasi Keaslian Surat Bebas Pustaka
          </h2>
          <p className="text-xs font-mono text-[#D4AF37]">Kode: {code}</p>
        </div>

        {loading ? (
          <p className="text-center text-xs text-[#D4AF37] py-6 animate-pulse">
            Memeriksa keaslian dokumen pada database perpustakaan...
          </p>
        ) : certificate ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>DOKUMEN ASLI &amp; TERCATAT RESMI DI DATABASE PERPUSTAKAAN</span>
            </div>

            <div className="p-4 rounded-xl bg-black/30 border border-[#D4AF37]/25 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">Nomor Surat:</span>
                <span className="font-mono font-bold text-[#D4AF37]">
                  {certificate.nomor_surat}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">Nama Siswa:</span>
                <span className="font-bold text-[#F4E8C1]">{certificate.nama_siswa}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">NISN / ID:</span>
                <span className="font-mono text-emerald-400">{certificate.nisn || '-'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">Kelas:</span>
                <span className="text-[#F4E8C1]">{certificate.kelas_label || '-'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">Tanggal Terbit:</span>
                <span className="text-[#F4E8C1]">
                  {formatIndonesianDate(certificate.tanggal_terbit, 'long')}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#A89F91]">Diterbitkan Oleh:</span>
                <span className="text-[#F4E8C1]">{certificate.diterbitkan_oleh}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">Dokumen Tidak Terverifikasi</p>
              <p className="mt-1">{errorMsg}</p>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-xs font-cinzel font-bold bg-[#D4AF37] text-[#12100E] hover:bg-amber-400 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileCheck2 className="w-4 h-4" />
            <span>Tutup Verifikasi</span>
          </button>
        </div>
      </div>
    </div>
  );
}
