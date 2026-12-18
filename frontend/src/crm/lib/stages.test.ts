import { describe, expect, test } from 'vitest'
import { CLOSED_STAGES, isOpen, OPEN_STAGES, stageLabel, stageStyle, STAGES } from './stages'

describe('stages', () => {
  test('six stages in pipeline order', () => {
    expect(STAGES.map((s) => s.label)).toEqual([
      'New',
      'Qualified',
      'Proposal',
      'Negotiation',
      'Won',
      'Lost',
    ])
  })

  test('the style and label of a stage', () => {
    expect(stageStyle('negotiation')).toMatchObject({
      color: 'var(--color-cerulean)',
      ink: '#FFFFFF',
    })
    expect(stageStyle('won')).toMatchObject({
      color: 'var(--color-ink)',
      ink: 'var(--color-on-ink)',
    })
    expect(stageStyle('lost')).toMatchObject({
      color: 'var(--color-lost)',
      ink: 'var(--color-ink)',
    })
    expect(stageLabel('proposal')).toBe('Proposal')
  })

  test('open and closed', () => {
    for (const stage of OPEN_STAGES) expect(isOpen(stage)).toBe(true)
    for (const stage of CLOSED_STAGES) expect(isOpen(stage)).toBe(false)
  })
})
