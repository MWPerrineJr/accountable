import type { Stage } from '@/crm/api'

export type StageStyle = {
  key: Stage
  label: string
  /** Fill for badges, column headers, funnel bars and chart marks. */
  color: string
  /** Text on the fill. */
  ink: string
  /** Small text in the stage's color, dark enough to read on light mode's white and light
   * enough on dark mode's black. */
  text: string
}

/** A color token as a CSS value, so it follows light and dark mode. */
const token = (name: string) => `var(--color-${name})`

// The four open stages take Sea Green, Marigold, Coral and Cerulean in order. Won is the
// Ink token (Midnight, or Sea Mist in dark mode) and Lost the Lost token, so Raspberry stays
// for late and overdue only (Concern 8).
export const STAGES: StageStyle[] = [
  {
    key: 'new',
    label: 'New',
    color: token('sea-green'),
    ink: token('on-bright'),
    text: token('green-text'),
  },
  {
    key: 'qualified',
    label: 'Qualified',
    color: token('marigold'),
    ink: token('on-bright'),
    text: token('qualified-text'),
  },
  {
    key: 'proposal',
    label: 'Proposal',
    color: token('coral'),
    ink: token('on-bright'),
    text: token('proposal-text'),
  },
  {
    key: 'negotiation',
    label: 'Negotiation',
    color: token('cerulean'),
    // White on Cerulean in both modes, as the brand pairs them (Concern 7).
    ink: '#FFFFFF',
    text: token('info-text'),
  },
  { key: 'won', label: 'Won', color: token('ink'), ink: token('on-ink'), text: token('ink') },
  {
    key: 'lost',
    label: 'Lost',
    color: token('lost'),
    ink: token('ink'),
    text: token('muted-text'),
  },
]

export const OPEN_STAGES: Stage[] = ['new', 'qualified', 'proposal', 'negotiation']
export const CLOSED_STAGES: Stage[] = ['won', 'lost']

// The backend owns these rules. The board uses the defaults only to show a drop at once.
export const DEFAULT_PROBABILITY: Record<Stage, number> = {
  new: 10,
  qualified: 25,
  proposal: 50,
  negotiation: 75,
  won: 100,
  lost: 0,
}

const BY_KEY = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<Stage, StageStyle>

export function stageStyle(stage: Stage): StageStyle {
  return BY_KEY[stage]
}

export function stageLabel(stage: Stage): string {
  return BY_KEY[stage].label
}

export function isOpen(stage: Stage): boolean {
  return OPEN_STAGES.includes(stage)
}
