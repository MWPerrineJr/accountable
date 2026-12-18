import { useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ArrowRightLeft, Mail, MoreHorizontal, Phone, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ApiError } from '@/api'
import {
  crmApi,
  useMarkDone,
  type Activity,
  type ActivityInput,
  type ActivityType,
} from '@/crm/api'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { EmptyState } from '@/components/EmptyState'
import { Panel } from '@/components/PageHeader'
import { Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormDialog, useSaveHandler } from '@/forms/FormDialog'
import { describeDue, formatDate, formatWhen, nowForInput } from '@/lib/format'
import { cn } from '@/lib/utils'

type LoggedType = Exclude<ActivityType, 'stage_change'>

const TYPES: { value: LoggedType; label: string }[] = [
  { value: 'note', label: 'Note' },
  { value: 'call', label: 'Call' },
  { value: 'email', label: 'Email' },
]

export const ACTIVITY_STYLE: Record<
  ActivityType,
  /** `color` fills the dot and `icon` colors the icon on it; both are tokens. */
  { label: string; color: string; icon: string; Icon: typeof Mail }
> = {
  stage_change: {
    label: 'Stage change',
    color: 'var(--color-ink)',
    icon: 'var(--color-on-ink)',
    Icon: ArrowRightLeft,
  },
  call: {
    label: 'Call',
    color: 'var(--color-marigold)',
    icon: 'var(--color-on-bright)',
    Icon: Phone,
  },
  email: {
    label: 'Email',
    color: 'var(--color-cerulean)',
    icon: 'var(--color-on-bright)',
    Icon: Mail,
  },
  note: { label: 'Note', color: 'var(--color-lost)', icon: 'var(--color-ink)', Icon: StickyNote },
}

type ActivityFields = {
  type: LoggedType
  description: string
  occurred_at: string
  follow_up_date: string
}

/** A UTC time from the API in local time, to the minute, as a datetime-local input wants it. */
function forInput(value: string): string {
  return format(new Date(value), "yyyy-MM-dd'T'HH:mm")
}

function LogActivityForm({ contactId, dealId }: { contactId?: number; dealId?: number }) {
  const form = useForm<ActivityFields>({
    defaultValues: {
      type: 'note',
      description: '',
      occurred_at: nowForInput(),
      follow_up_date: '',
    },
  })
  const { errors, isSubmitting } = form.formState
  const handleSave = useSaveHandler(form.setError, [
    'type',
    'description',
    'occurred_at',
    'follow_up_date',
  ])

  const submit = form.handleSubmit(async (values) => {
    const input: ActivityInput = {
      ...values,
      follow_up_date: values.follow_up_date || null,
      ...(contactId ? { contact_id: contactId } : { deal_id: dealId }),
    }
    const result = await handleSave(() => crmApi.createActivity(input))
    if (result.ok) {
      form.reset({
        type: values.type,
        description: '',
        occurred_at: nowForInput(),
        follow_up_date: '',
      })
    }
  })

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-3 rounded-xl bg-page p-4"
      aria-label="Log activity"
    >
      <Controller
        control={form.control}
        name="type"
        render={({ field }) => (
          <Segmented label="Type" options={TYPES} value={field.value} onChange={field.onChange} />
        )}
      />
      <Field
        id="activity-description"
        label="What happened"
        required
        error={errors.description?.message}
      >
        <Textarea
          id="activity-description"
          rows={2}
          className="bg-panel"
          aria-invalid={!!errors.description}
          {...form.register('description', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
        <Field id="activity-when" label="When" error={errors.occurred_at?.message}>
          <Input
            id="activity-when"
            type="datetime-local"
            className="bg-panel"
            aria-invalid={!!errors.occurred_at}
            {...form.register('occurred_at')}
          />
        </Field>
        <Field
          id="activity-follow-up"
          label="Follow up on (optional)"
          error={errors.follow_up_date?.message}
        >
          <Input
            id="activity-follow-up"
            type="date"
            className="bg-panel"
            aria-invalid={!!errors.follow_up_date}
            {...form.register('follow_up_date')}
          />
        </Field>
        <Button type="submit" disabled={isSubmitting}>
          Log activity
        </Button>
      </div>
    </form>
  )
}

function EditActivityDialog({ activity, onClose }: { activity: Activity; onClose: () => void }) {
  const form = useForm<ActivityFields>({
    defaultValues: {
      type: activity.type as LoggedType,
      description: activity.description,
      occurred_at: forInput(activity.occurred_at),
      follow_up_date: activity.follow_up_date ?? '',
    },
  })
  const { errors, isSubmitting, dirtyFields } = form.formState
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, [
    'type',
    'description',
    'occurred_at',
    'follow_up_date',
  ])

  const submit = form.handleSubmit(async (values) => {
    const result = await handleSave(() =>
      crmApi.updateActivity(activity.id, {
        ...values,
        // A local time can't tell the repeated hour apart when clocks go back, so a time that
        // wasn't touched goes back exactly as it came.
        occurred_at: dirtyFields.occurred_at ? values.occurred_at : activity.occurred_at,
        follow_up_date: values.follow_up_date || null,
        seen_updated_at: activity.updated_at,
      }),
    )
    setFormError(result.message)
    if (result.ok) onClose()
  })

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Edit activity"
      onSubmit={submit}
      saving={isSubmitting}
      formError={formError}
    >
      <Controller
        control={form.control}
        name="type"
        render={({ field }) => (
          <Segmented label="Type" options={TYPES} value={field.value} onChange={field.onChange} />
        )}
      />
      <Field
        id="edit-activity-description"
        label="What happened"
        required
        error={errors.description?.message}
      >
        <Textarea
          id="edit-activity-description"
          rows={3}
          aria-invalid={!!errors.description}
          {...form.register('description', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="edit-activity-when" label="When" error={errors.occurred_at?.message}>
          <Input
            id="edit-activity-when"
            type="datetime-local"
            aria-invalid={!!errors.occurred_at}
            {...form.register('occurred_at')}
          />
        </Field>
        <Field
          id="edit-activity-follow-up"
          label="Follow up on"
          error={errors.follow_up_date?.message}
        >
          <Input
            id="edit-activity-follow-up"
            type="date"
            aria-invalid={!!errors.follow_up_date}
            {...form.register('follow_up_date')}
          />
        </Field>
      </div>
    </FormDialog>
  )
}

function FollowUp({ activity }: { activity: Activity }) {
  const markDone = useMarkDone()
  const queryClient = useQueryClient()
  if (!activity.follow_up_date) return null
  const overdue = !activity.done && describeDue(activity.follow_up_date).endsWith('late')

  async function reopen() {
    try {
      await crmApi.updateActivity(activity.id, { done: false })
      await queryClient.invalidateQueries()
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Couldn't change it.")
    }
  }

  return (
    <label
      className={cn(
        'mt-2 inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium',
        overdue ? 'bg-alert-tint text-alert-text' : 'bg-page text-muted-text',
      )}
    >
      <Checkbox
        checked={activity.done}
        onCheckedChange={(checked) => (checked ? markDone.mutate(activity.id) : reopen())}
        aria-label={`Follow-up done: ${activity.description}`}
      />
      {activity.done
        ? `Followed up (${formatDate(activity.follow_up_date)})`
        : `Follow up ${formatDate(activity.follow_up_date)} · ${describeDue(activity.follow_up_date)}`}
    </label>
  )
}

function Entry({
  activity,
  showDeal,
  onEdit,
  onDelete,
}: {
  activity: Activity
  showDeal: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const style = ACTIVITY_STYLE[activity.type]
  const isStageChange = activity.type === 'stage_change'
  return (
    <li className="relative flex gap-3 pb-5" data-testid="timeline-entry">
      <span
        className="z-10 grid size-7 shrink-0 place-items-center rounded-full ring-4 ring-panel"
        style={{ background: style.color, color: style.icon }}
      >
        <style.Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs break-words text-muted-text">
              {[style.label, activity.created_by].filter(Boolean).join(' · ')}
            </p>
            <p className="font-medium break-words whitespace-pre-line">{activity.description}</p>
            {showDeal && activity.deal_id && (
              <Link
                to={`/deals/${activity.deal_id}`}
                className="text-xs text-info-text hover:underline"
              >
                {activity.deal_name}
              </Link>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <time
              className="text-xs whitespace-nowrap text-muted-text"
              dateTime={activity.occurred_at}
            >
              {formatWhen(activity.occurred_at)}
            </time>
            {!isStageChange && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Actions for ${activity.description}`}
                  >
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={onEdit}>Edit</DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-alert-text focus:text-alert-text"
                    onSelect={onDelete}
                  >
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        <FollowUp activity={activity} />
      </div>
    </li>
  )
}

/** The Log activity form, then the entries newest first (R8). */
export function Timeline({
  entries,
  contactId,
  dealId,
}: {
  entries: Activity[]
  contactId?: number
  dealId?: number
}) {
  const [editing, setEditing] = useState<Activity>()
  const [deleting, setDeleting] = useState<Activity>()
  return (
    <Panel title="Timeline" subtitle="Newest first">
      <LogActivityForm contactId={contactId} dealId={dealId} />
      {entries.length === 0 ? (
        <EmptyState>Nothing logged yet. Log a call, email or note above.</EmptyState>
      ) : (
        <ol className="relative mt-6 before:absolute before:top-2 before:bottom-6 before:left-[13px] before:w-0.5 before:rounded before:bg-lines">
          {entries.map((activity) => (
            <Entry
              key={activity.id}
              activity={activity}
              showDeal={!!contactId}
              onEdit={() => setEditing(activity)}
              onDelete={() => setDeleting(activity)}
            />
          ))}
        </ol>
      )}
      {editing && <EditActivityDialog activity={editing} onClose={() => setEditing(undefined)} />}
      {deleting && (
        <DeleteDialog
          type="activity"
          id={deleting.id}
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
        />
      )}
    </Panel>
  )
}
