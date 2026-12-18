import { useState } from 'react'
import { Link } from 'react-router'
import { useMarkDone, type Activity } from '@/crm/api'
import { Panel } from '@/components/PageHeader'
import { Checkbox } from '@/components/ui/checkbox'
import { describeDue } from '@/lib/format'
import { cn } from '@/lib/utils'

// How many of each group show before "Show N more".
const SHOWN_AT_FIRST = 4

/** The contact or deal an activity is about, as a link. */
export function RecordLink({ activity }: { activity: Activity }) {
  if (activity.deal_id) {
    return (
      <Link
        to={`/deals/${activity.deal_id}`}
        className="block w-fit text-xs text-info-text hover:underline"
      >
        {activity.deal_name}
      </Link>
    )
  }
  return (
    <Link
      to={`/contacts/${activity.contact_id}`}
      className="block w-fit text-xs text-info-text hover:underline"
    >
      {activity.contact_name}
      {activity.organization_name && ` · ${activity.organization_name}`}
    </Link>
  )
}

function FollowUpRow({ activity, overdue }: { activity: Activity; overdue: boolean }) {
  const markDone = useMarkDone()
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-xl px-3 py-2.5',
        overdue ? 'bg-alert-tint' : 'bg-page',
      )}
      data-testid="follow-up"
    >
      <Checkbox
        className="size-[18px] rounded-[6px] border-[1.5px] border-subtle bg-panel shadow-none"
        aria-label={`Done: ${activity.description}`}
        onCheckedChange={() => markDone.mutate(activity.id)}
      />
      <div className="min-w-0">
        <p className="truncate leading-tight font-medium">{activity.description}</p>
        <RecordLink activity={activity} />
      </div>
      <span
        className={cn(
          'ml-auto text-xs font-semibold whitespace-nowrap',
          overdue && 'text-alert-text',
        )}
      >
        {describeDue(activity.follow_up_date ?? '')}
      </span>
    </li>
  )
}

function Group({ title, items, overdue }: { title: string; items: Activity[]; overdue: boolean }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, SHOWN_AT_FIRST)
  const hidden = items.length - shown.length
  return (
    <section aria-label={title} className="mt-3.5 first:mt-0">
      <h3 className={cn('mb-2 text-xs font-semibold', overdue && 'text-alert-text')}>
        {title} · {items.length}
      </h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-text">
          {overdue ? 'Nothing overdue.' : 'Nothing due in the next 14 days.'}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((activity) => (
            <FollowUpRow key={activity.id} activity={activity} overdue={overdue} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="py-1.5 pl-[42px] text-xs font-medium text-muted-text hover:text-ink"
        >
          Show {hidden} more {overdue ? 'overdue' : 'upcoming'}
        </button>
      )}
    </section>
  )
}

export function FollowUps({ overdue, upcoming }: { overdue: Activity[]; upcoming: Activity[] }) {
  return (
    <Panel title="Follow-ups" subtitle="Tick one off when it's done">
      <Group title="Overdue" items={overdue} overdue />
      <Group title="Upcoming" items={upcoming} overdue={false} />
    </Panel>
  )
}
