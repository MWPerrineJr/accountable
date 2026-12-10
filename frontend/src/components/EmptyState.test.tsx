import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { EmptyState, Loading } from './EmptyState'

describe('EmptyState', () => {
  test('the message and an action', () => {
    render(<EmptyState action={<button type="button">Add deal</button>}>No deals yet.</EmptyState>)
    expect(screen.getByText('No deals yet.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add deal' })).toBeInTheDocument()
  })

  test('the message alone', () => {
    render(<EmptyState>Nothing here.</EmptyState>)
    expect(screen.getByText('Nothing here.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('Loading', () => {
  test('while loading', () => {
    render(<Loading />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
  })

  test('when loading failed', () => {
    render(<Loading error={new Error("Couldn't reach Accountable.")} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't reach Accountable.")
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
