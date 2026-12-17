import type { QueryClient } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Person } from '@/api'
import { MeGate } from '@/components/MeGate'
import { ME_KEY } from '@/lib/me'
import { arrive, MANAGER, mockApi, renderWithProviders } from '@/test/render'
import People from './People'

const SAM: Person = {
  id: 2,
  name: 'Sam Ortiz',
  email: 'sam@example.com',
  role: 'rep',
  must_change_password: true,
}
const NAMELESS: Person = {
  id: 3,
  name: '',
  email: 'ana@example.com',
  role: 'rep',
  must_change_password: false,
}
const REP: Person = { ...MANAGER, role: 'rep' }
const MANAGERS_ONLY = 'Only managers can see this page.'
const MY_PASSWORD = 'my own password'
const TEMPORARY = 'Kf7m-Qz3p-Wn8x'
const HANDED_OVER = { person: SAM, temporary_password: TEMPORARY }
const WRONG = { detail: 'Check the fields.', errors: { your_password: 'Wrong password.' } }

const refusal = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const nothing = () => new Response(null, { status: 204 })
const button = (name: string) => screen.getByRole('button', { name })
const yourPassword = () => screen.getByLabelText('Your password *')
const UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment."

/** Whether closing the tab, reloading or leaving the app would be asked about first. */
function asksBeforeLeaving(): boolean {
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented
}

/** An answer that comes when the test says so. */
function slowAnswer() {
  let finish: (answer: unknown) => void = () => {}
  const reply = vi.fn(() => new Promise((resolve) => (finish = resolve)))
  return { reply, finish: (answer: unknown) => finish(answer) }
}

async function fillInNewPassword() {
  await userEvent.click(button('Change password for Mia Chen'))
  await userEvent.type(screen.getByLabelText('Current password *'), MY_PASSWORD)
  await userEvent.type(screen.getByLabelText('New password *'), 'a much better one')
  await userEvent.type(screen.getByLabelText('New password again *'), 'a much better one')
}

async function fillInNewPerson() {
  await userEvent.click(button('Add person'))
  await userEvent.type(screen.getByLabelText('Name *'), 'Sam Ortiz')
  await userEvent.type(screen.getByLabelText('Email *'), 'sam@example.com')
  await userEvent.type(yourPassword(), MY_PASSWORD)
}

/** Opens a form that asks only for your own password, or needs nothing else changed. */
async function confirmWith(opener: string) {
  await userEvent.click(button(opener))
  await userEvent.type(yourPassword(), MY_PASSWORD)
}

async function showPeople(replies: Record<string, unknown> = {}, me = MANAGER) {
  const fetchMock = mockApi({ 'GET /people': [NAMELESS, MANAGER, SAM], ...replies })
  const result = renderWithProviders(<People />, { path: '/people', route: '/people', me })
  await screen.findByRole('table', { name: 'People' })
  return { ...result, fetchMock }
}

function rowOf(text: string): HTMLElement {
  return screen.getAllByRole('row').find((row) => row.textContent?.includes(text))!
}

/** Everything the app keeps that outlives a dialog. */
function kept(queryClient: QueryClient): string {
  return JSON.stringify([
    queryClient.getQueriesData({}),
    queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state),
    { ...localStorage },
    { ...sessionStorage },
    document.body.innerHTML,
  ])
}

beforeEach(() => void toast.dismiss())
afterEach(() => vi.unstubAllGlobals())

describe('who sees it', () => {
  test('a rep is told it is for managers, and nothing is asked of the server', () => {
    const fetchMock = mockApi({})
    renderWithProviders(<People />, { path: '/people', route: '/people', me: REP })
    expect(screen.getByText(MANAGERS_ONLY)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'People' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add person' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  /** A manager on the page, who can be made a rep. */
  async function openAsManager(replies: Record<string, unknown> = {}) {
    let me = MANAGER
    const people = vi.fn(() => [MANAGER, SAM])
    mockApi({ 'GET /me': () => me, 'GET /people': people, ...replies })
    const { queryClient } = renderWithProviders(
      <MeGate>
        <People />
      </MeGate>,
    )
    await screen.findByRole('table', { name: 'People' })
    async function becomeRep() {
      me = REP
      await arrive(queryClient, ME_KEY, REP)
    }
    return { queryClient, people, becomeRep }
  }

  test('a manager made a rep while on the page stops seeing it and asking for it', async () => {
    const { queryClient, people, becomeRep } = await openAsManager()
    await userEvent.click(button('Edit Sam Ortiz'))
    await becomeRep()
    expect(screen.getByText(MANAGERS_ONLY)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    people.mockClear()
    await act(() => queryClient.invalidateQueries())
    expect(people).not.toHaveBeenCalled()
  })

  test('even then, a temporary password stays until Done', async () => {
    const { becomeRep } = await openAsManager({ 'POST /people/2/reset': HANDED_OVER })
    await userEvent.click(button('Reset password for Sam Ortiz'))
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.click(button('Reset password'))
    await screen.findByText(TEMPORARY)
    await becomeRep()
    expect(screen.getByText(MANAGERS_ONLY)).toBeInTheDocument()
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    await userEvent.click(button('Done'))
    expect(screen.queryByText(TEMPORARY)).not.toBeInTheDocument()
  })
})

describe('the table', () => {
  test('lists everyone in the order the server gives, with who still has to sign in', async () => {
    await showPeople()
    const table = screen.getByRole('table', { name: 'People' })
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((heading) => heading.textContent),
    ).toEqual(['Name', 'Email', 'Role', 'Actions'])
    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .slice(0, 3)
          .map((cell) => cell.textContent),
      )
    expect(cells).toEqual([
      ['ana@example.com', 'ana@example.com', 'Sales rep'],
      ['Mia Chen You', 'mia@example.com', 'Manager'],
      ["Sam Ortiz Hasn't signed in yet", 'sam@example.com', 'Sales rep'],
    ])
  })

  test('your own row has Change password, and no Reset or Remove', async () => {
    await showPeople()
    const names = (text: string) =>
      within(rowOf(text))
        .getAllByRole('button')
        .map((action) => [action.textContent, action.getAttribute('aria-label')])
    expect(names('mia@example.com')).toEqual([
      ['Edit', 'Edit Mia Chen'],
      ['Change password', 'Change password for Mia Chen'],
    ])
    expect(names('sam@example.com')).toEqual([
      ['Edit', 'Edit Sam Ortiz'],
      ['Reset password', 'Reset password for Sam Ortiz'],
      ['Remove', 'Remove Sam Ortiz'],
    ])
    expect(names('ana@example.com')[0]).toEqual(['Edit', 'Edit ana@example.com'])
  })

  test('shows loading, then why it could not load', async () => {
    mockApi({ 'GET /people': refusal(403, { detail: 'Only a manager can do this.' }) })
    renderWithProviders(<People />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByRole('alert')).toHaveTextContent('Only a manager can do this.')
  })
})

describe('adding someone', () => {
  async function add() {
    await fillInNewPerson()
    await userEvent.click(button('Save'))
  }

  test('shows their password until Done, whatever changes behind it, then keeps none', async () => {
    let people = [MANAGER]
    const { queryClient } = await showPeople({
      'GET /people': () => people,
      'POST /people': () => {
        people = [MANAGER, SAM]
        return HANDED_OVER
      },
    })
    await add()
    const dialog = await screen.findByRole('dialog', { name: 'Temporary password' })
    expect(within(dialog).getByText(TEMPORARY)).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Add person' })).not.toBeInTheDocument()
    await screen.findByText('sam@example.com')

    await arrive(queryClient, ['people'], [MANAGER])
    expect(screen.getByText(TEMPORARY)).toBeInTheDocument()
    await userEvent.click(button('Done'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(kept(queryClient)).not.toContain(TEMPORARY)
    expect(kept(queryClient)).not.toContain(MY_PASSWORD)
    await waitFor(() => expect(button('Add person')).toHaveFocus())
  })

  test('their password shows at once, before the list has been read again', async () => {
    let isAdded = false
    await showPeople({
      'GET /people': () => (isAdded ? new Promise(() => {}) : [MANAGER]),
      'POST /people': () => {
        isAdded = true
        return HANDED_OVER
      },
    })
    await add()
    expect(await screen.findByText(TEMPORARY)).toBeInTheDocument()
  })
})

test('a slow refresh after one form never closes the next', async () => {
  let finish: (people: Person[]) => void = () => {}
  let isReset = false
  await showPeople({
    'GET /people': () =>
      isReset ? new Promise<Person[]>((resolve) => (finish = resolve)) : [MANAGER, SAM],
    'POST /people/2/reset': () => {
      isReset = true
      return HANDED_OVER
    },
  })
  await userEvent.click(button('Reset password for Sam Ortiz'))
  await userEvent.type(yourPassword(), MY_PASSWORD)
  await userEvent.click(button('Reset password'))
  await userEvent.click(await screen.findByRole('button', { name: 'Done' }))
  await userEvent.click(button('Edit Sam Ortiz'))
  finish([MANAGER, { ...SAM, name: 'Sam Reyes' }])
  expect(await screen.findByText('Sam Reyes')).toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Edit person' })).toBeInTheDocument()
  expect(screen.getByLabelText('Name *')).toHaveValue('Sam Ortiz')
})

describe('changing someone', () => {
  test('an edit shows in the table, and focus goes back to its button', async () => {
    let sam = SAM
    await showPeople({
      'GET /people': () => [MANAGER, sam],
      'PATCH /people/2': () => (sam = { ...SAM, name: 'Sam Reyes' }),
    })
    await userEvent.click(button('Edit Sam Ortiz'))
    await userEvent.clear(screen.getByLabelText('Name *'))
    await userEvent.type(screen.getByLabelText('Name *'), 'Sam Reyes')
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.click(button('Save'))
    await waitFor(() => expect(button('Edit Sam Reyes')).toHaveFocus())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('Reset password asks first, then hands over a new one', async () => {
    const reset = vi.fn(() => HANDED_OVER)
    const { queryClient } = await showPeople({ 'POST /people/2/reset': reset })
    await userEvent.click(button('Reset password for Sam Ortiz'))
    expect(
      screen.getByRole('dialog', { name: "Reset Sam Ortiz's password?" }),
    ).toHaveAccessibleDescription(/signed out everywhere/)
    expect(reset).not.toHaveBeenCalled()
    await waitFor(() => expect(yourPassword()).toHaveFocus())
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.click(button('Reset password'))
    expect(await screen.findByText(TEMPORARY)).toBeInTheDocument()
    expect(reset).toHaveBeenCalledExactlyOnceWith({ your_password: MY_PASSWORD })
    await userEvent.click(button('Done'))
    expect(kept(queryClient)).not.toContain(TEMPORARY)
    expect(kept(queryClient)).not.toContain(MY_PASSWORD)
    await waitFor(() => expect(button('Reset password for Sam Ortiz')).toHaveFocus())
  })

  test('Remove asks first, and focus has somewhere to go once the row has gone', async () => {
    let people = [MANAGER, SAM]
    const remove = vi.fn(() => {
      people = [MANAGER]
      return nothing()
    })
    const { queryClient } = await showPeople({
      'GET /people': () => people,
      'POST /people/2/remove': remove,
    })
    await userEvent.click(button('Remove Sam Ortiz'))
    expect(screen.getByRole('dialog', { name: 'Remove Sam Ortiz?' })).toBeInTheDocument()
    expect(
      screen.getByText("Sam Ortiz won't be able to sign in. The records they worked on stay."),
    ).toBeInTheDocument()
    expect(button('Remove')).toHaveAttribute('data-variant', 'destructive')
    expect(remove).not.toHaveBeenCalled()

    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.click(button('Remove'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(remove).toHaveBeenCalledExactlyOnceWith({ your_password: MY_PASSWORD })
    expect(screen.queryByText('sam@example.com')).not.toBeInTheDocument()
    expect(kept(queryClient)).not.toContain(MY_PASSWORD)
    await waitFor(() => expect(button('Add person')).toHaveFocus())
  })

  test.each([
    ['Edit Sam Ortiz', 'Save', 'PATCH /people/2'],
    ['Reset password for Sam Ortiz', 'Reset password', 'POST /people/2/reset'],
    ['Remove Sam Ortiz', 'Remove', 'POST /people/2/remove'],
  ])('%s: a wrong password shows, and is gone the next time', async (opener, submit, route) => {
    await showPeople({ [route]: () => refusal(422, WRONG) })
    await userEvent.click(button(opener))
    expect(yourPassword()).toHaveValue('')
    expect(yourPassword()).toHaveAccessibleDescription("To make sure it's you.")
    await userEvent.type(yourPassword(), 'wrong')
    await userEvent.click(button(submit))
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument()
    expect(yourPassword()).toHaveAccessibleDescription("To make sure it's you. Wrong password.")

    await userEvent.click(button('Cancel'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(button(opener)).toHaveFocus())
    await userEvent.click(button(opener))
    expect(yourPassword()).toHaveValue('')
    expect(screen.queryByText('Wrong password.')).not.toBeInTheDocument()
  })

  test.each([
    ['Reset password for Sam Ortiz', 'Reset password', 'Resetting…', 'POST /people/2/reset'],
    ['Remove Sam Ortiz', 'Remove', 'Removing…', 'POST /people/2/remove'],
  ])('%s cannot be sent twice', async (opener, submit, saving, route) => {
    const sent = vi.fn(() => new Promise(() => {}))
    await showPeople({ [route]: sent })
    await userEvent.click(button(opener))
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.dblClick(button(submit))
    expect(await screen.findByRole('button', { name: saving })).toBeDisabled()
    expect(button('Cancel')).toBeDisabled()
    await userEvent.type(yourPassword(), '{Enter}{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(sent).toHaveBeenCalledOnce()
  })

  test('someone a teammate has just removed: the dialog says so and stays', async () => {
    await showPeople({
      'POST /people/2/reset': refusal(404, { detail: 'Person not found' }),
    })
    await userEvent.click(button('Reset password for Sam Ortiz'))
    await userEvent.type(yourPassword(), MY_PASSWORD)
    await userEvent.click(button('Reset password'))
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      'Person not found',
    )
  })
})

describe('leaving the page', () => {
  const GIVES_PASSWORD: [string, () => Promise<void>, string, string][] = [
    ['adding', fillInNewPerson, 'Save', 'POST /people'],
    [
      'resetting',
      () => confirmWith('Reset password for Sam Ortiz'),
      'Reset password',
      'POST /people/2/reset',
    ],
  ]
  const GIVES_NONE: [string, () => Promise<void>, string, string][] = [
    ['editing', () => confirmWith('Edit Sam Ortiz'), 'Save', 'PATCH /people/2'],
    ['removing', () => confirmWith('Remove Sam Ortiz'), 'Remove', 'POST /people/2/remove'],
    ['changing your own password', fillInNewPassword, 'Save', 'POST /me/password'],
  ]

  test.each(GIVES_PASSWORD)(
    'while %s, Back never loses the password, however often it is pressed',
    async (_doing, fillIn, submit, route) => {
      const { reply, finish } = slowAnswer()
      const { router } = await showPeople({ [route]: reply })
      const address = () => router.state.location.pathname
      await fillIn()
      expect(asksBeforeLeaving()).toBe(false)
      await userEvent.click(button(submit))
      await waitFor(() => expect(reply).toHaveBeenCalledOnce())
      await act(() => router.navigate('/deals'))
      expect(address()).toBe('/people')
      expect(asksBeforeLeaving()).toBe(true)

      // Pressed all through the change from the form to the password.
      finish(HANDED_OVER)
      let pressesAfter = 0
      while (pressesAfter < 10) {
        if (screen.queryByText(TEMPORARY)) pressesAfter += 1
        await router.navigate('/deals')
        expect(address()).toBe('/people')
        expect(asksBeforeLeaving()).toBe(true)
        await new Promise((resolve) => setTimeout(resolve))
      }
      expect(screen.getByText(TEMPORARY)).toBeInTheDocument()

      await userEvent.click(button('Done'))
      expect(asksBeforeLeaving()).toBe(false)
      await act(() => router.navigate('/deals'))
      expect(address()).toBe('/deals')
    },
  )

  test.each(GIVES_NONE)(
    'while %s, Back waits for the answer, and closing the tab is not asked about',
    async (_doing, fillIn, submit, route) => {
      const { reply, finish } = slowAnswer()
      const { router } = await showPeople({ [route]: reply })
      await fillIn()
      await userEvent.click(button(submit))
      await waitFor(() => expect(reply).toHaveBeenCalledOnce())
      await act(() => router.navigate('/deals'))
      expect(router.state.location.pathname).toBe('/people')
      expect(asksBeforeLeaving()).toBe(false)

      finish(nothing())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      await act(() => router.navigate('/deals'))
      expect(router.state.location.pathname).toBe('/deals')
    },
  )

  test('Back is held from the moment Save is pressed, before anything else can happen', async () => {
    const { reply } = slowAnswer()
    const { router } = await showPeople({ 'POST /people/2/reset': reply })
    await confirmWith('Reset password for Sam Ortiz')
    const submit = button('Reset password')
    // Inside act, React would finish everything before the press returned, as a browser doesn't.
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
    await new Promise<void>((done) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => {
        void router.navigate('/deals')
        port1.close()
        done()
      }
      submit.click()
      // Queued during the press, so nothing comes between the two.
      port2.postMessage('Back')
    })
    await new Promise((resolve) => setTimeout(resolve, 20)) // long enough for the page to change
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    expect(reply).toHaveBeenCalledOnce()
    expect(router.state.location.pathname).toBe('/people')
  })

  test('once a save has been refused, the page can be left again', async () => {
    const { router } = await showPeople({
      'POST /people/2/reset': refusal(503, { detail: UNREACHABLE }),
    })
    await confirmWith('Reset password for Sam Ortiz')
    await userEvent.click(button('Reset password'))
    await within(screen.getByRole('dialog')).findByRole('alert')
    expect(asksBeforeLeaving()).toBe(false)
    await act(() => router.navigate('/deals'))
    expect(router.state.location.pathname).toBe('/deals')
  })
})

test('an error that a second try put right is gone, and other messages stay', async () => {
  const answers = [refusal(503, { detail: UNREACHABLE }), HANDED_OVER]
  await showPeople({ 'POST /people/2/reset': () => answers.shift() })
  toast('Something else', { duration: Infinity })
  await confirmWith('Reset password for Sam Ortiz')
  await userEvent.click(button('Reset password'))
  await within(screen.getByRole('dialog')).findByRole('alert')
  expect(await screen.findAllByText(UNREACHABLE)).toHaveLength(2) // in the dialog, and the toast
  await userEvent.click(button('Reset password'))
  expect(await screen.findByText(TEMPORARY)).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText(UNREACHABLE)).not.toBeInTheDocument())
  expect(screen.getByText('Something else')).toBeInTheDocument()
})

describe('your own password', () => {
  test('the browser is asked not to fill in a saved one', async () => {
    await showPeople()
    await userEvent.click(button('Change password for Mia Chen'))
    for (const label of ['Current password *', 'New password *', 'New password again *'])
      expect(screen.getByLabelText(label)).toHaveAttribute('autocomplete', 'new-password')
  })

  test('cannot be sent twice, or closed while it is being saved', async () => {
    const { reply, finish } = slowAnswer()
    await showPeople({ 'POST /me/password': reply })
    await fillInNewPassword()
    await userEvent.dblClick(button('Save'))
    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled()
    expect(button('Cancel')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('New password again *'), '{Enter}{Escape}')
    expect(screen.getByRole('dialog', { name: 'Change password' })).toBeInTheDocument()
    expect(reply).toHaveBeenCalledOnce()
    finish(nothing())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(reply).toHaveBeenCalledOnce()
  })

  test('changes with the current one and the new one twice, and says what it did', async () => {
    const changed = vi.fn(nothing)
    const { queryClient } = await showPeople({ 'POST /me/password': changed })
    await fillInNewPassword()
    expect(screen.queryByLabelText('Your password *')).not.toBeInTheDocument()
    await userEvent.click(button('Save'))
    expect(
      await screen.findByText('Password changed. Your other devices are signed out.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      current_password: MY_PASSWORD,
      password: 'a much better one',
    })
    expect(kept(queryClient)).not.toContain(MY_PASSWORD)
    expect(kept(queryClient)).not.toContain('a much better one')
    await waitFor(() => expect(button('Change password for Mia Chen')).toHaveFocus())
  })

  test('a refusal shows under its field, and everything is empty the next time', async () => {
    await showPeople({
      'POST /me/password': refusal(422, {
        detail: 'Check the fields.',
        errors: { current_password: 'Wrong password.' },
      }),
    })
    await fillInNewPassword()
    await userEvent.click(button('Save'))
    expect(await screen.findByText('Wrong password.')).toBeInTheDocument()
    expect(screen.getByLabelText('New password *')).toHaveValue('a much better one')
    await userEvent.click(button('Cancel'))
    await userEvent.click(button('Change password for Mia Chen'))
    for (const label of ['Current password *', 'New password *', 'New password again *'])
      expect(screen.getByLabelText(label)).toHaveValue('')
  })
})
