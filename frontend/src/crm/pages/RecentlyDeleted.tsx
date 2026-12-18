import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError } from '@/api'
import { crmApi, type Deletion } from '@/crm/api'
import { EmptyState, Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { formatWhen, plural } from '@/lib/format'

const TYPE_LABELS = {
  organization: 'Organization',
  contact: 'Contact',
  deal: 'Deal',
  activity: 'Activity',
}

function RestoreButton({ deletion }: { deletion: Deletion }) {
  const queryClient = useQueryClient()
  const restore = useMutation({
    mutationFn: () => crmApi.restore(deletion.id),
    onSuccess: async () => {
      toast.success(`Restored ${deletion.label}`)
      await queryClient.invalidateQueries()
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : "Couldn't restore it."),
  })
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={restore.isPending}
      onClick={() => restore.mutate()}
      aria-label={`Restore ${deletion.label}`}
    >
      <RotateCcw /> Restore
    </Button>
  )
}

export default function RecentlyDeleted() {
  // Opening the page also removes deletes older than 30 days (R19), so it always asks again.
  const deletions = useQuery({ queryKey: ['deletions'], queryFn: crmApi.deletions, staleTime: 0 })
  const rows = deletions.data ?? []

  return (
    <>
      <PageHeader
        title="Recently deleted"
        subtitle="Anything deleted in the last 30 days can come back, with what went with it."
      />
      {!deletions.data ? (
        <Loading error={deletions.error} />
      ) : rows.length === 0 ? (
        <div className="rounded-[14px] bg-panel">
          <EmptyState>Nothing deleted in the last 30 days.</EmptyState>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[14px] bg-panel">
          <table className="w-full text-left" aria-label="Recently deleted">
            <thead>
              <tr className="border-b border-lines text-xs font-medium text-muted-text">
                <th className="px-4 py-3 pl-6">Record</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">What went with it</th>
                <th className="px-4 py-3">Deleted</th>
                <th className="px-4 py-3">Deleted by</th>
                <th className="px-4 py-3 text-right">Days left</th>
                <th className="px-4 py-3 pr-6">
                  <span className="sr-only">Restore</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((deletion) => (
                <tr key={deletion.id} className="border-b border-lines last:border-0">
                  <td className="px-4 py-3 pl-6 font-medium">{deletion.label}</td>
                  <td className="px-4 py-3">{TYPE_LABELS[deletion.record_type]}</td>
                  <td className="px-4 py-3 text-muted-text">{deletion.summary}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-text">
                    {formatWhen(`${deletion.deleted_at}Z`)}
                  </td>
                  <td className="px-4 py-3 text-muted-text">{deletion.deleted_by ?? '–'}</td>
                  <td className="num px-4 py-3 text-right">{plural(deletion.days_left, 'day')}</td>
                  <td className="px-4 py-3 pr-6 text-right">
                    {deletion.blocked ? (
                      <span className="text-xs font-medium text-alert-text">
                        {deletion.blocked}
                      </span>
                    ) : (
                      <RestoreButton deletion={deletion} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
