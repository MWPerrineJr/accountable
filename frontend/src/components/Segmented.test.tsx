import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, test, vi } from 'vitest'
import { SearchBox, Segmented } from './Segmented'

const OPTIONS = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
]

describe('Segmented', () => {
  test('the chosen option is checked', () => {
    render(<Segmented label="Period" options={OPTIONS} value="quarter" onChange={vi.fn()} />)
    const group = screen.getByRole('radiogroup', { name: 'Period' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Quarter' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Month' })).not.toBeChecked()
  })

  test('clicking an option chooses it', async () => {
    const onChange = vi.fn()
    render(<Segmented label="Period" options={OPTIONS} value="quarter" onChange={onChange} />)
    await userEvent.click(screen.getByRole('radio', { name: 'Year' }))
    expect(onChange).toHaveBeenCalledWith('year')
  })

  test('numeric values', async () => {
    const onChange = vi.fn()
    render(
      <Segmented
        label="Days"
        options={[
          { value: 30, label: '30 days' },
          { value: 90, label: '90 days' },
        ]}
        value={30}
        onChange={onChange}
      />,
    )
    await userEvent.click(screen.getByRole('radio', { name: '90 days' }))
    expect(onChange).toHaveBeenCalledWith(90)
  })
})

function ControlledSearch({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('')
  return (
    <SearchBox
      label="Search deals"
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('SearchBox', () => {
  test('filters as you type', async () => {
    const onChange = vi.fn()
    render(<ControlledSearch onChange={onChange} />)
    const box = screen.getByRole('searchbox', { name: 'Search deals' })
    await userEvent.type(box, 'nor')
    expect(box).toHaveValue('nor')
    expect(onChange).toHaveBeenLastCalledWith('nor')
    expect(onChange).toHaveBeenCalledTimes(3)
  })
})
