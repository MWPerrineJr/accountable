import { LogOut, Trash2, Users, type LucideIcon } from 'lucide-react'
import type { ReactElement } from 'react'
import { NavLink } from 'react-router'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuth } from '@/lib/auth'
import { useMe } from '@/lib/me'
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
  'flex items-center gap-2 font-medium whitespace-nowrap text-muted-text hover:text-ink max-wide:size-8 max-wide:justify-center'

/** The name as a tooltip, where only the icon shows: below 1440 px the labels don't fit. */
function NamedWhenNarrow({ name, children }: { name: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="wide:hidden">{name}</TooltipContent>
    </Tooltip>
  )
}

function SideLink({ to, name, icon: Icon }: { to: string; name: string; icon: LucideIcon }) {
  return (
    <NamedWhenNarrow name={name}>
      <NavLink
        to={to}
        aria-label={name}
        // Not NavLink's function form: the tooltip around it would turn that into text.
        className={cn(SIDE_ITEM, 'aria-[current=page]:text-ink')}
      >
        <Icon className="size-4" aria-hidden />
        <span className="max-wide:hidden">{name}</span>
      </NavLink>
    </NamedWhenNarrow>
  )
}

/**
 * The wordmark, the menu pill with the current page filled Ink, and on the right the mode
 * button, People for managers, Recently deleted and Sign out.
 */
export function TopBar() {
  const { signOut } = useAuth()
  const me = useMe()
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
      <div className="flex items-center gap-4 justify-self-end max-wide:gap-1">
        <ThemeToggle />
        {me.role === 'manager' && <SideLink to="/people" name="People" icon={Users} />}
        <SideLink to="/deleted" name="Recently deleted" icon={Trash2} />
        <NamedWhenNarrow name="Sign out">
          <button
            type="button"
            aria-label="Sign out"
            onClick={() => void signOut()}
            className={SIDE_ITEM}
          >
            <LogOut className="size-4" aria-hidden />
            <span className="max-wide:hidden">Sign out</span>
          </button>
        </NamedWhenNarrow>
      </div>
    </header>
  )
}
