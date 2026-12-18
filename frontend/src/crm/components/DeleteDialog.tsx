import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, useSnapshot } from '@/api'
import { crmApi, PATHS, useUndo, type DeletePreview, type RecordType } from '@/crm/api'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { plural } from '@/lib/format'

const UNDO_SECONDS = 8

const NOUNS: Record<RecordType, string> = {
  organization: 'organization',
  contact: 'contact',
  deal: 'deal',
  activity: 'activity',
}

function joinWords(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** What goes with a record, such as "Also deletes 4 contacts, 2 deals and 31 activities." */
export function describeTaken(counts: DeletePreview['counts']): string {
  const parts = [
    counts.contact ? plural(counts.contact, 'contact') : '',
    counts.deal ? plural(counts.deal, 'deal') : '',
    counts.activity ? plural(counts.activity, 'activity', 'activities') : '',
  ].filter(Boolean)
  return parts.length ? `Also deletes ${joinWords(parts)}.` : 'Nothing else goes with it.'
}

/** The first few names of what goes, such as "Including Ann Lee, Bob Ray and Alpha rollout." */
export function describeNames(preview: DeletePreview): string | null {
  const names = [...preview.names.contact, ...preview.names.deal]
  if (names.length === 0) return null
  const total = preview.counts.contact + preview.counts.deal
  const more = total - names.length
  return `Including ${joinWords(more > 0 ? [...names, plural(more, 'more', 'more')] : names)}.`
}

/**
 * Asks before a delete, naming what goes with the record, or says why it can't go. After the
 * delete, a message offers Undo for 8 seconds.
 */
export function DeleteDialog({
  type,
  id,
  open,
  onOpenChange,
  onDeleted,
}: {
  type: RecordType
  id: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted?: () => void
}) {
  const queryClient = useQueryClient()
  const snapshot = useSnapshot()
  const undo = useUndo()
  const preview = useQuery({
    queryKey: ['delete-preview', type, id],
    queryFn: () => crmApi.deletePreview(type, id),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  })
  const remove = useMutation({
    mutationFn: () => crmApi.deleteRecord(type, id),
    onSuccess: async (deletion) => {
      const before = snapshot()
      onOpenChange(false)
      onDeleted?.()
      toast(`Deleted ${deletion.label}`, {
        duration: UNDO_SECONDS * 1000,
        action: { label: 'Undo', onClick: () => undo.mutate({ deletionId: deletion.id, before }) },
      })
      // The deleted record's own page isn't asked for again: it would only answer "not found".
      const ownKey = [PATHS[type], id]
      const isOwn = (key: readonly unknown[]) => key[0] === ownKey[0] && key[1] === ownKey[1]
      await Promise.all([
        queryClient.invalidateQueries({
          predicate: (query) => query.queryKey[0] !== 'delete-preview' && !isOwn(query.queryKey),
        }),
        queryClient.invalidateQueries({ queryKey: ownKey, exact: true, refetchType: 'none' }),
      ])
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Couldn't delete it.")
    },
  })

  const data = preview.data
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {data ? `Delete ${data.label}?` : `Delete this ${NOUNS[type]}?`}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="grid gap-2 text-sm text-muted-text">
              {preview.isPending && <p>Checking what goes with it…</p>}
              {preview.error && <p>{preview.error.message}</p>}
              {data?.blocked && (
                <p role="alert" className="font-medium text-alert-text">
                  {data.blocked}
                </p>
              )}
              {data && !data.blocked && (
                <>
                  <p className="text-ink">{describeTaken(data.counts)}</p>
                  {describeNames(data) && <p>{describeNames(data)}</p>}
                  <p>You can undo this, or restore it from Recently deleted for 30 days.</p>
                </>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{data?.blocked ? 'Close' : 'Cancel'}</AlertDialogCancel>
          {data && !data.blocked && (
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
