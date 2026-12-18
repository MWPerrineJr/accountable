import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Deal } from '@/crm/api'
import { STAGES } from '@/crm/lib/stages'
import { arrive, mockApi, renderWithProviders } from '@/test/render'
import Pipeline from './Pipeline'

// jsdom has no layout, so the board gets a fixed one: six 150 px columns, 160 px apart, with
// 60 px cards stacked 70 px apart from y = 100. It all fits jsdom's 1024 × 768 window.
const COLUMN_WIDTH = 150
const COLUMN_STEP = 160
const COLUMN_HEIGHT = 600
const CARD_TOP = 100
const CARD_HEIGHT = 60
const CARD_STEP = 70
const ACTIVATION_NUDGE = 20

function rect(left: number, top: number, width: number, height: number): DOMRect {
  const box = { x: left, y: top, left, top, width, height, right: left + width }
  return { ...box, bottom: top + height, toJSON: () => box } as DOMRect
}

function columnLeft(element: Element): number {
  const stage = element.closest('section')?.getAttribute('data-testid')?.replace('column-', '')
  return STAGES.findIndex((s) => s.key === stage) * COLUMN_STEP
}

function layout(element: Element): DOMRect {
  if (element.closest('.hidden')) return rect(0, 0, 0, 0)
  if (element.matches('section[data-testid^="column-"]'))
    return rect(columnLeft(element), 0, COLUMN_WIDTH, COLUMN_HEIGHT)
  if (element.matches('[data-deal-id]')) {
    const cards = [...element.closest('section')!.querySelectorAll('[data-deal-id]')].filter(
      (card) => !card.closest('.hidden'),
    )
    const top = CARD_TOP + cards.indexOf(element) * CARD_STEP
    return rect(columnLeft(element), top, COLUMN_WIDTH, CARD_HEIGHT)
  }
  // The drag overlay is placed with a fixed position, so it's where its style says.
  const overlay = element.closest<HTMLElement>('[style*="position: fixed"]')
  if (overlay) {
    const { left, top, width, height } = overlay.style
    return rect(parseFloat(left), parseFloat(top), parseFloat(width), parseFloat(height))
  }
  return rect(0, 0, 0, 0)
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return layout(this)
  })
})

afterEach(() => {
  // Ends any drag a failed test left behind, so its listeners can't act in the next test.
  fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function makeDeal(extra: Partial<Deal> = {}): Deal {
  return {
    id: 1,
    name: 'Alpha rollout',
    organization_id: 7,
    organization_name: 'Northwind Ltd',
    contact_id: 3,
    contact_name: 'Ann Lee',
    stage: 'new',
    furthest_stage: 'new',
    value_usd: 10000,
    term_months: 12,
    tcv: 10000,
    probability: 10,
    close_date: '2099-02-01',
    position: 0,
    created_at: '2026-11-01T09:00:00',
    updated_at: '2026-11-02T09:00:00Z',
    late: false,
    on_board: true,
    ...extra,
  }
}

const DEALS = [
  makeDeal(),
  makeDeal({ id: 2, name: 'Beta upgrade', value_usd: 20000, position: 1, late: true }),
  makeDeal({
    id: 3,
    name: 'Gamma pilot',
    stage: 'qualified',
    furthest_stage: 'qualified',
    value_usd: 40000,
    probability: 25,
  }),
  makeDeal({ id: 4, name: 'Delta renewal', stage: 'won', value_usd: 80000, probability: 100 }),
  makeDeal({
    id: 5,
    name: 'Old win',
    stage: 'won',
    value_usd: 5000,
    probability: 100,
    on_board: false,
  }),
]

type Move = { stage: string; index: number }

/**
 * Renders the board. Each move's save is recorded, then held until `finishSave` is called, so
 * a test can look at the board before the save finishes. With `saveFails`, the save answers 404.
 */
function showBoard({ saveFails = false } = {}) {
  const moves: Move[] = []
  const save = saveFails ? {} : { 'POST /deals/1/move': null, 'POST /deals/3/move': null }
  const answer = mockApi({
    'GET /deals': DEALS,
    'GET /organizations': [],
    'GET /contacts': [],
    ...save,
  })
  let finishSave = () => {}
  const saved = new Promise<void>((resolve) => {
    finishSave = resolve
  })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') {
      moves.push(JSON.parse(String(init.body)) as Move)
      await saved
    }
    return answer(input, init)
  })
  const { queryClient } = renderWithProviders(<Pipeline />, {
    path: '/pipeline',
    route: '/pipeline',
  })
  return { moves, finishSave, queryClient }
}

function card(name: string): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${name},`) })
}

function count(stage: string): string | null {
  return screen.getByTestId(`column-${stage}-count`).textContent
}

function cardsIn(stage: string): (string | undefined)[] {
  return within(screen.getByTestId(`column-${stage}`))
    .getAllByTestId('deal-card')
    .map((c) => c.dataset.dealId)
}

/** Picks a card up at its middle and moves it far enough to start the drag. */
function pickUp(element: HTMLElement) {
  const box = layout(element)
  const x = box.left + box.width / 2
  const y = box.top + box.height / 2
  fireEvent.pointerDown(element, { isPrimary: true, button: 0, clientX: x, clientY: y })
  fireEvent.pointerMove(element, { isPrimary: true, clientX: x, clientY: y + ACTIVATION_NUDGE })
}

// Once picked up, the card's node is replaced, so the rest of the drag goes to the document,
// where dnd-kit listens. It takes two steps: dnd-kit works out what's under the pointer after
// the first.
function moveTo(x: number, y: number) {
  fireEvent.pointerMove(document, { isPrimary: true, clientX: x, clientY: y - 1 })
  fireEvent.pointerMove(document, { isPrimary: true, clientX: x, clientY: y })
}

function release(x: number, y: number) {
  fireEvent.pointerUp(document, { isPrimary: true, clientX: x, clientY: y })
}

function columnMiddle(stage: string): number {
  return STAGES.findIndex((s) => s.key === stage) * COLUMN_STEP + COLUMN_WIDTH / 2
}

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 20))
}

describe('Pipeline', () => {
  test('shows loading, then a column per stage with its deals and totals', async () => {
    showBoard()
    expect(screen.getByRole('status')).toHaveTextContent('Loading…')
    expect(await screen.findByText('3 open deals')).toBeInTheDocument()
    expect(screen.getByTestId('board-open-value')).toHaveTextContent('$70,000')
    // 10% of 30,000 plus 25% of 40,000.
    expect(screen.getByTestId('board-expected')).toHaveTextContent('$13,000')
    for (const stage of STAGES)
      expect(screen.getByRole('region', { name: stage.label })).toBeInTheDocument()
    expect(cardsIn('new')).toEqual(['1', '2'])
    expect(count('qualified')).toBe('1')
    expect(count('proposal')).toBe('0')
    // Won only shows the deals still on the board.
    expect(count('won')).toBe('1')
    expect(screen.queryByText('Old win')).not.toBeInTheDocument()
    expect(within(card('Beta upgrade')).getByText('Late')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Won' })).getByRole('link', {
        name: 'View all in Deals',
      }),
    ).toHaveAttribute('href', '/deals?stage=won')
  })

  test('a failed load shows the error', async () => {
    mockApi({})
    renderWithProviders(<Pipeline />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found')
  })

  test("a column's Add deal opens the form with its stage chosen", async () => {
    const user = userEvent.setup()
    showBoard()
    const qualified = await screen.findByRole('region', { name: 'Qualified' })
    await user.click(within(qualified).getByRole('button', { name: 'Add deal' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add deal' })
    expect(within(dialog).getByRole('combobox', { name: /Stage/ })).toHaveTextContent('Qualified')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  test('dropping a card on another column moves it there before the save finishes', async () => {
    const { moves, finishSave } = showBoard()
    await screen.findByText('3 open deals')
    pickUp(card('Alpha rollout'))
    moveTo(columnMiddle('proposal'), 500)
    expect(screen.getByTestId('column-proposal')).toContainElement(screen.getByTestId('drop-line'))
    release(columnMiddle('proposal'), 500)

    await waitFor(() => expect(cardsIn('proposal')).toEqual(['1']))
    expect(cardsIn('new')).toEqual(['2'])
    // Proposal's default probability is 50%: 10% of 20,000 + 25% of 40,000 + 50% of 10,000.
    expect(screen.getByTestId('board-expected')).toHaveTextContent('$17,000')
    expect(screen.queryByTestId('drop-line')).not.toBeInTheDocument()
    expect(moves).toEqual([{ stage: 'proposal', index: 0 }])
    finishSave()
  })

  test('dropping on the lower half of a card puts it after that card', async () => {
    const { moves, finishSave } = showBoard()
    await screen.findByText('3 open deals')
    // Gamma is picked up at y = 130. Beta, second in New, has its middle at y = 200, so
    // moving the pointer to 215 puts Gamma's middle below Beta's.
    pickUp(card('Gamma pilot'))
    moveTo(columnMiddle('new'), 215)
    release(columnMiddle('new'), 215)
    await waitFor(() => expect(cardsIn('new')).toEqual(['1', '2', '3']))
    expect(moves).toEqual([{ stage: 'new', index: 2 }])
    finishSave()
  })

  test('dropping on the upper half of a card puts it before that card', async () => {
    const { moves, finishSave } = showBoard()
    await screen.findByText('3 open deals')
    pickUp(card('Gamma pilot'))
    moveTo(columnMiddle('new'), 180)
    release(columnMiddle('new'), 180)
    await waitFor(() => expect(cardsIn('new')).toEqual(['1', '3', '2']))
    expect(count('qualified')).toBe('0')
    expect(moves).toEqual([{ stage: 'new', index: 1 }])
    finishSave()
  })

  test('dropping a card back where it started saves nothing', async () => {
    const { moves } = showBoard()
    await screen.findByText('3 open deals')
    pickUp(card('Gamma pilot'))
    moveTo(columnMiddle('qualified'), 500)
    release(columnMiddle('qualified'), 500)
    await settle()
    expect(cardsIn('qualified')).toEqual(['3'])
    expect(moves).toEqual([])
  })

  test('dropping a card outside every column saves nothing', async () => {
    const { moves } = showBoard()
    await screen.findByText('3 open deals')
    pickUp(card('Gamma pilot'))
    moveTo(1010, 750)
    expect(screen.queryByTestId('drop-line')).not.toBeInTheDocument()
    release(1010, 750)
    await settle()
    expect(cardsIn('qualified')).toEqual(['3'])
    expect(moves).toEqual([])
  })

  test('Escape cancels a drag', async () => {
    const { moves } = showBoard()
    await screen.findByText('3 open deals')
    pickUp(card('Alpha rollout'))
    moveTo(columnMiddle('proposal'), 500)
    expect(screen.getByTestId('drop-line')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
    expect(screen.queryByTestId('drop-line')).not.toBeInTheDocument()
    await settle()
    expect(cardsIn('new')).toEqual(['1', '2'])
    expect(moves).toEqual([])
  })

  test.each(['drop', 'cancel'])(
    "a teammate's change waits for the %s, so the board holds still during a drag",
    async (ending) => {
      const { finishSave, queryClient } = showBoard()
      await screen.findByText('3 open deals')
      pickUp(card('Alpha rollout'))
      moveTo(columnMiddle('proposal'), 500)

      const added = makeDeal({ id: 9, name: 'Zeta', stage: 'qualified', position: 1 })
      await arrive(queryClient, ['deals'], [...DEALS, added])
      expect(cardsIn('qualified')).toEqual(['3'])
      expect(screen.getByTestId('drop-line')).toBeInTheDocument()

      if (ending === 'drop') release(columnMiddle('proposal'), 500)
      else fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })
      await waitFor(() => expect(cardsIn('qualified')).toEqual(['3', '9']))
      expect(cardsIn(ending === 'drop' ? 'proposal' : 'new')).toContain('1')
      finishSave()
    },
  )

  test('a move that fails to save puts the card back and says so', async () => {
    const { finishSave } = showBoard({ saveFails: true })
    await screen.findByText('3 open deals')
    pickUp(card('Alpha rollout'))
    moveTo(columnMiddle('proposal'), 500)
    release(columnMiddle('proposal'), 500)
    await waitFor(() => expect(cardsIn('proposal')).toEqual(['1']))
    finishSave()
    expect(
      await screen.findByText("Couldn't save the move, so the card is back where it was."),
    ).toBeInTheDocument()
    expect(count('proposal')).toBe('0')
    expect(cardsIn('new')).toEqual(['1', '2'])
  })
})
