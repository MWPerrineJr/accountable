import { screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
// Loaded before the test, so the test times the app starting rather than every page loading.
import './App'
import { MANAGER } from './test/render'

// What has to answer before a page opens.
const ANSWERS: Record<string, unknown> = { '/config.json': { local: true }, '/api/me': MANAGER }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test('mounts the app into #root', async () => {
  // The dashboard's data stays loading: this test is about the app starting at all.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const answer = ANSWERS[url]
      return answer ? Promise.resolve(new Response(JSON.stringify(answer))) : new Promise(() => {})
    }),
  )
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)

  await import('./main')

  expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument()
  expect(root).toContainElement(screen.getByRole('link', { name: 'Accountable' }))
})
