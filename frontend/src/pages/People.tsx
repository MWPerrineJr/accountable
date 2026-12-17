import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useBlocker } from 'react-router'
import { api, type Person, type PersonWithPassword } from '@/api'
import { EmptyState, Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { TemporaryPassword } from '@/components/TemporaryPassword'
import { Button } from '@/components/ui/button'
import { ChangePasswordForm } from '@/forms/ChangePasswordForm'
import { RemovePersonForm, ResetPersonForm } from '@/forms/ConfirmPersonForm'
import { PersonForm } from '@/forms/PersonForm'
import { useAskBeforeLeaving } from '@/lib/leaving'
import { useMe } from '@/lib/me'
import { displayName, ROLE_LABELS } from '@/lib/people'

type PersonAction = 'edit' | 'changePassword' | 'reset' | 'remove'

/** The form that's open, with the person as they were then, whatever changes behind it. */
type OpenForm = { action: 'add' } | { action: PersonAction; person: Person }

/** The forms whose answer has a temporary password in it. */
const GIVES_PASSWORD: (OpenForm['action'] | undefined)[] = ['add', 'reset']

export default function People() {
  const me = useMe()
  // Held here and nowhere else, until Done. It's outside the managers' part of the page, so it
  // isn't lost if another manager makes this one a sales rep meanwhile.
  const [given, setGiven] = useState<PersonWithPassword>()
  const [saving, setSaving] = useState<OpenForm['action']>()

  // Back, or a swipe, would lose a password that's showing or on its way. Both are watched for
  // here, in one place, so there's no moment between the form and the password without it.
  useBlocker(!!saving || !!given)
  useAskBeforeLeaving(!!given || GIVES_PASSWORD.includes(saving))

  return (
    <>
      {me.role === 'manager' ? (
        <ManagePeople isCovered={!!given} onSaving={setSaving} onPasswordGiven={setGiven} />
      ) : (
        <>
          <PageHeader title="People" />
          <div className="rounded-[14px] bg-panel">
            <EmptyState>Only managers can see this page.</EmptyState>
          </div>
        </>
      )}
      {given && <TemporaryPassword given={given} onDone={() => setGiven(undefined)} />}
    </>
  )
}

/** Everyone who can sign in, and the forms that change them. */
function ManagePeople({
  isCovered,
  onSaving,
  onPasswordGiven,
}: {
  /** Whether a temporary password is showing over the page. */
  isCovered: boolean
  /** Told which form is being saved, and told nothing is once it's over. */
  onSaving: (action: OpenForm['action'] | undefined) => void
  onPasswordGiven: (given: PersonWithPassword) => void
}) {
  const people = useQuery({ queryKey: ['people'], queryFn: api.people })
  const [form, setForm] = useState<OpenForm>()
  const addButton = useRef<HTMLButtonElement>(null)
  const opener = useRef<HTMLButtonElement>(null)

  // These dialogs have no trigger of their own for Radix to put the focus back on. After a
  // removal the button that opened the form has gone, so it goes to Add person instead.
  const isDialogOpen = !!form || isCovered
  useEffect(() => {
    if (isDialogOpen) return
    const button = opener.current?.isConnected ? opener.current : addButton.current
    if (opener.current) button?.focus()
  }, [isDialogOpen])

  function open(next: OpenForm, event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget
    setForm(next)
  }

  /** Closes this form only: a slow refresh can end after another one has been opened. */
  function close() {
    setForm((current) => (current === form ? undefined : current))
  }

  const action = form?.action
  const reportSaving = useCallback(
    (isSaving: boolean) => onSaving(isSaving ? action : undefined),
    [action, onSaving],
  )

  function handOver(given: PersonWithPassword) {
    setForm(undefined)
    onPasswordGiven(given)
  }

  return (
    <>
      <PageHeader title="People">
        <Button ref={addButton} onClick={(event) => open({ action: 'add' }, event)}>
          <Plus /> Add person
        </Button>
      </PageHeader>
      {people.data ? (
        <PeopleTable
          people={people.data}
          onAction={(action, person, event) => open({ action, person }, event)}
        />
      ) : (
        <Loading error={people.error} />
      )}
      {form && (
        <PeopleForm
          form={form}
          onClose={close}
          onSavingChange={reportSaving}
          onPasswordGiven={handOver}
        />
      )}
    </>
  )
}

function PeopleForm({
  form,
  onPasswordGiven,
  ...shared
}: {
  form: OpenForm
  onClose: () => void
  onSavingChange: (isSaving: boolean) => void
  onPasswordGiven: (given: PersonWithPassword) => void
}) {
  switch (form.action) {
    case 'add':
      return <PersonForm onAdded={onPasswordGiven} {...shared} />
    case 'edit':
      return <PersonForm person={form.person} onAdded={onPasswordGiven} {...shared} />
    case 'changePassword':
      return <ChangePasswordForm {...shared} />
    case 'reset':
      return <ResetPersonForm person={form.person} onReset={onPasswordGiven} {...shared} />
    case 'remove':
      return <RemovePersonForm person={form.person} {...shared} />
  }
}

type OnAction = (action: PersonAction, person: Person, event: MouseEvent<HTMLButtonElement>) => void

function PeopleTable({ people, onAction }: { people: Person[]; onAction: OnAction }) {
  return (
    // relative, so screen-reader labels inside stay within the scroll box, not the page.
    <div className="relative overflow-x-auto rounded-[14px] bg-panel">
      <table className="w-full text-left" aria-label="People">
        <thead>
          <tr className="border-b border-lines text-xs font-medium text-muted-text">
            <th scope="col" className="px-4 py-3 pl-6">
              Name
            </th>
            <th scope="col" className="px-4 py-3">
              Email
            </th>
            <th scope="col" className="px-4 py-3">
              Role
            </th>
            <th scope="col" className="px-4 py-3 pr-6">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <PersonRow key={person.id} person={person} onAction={onAction} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PersonRow({ person, onAction }: { person: Person; onAction: OnAction }) {
  const isYou = person.id === useMe().id
  const name = displayName(person)

  return (
    <tr className="border-b border-lines last:border-0">
      <td className="px-4 py-3 pl-6">
        <span className="mr-1 font-medium">{name}</span>
        {isYou && <NameNote>You</NameNote>}
        {person.must_change_password && <NameNote>Hasn't signed in yet</NameNote>}
      </td>
      <td className="px-4 py-3 text-muted-text">{person.email}</td>
      <td className="px-4 py-3 whitespace-nowrap">{ROLE_LABELS[person.role]}</td>
      <td className="px-4 py-3 pr-3 text-right whitespace-nowrap">
        <RowAction
          label="Edit"
          fullName={`Edit ${name}`}
          onClick={(event) => onAction('edit', person, event)}
        />
        {isYou ? (
          <RowAction
            label="Change password"
            fullName={`Change password for ${name}`}
            onClick={(event) => onAction('changePassword', person, event)}
          />
        ) : (
          <>
            <RowAction
              label="Reset password"
              fullName={`Reset password for ${name}`}
              onClick={(event) => onAction('reset', person, event)}
            />
            <RowAction
              label="Remove"
              fullName={`Remove ${name}`}
              className="text-alert-text hover:text-alert-text"
              onClick={(event) => onAction('remove', person, event)}
            />
          </>
        )}
      </td>
    </tr>
  )
}

/** A few words after a name, with a space so they're read out apart from it. */
function NameNote({ children }: { children: string }) {
  return (
    <>
      {' '}
      <span className="text-xs font-medium whitespace-nowrap text-muted-text">{children}</span>
    </>
  )
}

function RowAction({
  label,
  fullName,
  className,
  onClick,
}: {
  label: string
  /** Says whose row it's on, for screen readers. */
  fullName: string
  className?: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <Button variant="ghost" size="sm" aria-label={fullName} className={className} onClick={onClick}>
      {label}
    </Button>
  )
}
