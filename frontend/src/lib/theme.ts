import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

/** Where the choice is saved (Concern 9). The script in `index.html` reads the same key, so
 * change both together. */
export const THEME_STORAGE_KEY = 'accountable-theme'

const listeners = new Set<() => void>()

/** The mode the page is in: the `dark` class on <html>, which `index.html` sets on load. */
export function readTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

/** Switch the page and save the choice. If storage fails, the switch still holds for this visit. */
export function setTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked or full; the page has already switched, which is what matters now.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The current mode, updating every component that reads it the moment it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme)
}
