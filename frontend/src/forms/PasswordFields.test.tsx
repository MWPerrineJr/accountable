import { screen } from '@testing-library/react'
import { useForm } from 'react-hook-form'
import { expect, test } from 'vitest'
import { renderWithProviders } from '@/test/render'
import { NO_PASSWORDS, PasswordFields, type PasswordValues } from './PasswordFields'

function Host({
  required,
  currentAutoComplete = 'current-password',
}: {
  required?: boolean
  currentAutoComplete?: 'current-password' | 'new-password'
}) {
  const form = useForm<PasswordValues>({ defaultValues: NO_PASSWORDS })
  return (
    <PasswordFields
      form={form}
      currentLabel="Current password"
      currentAutoComplete={currentAutoComplete}
      required={required}
    />
  )
}

test.each(['current-password', 'new-password'] as const)(
  'where it is used decides if a browser may fill in the first field: %s',
  (autoComplete) => {
    renderWithProviders(<Host currentAutoComplete={autoComplete} />)
    expect(screen.getByLabelText('Current password')).toHaveAttribute('autocomplete', autoComplete)
  },
)

test('the first field is named for where it is used', () => {
  renderWithProviders(<Host />)
  expect(screen.getByLabelText('Current password')).toBeInTheDocument()
  expect(screen.queryByLabelText('Temporary password')).not.toBeInTheDocument()
})

test('in a dialog the fields are marked as required, as its other forms are', () => {
  renderWithProviders(<Host required />)
  for (const name of ['Current password *', 'New password *', 'New password again *'])
    expect(screen.getByLabelText(name)).toBeInTheDocument()
})
