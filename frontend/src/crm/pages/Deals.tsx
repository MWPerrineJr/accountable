import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { crmApi, type Deal, type Stage } from '@/crm/api'
import { LateBadge, StageBadge } from '@/crm/components/Badges'
import { DataTable, type Column } from '@/components/DataTable'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { SearchBox } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DealForm } from '@/crm/forms/DealForm'
import { formatDate, plural } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { STAGES, stageLabel } from '@/crm/lib/stages'
import { cn } from '@/lib/utils'

const COLUMNS: Column<Deal>[] = [
  {
    id: 'name',
    header: 'Name',
    value: (d) => d.name,
    cell: (d) => (
      <Link to={`/deals/${d.id}`} className="font-medium hover:underline">
        {d.name}
      </Link>
    ),
  },
  {
    id: 'organization',
    header: 'Organization',
    value: (d) => d.organization_name,
    cell: (d) => (
      <Link
        to={`/organizations/${d.organization_id}`}
        className="text-info-text hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {d.organization_name}
      </Link>
    ),
  },
  {
    id: 'contact',
    header: 'Main contact',
    value: (d) => d.contact_name,
    cell: (d) => (
      <Link
        to={`/contacts/${d.contact_id}`}
        className="text-info-text hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {d.contact_name}
      </Link>
    ),
  },
  {
    id: 'stage',
    header: 'Stage',
    value: (d) => stageLabel(d.stage),
    // Sorting by stage follows the pipeline's order, not the alphabet.
    sortValue: (d) => STAGES.findIndex((s) => s.key === d.stage),
    cell: (d) => <StageBadge stage={d.stage} />,
  },
  {
    id: 'acv',
    header: 'ACV',
    value: (d) => d.value_usd,
    cell: (d) => formatMoney(d.value_usd),
    numeric: true,
  },
  {
    id: 'term',
    header: 'Term',
    value: (d) => d.term_months,
    cell: (d) => `${d.term_months} mo`,
    numeric: true,
  },
  { id: 'tcv', header: 'TCV', value: (d) => d.tcv, cell: (d) => formatMoney(d.tcv), numeric: true },
  {
    id: 'probability',
    header: 'Probability',
    value: (d) => d.probability,
    cell: (d) => `${d.probability}%`,
    numeric: true,
  },
  {
    id: 'close_date',
    header: 'Close date',
    value: (d) => d.close_date,
    cell: (d) => (
      <span className="inline-flex items-center gap-2">
        {d.late && <LateBadge />}
        <span
          className={cn(
            d.late && 'rounded-md bg-alert-tint px-1.5 py-0.5 font-semibold text-alert-text',
          )}
        >
          {formatDate(d.close_date)}
        </span>
      </span>
    ),
    className: 'num whitespace-nowrap',
  },
]

export default function Deals() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const deals = useQuery({ queryKey: ['deals'], queryFn: crmApi.deals })
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Deal>()
  const [deleting, setDeleting] = useState<Deal>()
  const stage = (params.get('stage') as Stage | null) ?? 'all'
  // Newest deals first until a heading is clicked.
  const rows = useMemo(
    () =>
      (deals.data ?? [])
        .filter((d) => stage === 'all' || d.stage === stage)
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id),
    [deals.data, stage],
  )

  return (
    <>
      <PageHeader title="Deals" subtitle={deals.data ? plural(rows.length, 'deal') : ' '}>
        <SearchBox value={search} onChange={setSearch} label="Search deals" />
        <Select
          value={stage}
          onValueChange={(value) =>
            setParams(value === 'all' ? {} : { stage: value }, { replace: true })
          }
        >
          <SelectTrigger
            aria-label="Stage"
            className="w-40 rounded-full border-0 bg-panel shadow-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All stages</SelectItem>
            {STAGES.map((s) => (
              <SelectItem key={s.key} value={s.key}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add deal
        </Button>
      </PageHeader>
      {deals.data ? (
        <DataTable
          label="Deals"
          rows={rows}
          columns={COLUMNS}
          search={search}
          onOpen={(d) => navigate(`/deals/${d.id}`)}
          onEdit={setEditing}
          onDelete={setDeleting}
          rowClassName={(d) => (d.late ? 'bg-alert-tint/40' : '')}
          empty={
            search || stage !== 'all' ? 'No deal matches.' : 'No deals yet. Add the first one.'
          }
        />
      ) : (
        <Loading error={deals.error} />
      )}
      <DealForm
        open={adding || !!editing}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false)
            setEditing(undefined)
          }
        }}
        deal={editing}
      />
      {deleting && (
        <DeleteDialog
          type="deal"
          id={deleting.id}
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
        />
      )}
    </>
  )
}
