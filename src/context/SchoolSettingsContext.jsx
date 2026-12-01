import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/apiClient';
import {
  DEFAULT_SCHOOL_SETTINGS,
  normalizeSchoolSettings
} from '../utils/schoolSettingsUtils';

const STORAGE_CACHE_KEY = 'alchemist_school_settings_cache_v1';

function readCachedSettings() {
  if (typeof window === 'undefined') return normalizeSchoolSettings(DEFAULT_SCHOOL_SETTINGS);
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return normalizeSchoolSettings(DEFAULT_SCHOOL_SETTINGS);
    const parsed = JSON.parse(raw);
    return normalizeSchoolSettings(parsed);
  } catch {
    return normalizeSchoolSettings(DEFAULT_SCHOOL_SETTINGS);
  }
}

function writeCachedSettings(settings) {
  if (typeof window === 'undefined') return;
  try {
    // Hindari menyimpan gambar base64 sangat besar ke localStorage jika mendekati kuota; simpan teks + metadata ringan
    const lightCopy = { ...settings };
    ['logo_sekolah', 'logo_instansi', 'ttd_kepala_perpustakaan', 'stempel_perpustakaan'].forEach(
      (k) => {
        if (typeof lightCopy[k] === 'string' && lightCopy[k].length > 250000) {
          lightCopy[k] = '';
        }
      }
    );
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(lightCopy));
  } catch {
    // Abaikan quota error localStorage
  }
}

const SchoolSettingsContext = createContext({
  settings: DEFAULT_SCHOOL_SETTINGS,
  isLoading: false,
  refreshSettings: async () => DEFAULT_SCHOOL_SETTINGS,
  saveSettings: async () => DEFAULT_SCHOOL_SETTINGS,
  setSettings: () => {}
});

export function SchoolSettingsProvider({ children }) {
  const [settings, setSettingsState] = useState(readCachedSettings);
  const [isLoading, setIsLoading] = useState(true);

  const setSettings = useCallback((next) => {
    const normalized = normalizeSchoolSettings(next);
    setSettingsState(normalized);
    writeCachedSettings(normalized);
    return normalized;
  }, []);

  const refreshSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getSchoolSettings();
      if (res?.settings) {
        return setSettings(res.settings);
      }
      return settings;
    } catch {
      return settings;
    } finally {
      setIsLoading(false);
    }
  }, [setSettings]);

  const saveSettings = useCallback(
    async (payload) => {
      const res = await api.updateSchoolSettings(payload);
      if (res?.settings) {
        return setSettings(res.settings);
      }
      return setSettings(payload);
    },
    [setSettings]
  );

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  const value = useMemo(
    () => ({
      settings,
      isLoading,
      refreshSettings,
      saveSettings,
      setSettings
    }),
    [settings, isLoading, refreshSettings, saveSettings, setSettings]
  );

  return (
    <SchoolSettingsContext.Provider value={value}>
      {children}
    </SchoolSettingsContext.Provider>
  );
}

export function useSchoolSettings() {
  return useContext(SchoolSettingsContext);
}

export default SchoolSettingsContext;
