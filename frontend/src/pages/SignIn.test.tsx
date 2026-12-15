import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { fakeAuth, renderWithProviders } from '@/test/render'
import SignIn from './SignIn'

test('the fields have labels, and password managers can fill them in', () => {
  renderWithProviders(<SignIn />, { auth: fakeAuth({ local: false }) })
  expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
  expect(screen.getByLabelText('Email')).toHaveAttribute('autocomplete', 'username')
  expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
  expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  expect(screen.queryByText(/Local mode/)).not.toBeInTheDocument()
})

test('local mode says so', () => {
  renderWithProviders(<SignIn />, { auth: fakeAuth({ local: true }) })
  expect(screen.getByText('Local mode: any email and password will do.')).toBeInTheDocument()
})

test('signs in with what was typed, and says it is working', async () => {
  let finish = () => {}
  const signIn = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
  renderWithProviders(<SignIn />, { auth: fakeAuth({ signIn }) })
  await userEvent.type(screen.getByLabelText('Email'), 'ann@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'secret{Enter}')
  expect(signIn).toHaveBeenCalledExactlyOnceWith('ann@example.com', 'secret')
  expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled()
  finish()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled())
})

test('a refusal is read out, and what was typed stays', async () => {
  const signIn = vi.fn().mockRejectedValueOnce(new Error('Wrong email or password.'))
  renderWithProviders(<SignIn />, { auth: fakeAuth({ signIn }) })
  await userEvent.type(screen.getByLabelText('Email'), 'ann@example.com')
  await userEvent.type(screen.getByLabelText('Password'), 'wrong')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
  expect(screen.getByLabelText('Email')).toHaveValue('ann@example.com')
  expect(screen.getByLabelText('Password')).toHaveValue('wrong')

  // Trying again takes the old message away.
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
})

test('both fields are needed', async () => {
  const signIn = vi.fn()
  renderWithProviders(<SignIn />, { auth: fakeAuth({ signIn }) })
  await userEvent.type(screen.getByLabelText('Email'), '  ')
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findAllByText('Required.')).toHaveLength(2)
  expect(signIn).not.toHaveBeenCalled()
})
