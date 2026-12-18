import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { WhoAndWhen } from '@/api'
import { WhoLine } from './WhoLine'

// Wednesday 9 December 2026, just after noon, local time.
const NOW = new Date(2026, 11, 9, 12, 0, 30)

/** A local time as the API sends it: in UTC, without saying so. */
function fromApi(...local: [number, number, number, number, number, number?]): string {
  return new Date(...local).toISOString().replace('Z', '')
}

const ADDED = fromApi(2026, 11, 3, 9, 0)

function lineFor(extra: Partial<WhoAndWhen> = {}): string | null {
  const record = {
    created_at: ADDED,
    created_by: 'Dana Lee',
    updated_at: fromApi(2026, 11, 9, 10, 0),
    updated_by: 'Sam Ortiz',
    ...extra,
  }
  return render(<WhoLine record={record} />).container.textContent
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe('WhoLine', () => {
  test('who added it and who last changed it', () => {
    expect(lineFor()).toBe('Added 3 Dec 2026 by Dana Lee · Last changed 2 hours ago by Sam Ortiz')
  })

  test('nothing about changes when there have been none', () => {
    expect(lineFor({ updated_at: ADDED, updated_by: 'Dana Lee' })).toBe(
      'Added 3 Dec 2026 by Dana Lee',
    )
  })

  test('without names when it isn’t known who it was', () => {
    const yesterday = fromApi(2026, 11, 8, 15, 0)
    expect(lineFor({ created_by: null, updated_by: null, updated_at: yesterday })).toBe(
      'Added 3 Dec 2026 · Last changed yesterday',
    )
  })

  test('an old record changed since names the person who changed it', () => {
    expect(lineFor({ created_by: null })).toBe(
      'Added 3 Dec 2026 · Last changed 2 hours ago by Sam Ortiz',
    )
  })

  test('a change from before yesterday has its date', () => {
    expect(lineFor({ updated_at: fromApi(2026, 11, 5, 15, 0) })).toBe(
      'Added 3 Dec 2026 by Dana Lee · Last changed 5 Dec 2026 by Sam Ortiz',
    )
  })

  test('a server clock ahead of the browser’s reads as just now, not as the future', () => {
    expect(lineFor({ updated_at: fromApi(2026, 11, 9, 12, 1, 20) })).toBe(
      'Added 3 Dec 2026 by Dana Lee · Last changed just now by Sam Ortiz',
    )
  })
})
