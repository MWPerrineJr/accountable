import { screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, test } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { NO_PASSWORDS, PasswordFields, type PasswordValues } from './PasswordFields'

function Host({ required }: { required?: boolean }) {
  const form = useForm<PasswordValues>({ defaultValues: NO_PASSWORDS })
  return <PasswordFields form={form} currentLabel="Current password" required={required} />
}

test('the first field is named for where it is used', () => {
  renderWithProviders(<Host />)
  expect(screen.getByLabelText('Current password')).toHaveAttribute(
    'autocomplete',
    'current-password',
  )
  expect(screen.queryByLabelText('Temporary password')).not.toBeInTheDocument()
})

test('in a dialog the fields are marked as required, as its other forms are', () => {
  renderWithProviders(<Host required />)
  for (const name of ['Current password *', 'New password *', 'New password again *'])
    expect(screen.getByLabelText(name)).toBeInTheDocument()
})
