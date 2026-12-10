import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { RecordCombobox, type ComboOption } from './RecordCombobox'

const OPTIONS: ComboOption[] = [
  { id: 1, label: 'Ann Lee', detail: 'Northwind Ltd' },
  { id: 2, label: 'Bob Ray', detail: 'Contoso' },
  { id: 3, label: 'Cy Diaz' },
]

function Picker({
  options = OPTIONS,
  initial = null,
  onChange = vi.fn(),
  invalid,
  disabled,
}: {
  options?: ComboOption[]
  initial?: number | null
  onChange?: (value: number | null) => void
  invalid?: boolean
  disabled?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <RecordCombobox
      id="contact"
      options={options}
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
      placeholder="Choose a contact"
      emptyText="No contacts match."
      invalid={invalid}
      disabled={disabled}
    />
  )
}

describe('RecordCombobox', () => {
  test('shows the placeholder until something is chosen', () => {
    render(<Picker />)
    const combo = screen.getByRole('combobox')
    expect(combo).toHaveTextContent('Choose a contact')
    expect(combo).toHaveAttribute('aria-expanded', 'false')
    expect(combo).not.toHaveAttribute('aria-invalid')
  })

  test('shows the chosen record', () => {
    render(<Picker initial={2} />)
    expect(screen.getByRole('combobox')).toHaveTextContent('Bob Ray')
  })

  test('opens to every option, with its detail', async () => {
    render(<Picker />)
    await userEvent.click(screen.getByRole('combobox'))
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual([
      'Ann LeeNorthwind Ltd',
      'Bob RayContoso',
      'Cy Diaz',
    ])
  })

  test('search matches the label or the detail', async () => {
    render(<Picker />)
    await userEvent.click(screen.getByRole('combobox'))
    const search = await screen.findByPlaceholderText('Search…')
    await userEvent.type(search, 'conto')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Bob RayContoso'])
    await userEvent.clear(search)
    await userEvent.type(search, '  DIAZ ')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Cy Diaz'])
  })

  test('says so when nothing matches', async () => {
    render(<Picker />)
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.type(await screen.findByPlaceholderText('Search…'), 'zzz')
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No contacts match.')).toBeInTheDocument()
  })

  test('choosing an option sets it, closes, and clears the search', async () => {
    const onChange = vi.fn()
    render(<Picker onChange={onChange} />)
    const combo = screen.getByRole('combobox')
    await userEvent.click(combo)
    await userEvent.type(await screen.findByPlaceholderText('Search…'), 'ann')
    await userEvent.click(screen.getByRole('option', { name: /Ann Lee/ }))
    expect(onChange).toHaveBeenCalledWith(1)
    expect(combo).toHaveTextContent('Ann Lee')
    expect(combo).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('option')).not.toBeInTheDocument()

    await userEvent.click(combo)
    expect(await screen.findByPlaceholderText('Search…')).toHaveValue('')
    expect(screen.getAllByRole('option')).toHaveLength(3)
  })

  test('only the first hundred matches are drawn', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({ id: i + 1, label: `Contact ${i + 1}` }))
    render(<Picker options={many} />)
    await userEvent.click(screen.getByRole('combobox'))
    expect(await screen.findAllByRole('option')).toHaveLength(100)
  })

  test('invalid and disabled', () => {
    render(<Picker invalid disabled />)
    const combo = screen.getByRole('combobox')
    expect(combo).toHaveAttribute('aria-invalid', 'true')
    expect(combo).toBeDisabled()
  })
})
