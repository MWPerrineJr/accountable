import { Trash2 } from 'lucide-react'
import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './ThemeToggle'

const LINKS = [
  { to: '/', label: 'Dashboard' },
  { to: '/pipeline', label: 'Pipeline' },
  { to: '/deals', label: 'Deals' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/organizations', label: 'Organizations' },
]

/**
 * The wordmark, the menu pill with the current page filled Ink, and on the right the mode
 * button and Recently deleted.
 */
export function TopBar() {
  return (
    <header className="mb-8 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
      <NavLink to="/" className="text-xl font-bold tracking-tight">
        Accountable
      </NavLink>
      <nav aria-label="Main" className="flex gap-1.5 rounded-full bg-panel p-1.5 shadow-pill">
        {LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.to === '/'}
            className={({ isActive }) =>
              cn(
                'rounded-full px-4 py-2 font-medium whitespace-nowrap text-muted-text transition-colors hover:text-ink',
                isActive && 'bg-ink font-semibold text-on-ink hover:text-on-ink',
              )
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex items-center gap-4 justify-self-end">
        <ThemeToggle />
        <NavLink
          to="/deleted"
          className={({ isActive }) =>
            cn(
              'flex items-center gap-2 font-medium whitespace-nowrap text-muted-text hover:text-ink',
              isActive && 'text-ink',
            )
          }
        >
          <Trash2 className="size-4" aria-hidden />
          Recently deleted
        </NavLink>
      </div>
    </header>
  )
}
