/* eslint-disable react-refresh/only-export-components */
/** What a reader chooses for the whole app: light or dark, and the size of the text. */
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { safeGetJson, safeSetJson } from './safeStorage.js';

export const SETTINGS_KEY = 'market-app.settings.v1';
export const TEXT_SIZES = Object.freeze({ smallest: 14, usual: 18, largest: 28 });
const START = Object.freeze({ theme: 'dark', textSize: TEXT_SIZES.usual });
const clean = value => ({
  theme: value?.theme === 'light' ? 'light' : START.theme,
  textSize: Math.min(TEXT_SIZES.largest, Math.max(TEXT_SIZES.smallest, Math.round(Number(value?.textSize)) || START.textSize)),
});
const read = () => clean(safeGetJson(SETTINGS_KEY, START));
const Settings = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(read);
  /** False when the browser did not keep it. */
  const updateSettings = useCallback(next => { const kept = clean(next); setSettings(kept); return safeSetJson(SETTINGS_KEY, kept); }, []);
  useEffect(() => {
    const other = event => { if (event.key === SETTINGS_KEY) setSettings(read()); };
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, []);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.style.setProperty('--text-size', `${settings.textSize}px`);
  }, [settings]);
  return <Settings.Provider value={{ settings, updateSettings }}>{children}</Settings.Provider>;
}
export function useSettings() {
  const value = useContext(Settings);
  if (!value) throw new Error('useSettings needs a SettingsProvider around it');
  return value;
}
