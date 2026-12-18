import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { crmApi, type Organization } from '@/crm/api'
import { DataTable, type Column } from '@/components/DataTable'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { SearchBox } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { OrganizationForm } from '@/crm/forms/OrganizationForm'
import { plural } from '@/lib/format'
import { formatMoney } from '@/lib/money'

const COLUMNS: Column<Organization>[] = [
  {
    id: 'name',
    header: 'Name',
    value: (o) => o.name,
    cell: (o) => (
      <Link to={`/organizations/${o.id}`} className="font-medium hover:underline">
        {o.name}
      </Link>
    ),
  },
  { id: 'industry', header: 'Industry', value: (o) => o.industry },
  { id: 'website', header: 'Website', value: (o) => o.website, className: 'text-muted-text' },
  { id: 'contacts', header: 'Contacts', value: (o) => o.contacts_count, numeric: true },
  { id: 'open_deals', header: 'Open deals', value: (o) => o.open_deals_count, numeric: true },
  {
    id: 'open_pipeline',
    header: 'Open pipeline',
    value: (o) => o.open_pipeline,
    cell: (o) => formatMoney(o.open_pipeline),
    numeric: true,
  },
]

export default function Organizations() {
  const navigate = useNavigate()
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: crmApi.organizations })
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Organization>()
  const [deleting, setDeleting] = useState<Organization>()
  const rows = useMemo(() => organizations.data ?? [], [organizations.data])

  return (
    <>
      <PageHeader
        title="Organizations"
        subtitle={organizations.data ? plural(rows.length, 'organization') : ' '}
      >
        <SearchBox value={search} onChange={setSearch} label="Search organizations" />
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add organization
        </Button>
      </PageHeader>
      {organizations.data ? (
        <DataTable
          label="Organizations"
          rows={rows}
          columns={COLUMNS}
          search={search}
          onOpen={(o) => navigate(`/organizations/${o.id}`)}
          onEdit={setEditing}
          onDelete={setDeleting}
          empty={
            search
              ? 'No organization matches your search.'
              : 'No organizations yet. Add the first one.'
          }
        />
      ) : (
        <Loading error={organizations.error} />
      )}
      <OrganizationForm
        open={adding || !!editing}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false)
            setEditing(undefined)
          }
        }}
        organization={editing}
      />
      {deleting && (
        <DeleteDialog
          type="organization"
          id={deleting.id}
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
        />
      )}
    </>
  )
}
