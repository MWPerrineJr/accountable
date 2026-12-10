import { Moon, Sun } from 'lucide-react'
import { setTheme, useTheme } from '@/lib/theme'

/** The top bar's mode button (R25): a moon in light mode, a sun in dark mode. */
export function ThemeToggle() {
  const theme = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  const Icon = theme === 'dark' ? Sun : Moon
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} mode`}
      onClick={() => setTheme(next)}
      className="grid size-8 place-items-center rounded-full text-muted-text transition-colors hover:text-ink"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  )
}
