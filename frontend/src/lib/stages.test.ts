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
    expect(stageStyle('negotiation')).toMatchObject({ color: '#118AB2', ink: '#FFFFFF' })
    expect(stageStyle('won').color).toBe('#073B4C')
    expect(stageLabel('proposal')).toBe('Proposal')
  })

  test('open and closed', () => {
    for (const stage of OPEN_STAGES) expect(isOpen(stage)).toBe(true)
    for (const stage of CLOSED_STAGES) expect(isOpen(stage)).toBe(false)
  })
})
