import { screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, test } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { NO_PASSWORDS, PasswordFields, type PasswordValues } from './PasswordFields'

function Host() {
  const form = useForm<PasswordValues>({ defaultValues: NO_PASSWORDS })
  return <PasswordFields form={form} currentLabel="Current password" />
}

test('the first field is named for where it is used', () => {
  renderWithProviders(<Host />)
  expect(screen.getByLabelText('Current password')).toHaveAttribute(
    'autocomplete',
    'current-password',
  )
  expect(screen.queryByLabelText('Temporary password')).not.toBeInTheDocument()
})
