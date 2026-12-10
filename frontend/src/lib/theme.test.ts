import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { readTheme, setTheme, THEME_STORAGE_KEY, useTheme } from './theme'

afterEach(() => {
  document.documentElement.classList.remove('dark')
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('theme', () => {
  test('light when <html> has no dark class, dark when it has', () => {
    expect(readTheme()).toBe('light')
    document.documentElement.classList.add('dark')
    expect(readTheme()).toBe('dark')
  })

  test('switching sets the class and saves the choice', () => {
    setTheme('dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    setTheme('light')
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  test('still switches for this visit when storage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => setTheme('dark')).not.toThrow()
    expect(readTheme()).toBe('dark')
  })

  test('useTheme follows a switch', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current).toBe('light')
    act(() => setTheme('dark'))
    expect(result.current).toBe('dark')
    act(() => setTheme('light'))
    expect(result.current).toBe('light')
  })

  test('follows a choice saved in another tab, and ignores other keys', () => {
    const { result } = renderHook(() => useTheme())
    const otherTab = (key: string, newValue: string | null) =>
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
      })

    otherTab('something-else', 'dark')
    expect(result.current).toBe('light')

    otherTab(THEME_STORAGE_KEY, 'dark')
    expect(result.current).toBe('dark')
    expect(document.documentElement).toHaveClass('dark')

    // The key removed there (cleared storage) means light, the default.
    otherTab(THEME_STORAGE_KEY, null)
    expect(result.current).toBe('light')
  })

  test('stops listening to other tabs once nothing reads the mode', () => {
    const { unmount } = renderHook(() => useTheme())
    unmount()
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' }),
      )
    })
    expect(readTheme()).toBe('light')
  })
})
