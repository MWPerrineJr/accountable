import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from './popover'
import { Switch } from './switch'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip'

// The shadcn parts the app's components don't reach on their own, rendered once each.

test('Switch toggles', async () => {
  const onCheckedChange = vi.fn()
  render(<Switch aria-label="Show closed" size="sm" onCheckedChange={onCheckedChange} />)
  await userEvent.click(screen.getByRole('switch', { name: 'Show closed' }))
  expect(onCheckedChange).toHaveBeenCalledWith(true)
})

test('Tooltip shows its content', async () => {
  render(
    <TooltipProvider>
      <Tooltip defaultOpen>
        <TooltipTrigger>Win rate</TooltipTrigger>
        <TooltipContent>Won ÷ (won + lost)</TooltipContent>
      </Tooltip>
    </TooltipProvider>,
  )
  expect(await screen.findByRole('tooltip')).toHaveTextContent('Won ÷ (won + lost)')
})

test('Popover with a header', () => {
  render(
    <Popover open>
      <PopoverAnchor />
      <PopoverContent>
        <PopoverHeader>
          <PopoverTitle>Period</PopoverTitle>
          <PopoverDescription>Choose a quarter</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>,
  )
  expect(screen.getByText('Period')).toBeInTheDocument()
  expect(screen.getByText('Choose a quarter')).toBeInTheDocument()
})

describe('DropdownMenu', () => {
  test('every kind of item', async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Open</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel inset>View</DropdownMenuLabel>
          <DropdownMenuGroup>
            <DropdownMenuCheckboxItem checked>Show lost</DropdownMenuCheckboxItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuRadioGroup value="acv">
            <DropdownMenuRadioItem value="acv">ACV</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="tcv">TCV</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSub open>
            <DropdownMenuSubTrigger inset>
              More <DropdownMenuShortcut>⌘M</DropdownMenuShortcut>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>Nested</DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Open' }))
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Show lost' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: 'ACV' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: 'TCV' })).not.toBeChecked()
    expect(screen.getByText('View')).toBeInTheDocument()
    expect(screen.getByText('⌘M')).toBeInTheDocument()
  })
})
