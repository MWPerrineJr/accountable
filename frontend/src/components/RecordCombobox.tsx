import { Check, ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type ComboOption = { id: number; label: string; detail?: string }

const SHOWN = 100

/** A searchable picker for an organization or a contact. */
export function RecordCombobox({
  id,
  options,
  value,
  onChange,
  placeholder,
  emptyText,
  invalid,
  disabled,
}: {
  id: string
  options: ComboOption[]
  value: number | null
  onChange: (value: number | null) => void
  placeholder: string
  emptyText: string
  invalid?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const selected = options.find((o) => o.id === value)
  const needle = search.trim().toLowerCase()
  // Only the first hundred matches are drawn, so a long list stays quick to open.
  const matches = options
    .filter((o) => !needle || `${o.label} ${o.detail ?? ''}`.toLowerCase().includes(needle))
    .slice(0, SHOWN)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={cn('truncate', !selected && 'text-muted-text')}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search…" value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {matches.map((option) => (
                <CommandItem
                  key={option.id}
                  value={String(option.id)}
                  onSelect={() => {
                    onChange(option.id)
                    setOpen(false)
                    setSearch('')
                  }}
                >
                  <Check className={cn(option.id === value ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{option.label}</span>
                  {option.detail && (
                    <span className="ml-auto truncate text-xs text-muted-text">
                      {option.detail}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
