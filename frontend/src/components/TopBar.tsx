import { LogOut, Trash2 } from 'lucide-react'
import type { ReactElement } from 'react'
import { NavLink } from 'react-router'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './ThemeToggle'

const LINKS = [
  { to: '/', label: 'Dashboard' },
  { to: '/pipeline', label: 'Pipeline' },
  { to: '/deals', label: 'Deals' },
  { to: '/contacts', label: 'Contacts' },
  { to: '/organizations', label: 'Organizations' },
]

const SIDE_ITEM =
  'flex items-center gap-2 font-medium whitespace-nowrap text-muted-text hover:text-ink max-xl:size-8 max-xl:justify-center'

/** The name as a tooltip, where only the icon shows: below 1280 px the labels don't fit. */
function NamedWhenNarrow({ name, children }: { name: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="xl:hidden">{name}</TooltipContent>
    </Tooltip>
  )
}

/**
 * The wordmark, the menu pill with the current page filled Ink, and on the right the mode
 * button, Recently deleted and Sign out.
 */
export function TopBar() {
  const { signOut } = useAuth()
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
      <div className="flex items-center gap-4 justify-self-end max-xl:gap-1">
        <ThemeToggle />
        <NamedWhenNarrow name="Recently deleted">
          <NavLink
            to="/deleted"
            aria-label="Recently deleted"
            // Not NavLink's function form: the tooltip around it would turn that into text.
            className={cn(SIDE_ITEM, 'aria-[current=page]:text-ink')}
          >
            <Trash2 className="size-4" aria-hidden />
            <span className="max-xl:hidden">Recently deleted</span>
          </NavLink>
        </NamedWhenNarrow>
        <NamedWhenNarrow name="Sign out">
          <button
            type="button"
            aria-label="Sign out"
            onClick={() => void signOut()}
            className={SIDE_ITEM}
          >
            <LogOut className="size-4" aria-hidden />
            <span className="max-xl:hidden">Sign out</span>
          </button>
        </NamedWhenNarrow>
      </div>
    </header>
  )
}
