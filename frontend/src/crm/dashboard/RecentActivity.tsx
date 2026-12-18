import type { Activity } from '@/crm/api'
import { Panel } from '@/components/PageHeader'
import { ACTIVITY_STYLE } from '@/crm/components/Timeline'
import { formatWhen } from '@/lib/format'
import { RecordLink } from './FollowUps'

/** The 10 newest activities as a timeline: a thin line with a dot per entry. */
export function RecentActivity({ activities }: { activities: Activity[] }) {
  return (
    <Panel title="Recent activity" subtitle="Newest first">
      {activities.length === 0 ? (
        <p className="text-muted-text">
          Nothing logged yet. Log a call, email or note on a contact or deal.
        </p>
      ) : (
        <ol className="relative pl-[22px] before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-0.5 before:rounded-sm before:bg-lines">
          {activities.map((activity) => {
            const style = ACTIVITY_STYLE[activity.type]
            return (
              <li
                key={activity.id}
                className="relative flex gap-3 pt-2 pb-2.5"
                data-testid="recent-activity"
              >
                <span
                  className="absolute top-[13px] -left-[22px] size-3 rounded-full border-[2.5px] border-panel"
                  style={{ background: style.color }}
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="text-xs text-muted-text">{style.label}</p>
                  <p className="mb-px leading-tight font-medium">{activity.description}</p>
                  <RecordLink activity={activity} />
                </div>
                <span className="ml-auto text-xs whitespace-nowrap text-muted-text">
                  {formatWhen(activity.occurred_at)}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
