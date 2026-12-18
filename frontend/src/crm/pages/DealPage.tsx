import { useQuery } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { crmApi } from '@/crm/api'
import { LateBadge, StageBadge } from '@/crm/components/Badges'
import { Detail } from '@/crm/components/DealList'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { Loading } from '@/components/EmptyState'
import { PageHeader, Panel } from '@/components/PageHeader'
import { Timeline } from '@/crm/components/Timeline'
import { Button } from '@/components/ui/button'
import { DealForm } from '@/crm/forms/DealForm'
import { formatDate, formatUtcDate } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { stageLabel } from '@/crm/lib/stages'
import { cn } from '@/lib/utils'
import { NotFound } from './OrganizationPage'

function Figure({
  label,
  children,
  testId,
}: {
  label: string
  children: ReactNode
  testId: string
}) {
  return (
    <div className="rounded-[14px] bg-panel px-5 py-4">
      <p className="text-xs font-medium text-muted-text">{label}</p>
      <div className="num mt-1.5 text-xl font-medium" data-testid={testId}>
        {children}
      </div>
    </div>
  )
}

export default function DealPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ['deals', id], queryFn: () => crmApi.deal(id) })
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null)
  const close = (open: boolean) => !open && setDialog(null)

  if (query.error && 'status' in query.error && query.error.status === 404) {
    return <NotFound what="deal" back="/deals" />
  }
  if (!query.data) return <Loading error={query.error} />
  const deal = query.data

  return (
    <>
      <PageHeader
        title={deal.name}
        subtitle={`${deal.organization_name} · ${stageLabel(deal.stage)}`}
      >
        <Button variant="outline" onClick={() => setDialog('edit')}>
          <Pencil /> Edit
        </Button>
        <Button variant="outline" className="text-alert-text" onClick={() => setDialog('delete')}>
          <Trash2 /> Delete
        </Button>
      </PageHeader>
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Figure label="Stage" testId="deal-stage">
          <StageBadge stage={deal.stage} />
        </Figure>
        <Figure label="ACV" testId="deal-acv">
          {formatMoney(deal.value_usd)}
        </Figure>
        <Figure label={`TCV, ${deal.term_months} months`} testId="deal-tcv">
          {formatMoney(deal.tcv)}
        </Figure>
        <Figure label="Probability of close" testId="deal-probability">
          {deal.probability}%
        </Figure>
        <Figure label="Close date" testId="deal-close-date">
          <span className="flex items-center gap-2">
            <span className={cn(deal.late && 'text-alert-text')}>
              {formatDate(deal.close_date)}
            </span>
            {deal.late && <LateBadge />}
          </span>
        </Figure>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Details">
          <dl className="grid grid-cols-2 gap-4">
            <Detail label="Organization">
              <Link
                to={`/organizations/${deal.organization_id}`}
                className="text-info-text hover:underline"
              >
                {deal.organization_name}
              </Link>
            </Detail>
            <Detail label="Main contact">
              <Link to={`/contacts/${deal.contact_id}`} className="text-info-text hover:underline">
                {deal.contact_name}
              </Link>
            </Detail>
            <Detail label="Contract term">{deal.term_months} months</Detail>
            <Detail label="Furthest stage reached">{stageLabel(deal.furthest_stage)}</Detail>
            <Detail label="Created">{formatUtcDate(deal.created_at)}</Detail>
          </dl>
        </Panel>
        <Timeline entries={deal.timeline} dealId={id} />
      </div>
      <DealForm open={dialog === 'edit'} onOpenChange={close} deal={deal} />
      <DeleteDialog
        type="deal"
        id={id}
        open={dialog === 'delete'}
        onOpenChange={close}
        onDeleted={() => navigate('/deals')}
      />
    </>
  )
}
