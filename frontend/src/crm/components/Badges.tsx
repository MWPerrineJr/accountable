import type { ContactStatus, Stage } from '@/crm/api'
import { stageStyle } from '@/crm/lib/stages'
import { cn } from '@/lib/utils'

const pill =
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap'

/** A pill in the stage's color with the text color the brand gives that color. */
export function StageBadge({ stage }: { stage: Stage }) {
  const style = stageStyle(stage)
  return (
    <span className={pill} style={{ background: style.color, color: style.ink }}>
      {style.label}
    </span>
  )
}

const STATUS: Record<ContactStatus, { label: string; className: string }> = {
  lead: { label: 'Lead', className: 'bg-page text-muted-text' },
  qualified: { label: 'Qualified', className: 'bg-marigold/30 text-qualified-on-tint' },
  customer: { label: 'Customer', className: 'bg-sea-green/20 text-green-text' },
}

export function StatusBadge({ status }: { status: ContactStatus }) {
  return <span className={cn(pill, STATUS[status].className)}>{STATUS[status].label}</span>
}

export const STATUS_LABELS: Record<ContactStatus, string> = {
  lead: 'Lead',
  qualified: 'Qualified',
  customer: 'Customer',
}

/** The small Raspberry "Late" badge for an open deal past its close date. */
export function LateBadge() {
  return <span className={cn(pill, 'rounded-md bg-alert-badge px-2 text-white')}>Late</span>
}
