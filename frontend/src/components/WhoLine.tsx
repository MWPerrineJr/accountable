import type { WhoAndWhen } from '@/api'
import { formatPast, formatUtcDate } from '@/lib/format'

/** Who it was, or nothing when that isn't known. */
function by(name: string | null): string {
  return name ? ` by ${name}` : ''
}

/** Who added a record and who last changed it, for the foot of its details (R37). */
export function WhoLine({ record }: { record: WhoAndWhen }) {
  const added = `Added ${formatUtcDate(record.created_at)}${by(record.created_by)}`
  const changed = `Last changed ${formatPast(record.updated_at)}${by(record.updated_by)}`
  const hasChanged = record.updated_at !== record.created_at
  return (
    <p className="mt-5 text-xs break-words text-muted-text">
      {hasChanged ? `${added} · ${changed}` : added}
    </p>
  )
}
