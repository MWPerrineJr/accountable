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

function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  listeners.forEach((listener) => listener())
}

/** Switch the page and save the choice. If storage fails, the switch still holds for this visit. */
export function setTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked or full; the page still switches, which is what matters now.
  }
  applyTheme(theme)
}

/** Another tab saved a choice: this tab follows it, so open tabs never disagree. The browser
 * sends this event only to the other tabs, never to the one that saved. */
function followOtherTab(event: StorageEvent): void {
  if (event.key !== THEME_STORAGE_KEY) return
  applyTheme(event.newValue === 'dark' ? 'dark' : 'light')
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', followOtherTab)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', followOtherTab)
  }
}

/** The current mode, updating every component that reads it the moment it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme)
}
