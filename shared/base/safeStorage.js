/** The browser's own storage, for a page that must keep working when it is full or switched off. */
export function getSafeLocalStorage() {
  try { return typeof window === 'undefined' ? null : window.localStorage || null; } catch { return null; }
}
export function safeGetJson(key, fallback = null) {
  try { const raw = getSafeLocalStorage()?.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
/** False when nothing was kept. */
export function safeSetJson(key, value) {
  try { const storage = getSafeLocalStorage(); if (!storage) return false; storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
