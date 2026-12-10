import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** A row of choices in a grey pill, the chosen one raised in white. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-page p-[3px]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap text-muted-text hover:text-ink',
            option.value === value &&
              'bg-panel font-semibold text-ink shadow-[0_1px_2px_rgba(7,59,76,0.08)]',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** The search box above a table. It filters as you type. */
export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (value: string) => void
  label: string
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-text" />
      <Input
        type="search"
        aria-label={label}
        placeholder="Search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-64 rounded-full border-0 bg-panel pl-9 shadow-none"
      />
    </div>
  )
}
