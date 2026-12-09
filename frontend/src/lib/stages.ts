import type { Stage } from '@/api'

export type StageStyle = {
  key: Stage
  label: string
  /** Fill for badges, column headers, funnel bars and chart marks. */
  color: string
  /** Text on the fill. */
  ink: string
  /** Small text in the stage's color on white, dark enough to read. */
  text: string
}

// The four open stages take Sea Green, Marigold, Coral and Cerulean in order. Won is
// Midnight and Lost is Sea Mist, so Raspberry stays for late and overdue only (Concern 8).
export const STAGES: StageStyle[] = [
  { key: 'new', label: 'New', color: '#06D6A0', ink: '#073B4C', text: '#047A5C' },
  { key: 'qualified', label: 'Qualified', color: '#FFC145', ink: '#073B4C', text: '#8A5D00' },
  { key: 'proposal', label: 'Proposal', color: '#F78C6B', ink: '#073B4C', text: '#A8411F' },
  { key: 'negotiation', label: 'Negotiation', color: '#118AB2', ink: '#FFFFFF', text: '#0B7FA5' },
  { key: 'won', label: 'Won', color: '#073B4C', ink: '#FFFFFF', text: '#073B4C' },
  { key: 'lost', label: 'Lost', color: '#CDD8DB', ink: '#073B4C', text: '#4E6973' },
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
