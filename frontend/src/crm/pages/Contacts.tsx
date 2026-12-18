import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { crmApi, type Contact, type ContactStatus } from '@/crm/api'
import { StatusBadge, STATUS_LABELS } from '@/crm/components/Badges'
import { DataTable, type Column } from '@/components/DataTable'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { Loading } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { SearchBox, Segmented } from '@/components/Segmented'
import { Button } from '@/components/ui/button'
import { ContactForm } from '@/crm/forms/ContactForm'
import { plural } from '@/lib/format'

type StatusFilter = 'all' | ContactStatus

const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'lead', label: 'Leads' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'customer', label: 'Customers' },
]

const COLUMNS: Column<Contact>[] = [
  {
    id: 'name',
    header: 'Name',
    value: (c) => c.name,
    cell: (c) => (
      <Link to={`/contacts/${c.id}`} className="font-medium hover:underline">
        {c.name}
      </Link>
    ),
  },
  {
    id: 'organization',
    header: 'Organization',
    value: (c) => c.organization_name,
    cell: (c) => (
      <Link
        to={`/organizations/${c.organization_id}`}
        className="text-info-text hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {c.organization_name}
      </Link>
    ),
  },
  { id: 'job_title', header: 'Job title', value: (c) => c.job_title },
  { id: 'email', header: 'Email', value: (c) => c.email, className: 'text-muted-text' },
  {
    id: 'phone',
    header: 'Phone',
    value: (c) => c.phone,
    className: 'num whitespace-nowrap text-muted-text',
  },
  {
    id: 'status',
    header: 'Status',
    value: (c) => STATUS_LABELS[c.status],
    cell: (c) => <StatusBadge status={c.status} />,
  },
]

export default function Contacts() {
  const navigate = useNavigate()
  const contacts = useQuery({ queryKey: ['contacts'], queryFn: crmApi.contacts })
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Contact>()
  const [deleting, setDeleting] = useState<Contact>()
  const rows = useMemo(
    () => (contacts.data ?? []).filter((c) => status === 'all' || c.status === status),
    [contacts.data, status],
  )

  return (
    <>
      <PageHeader title="Contacts" subtitle={contacts.data ? plural(rows.length, 'contact') : ' '}>
        <SearchBox value={search} onChange={setSearch} label="Search contacts" />
        <Segmented label="Status" options={FILTERS} value={status} onChange={setStatus} />
        <Button onClick={() => setAdding(true)}>
          <Plus /> Add contact
        </Button>
      </PageHeader>
      {contacts.data ? (
        <DataTable
          label="Contacts"
          rows={rows}
          columns={COLUMNS}
          search={search}
          onOpen={(c) => navigate(`/contacts/${c.id}`)}
          onEdit={setEditing}
          onDelete={setDeleting}
          empty={
            search || status !== 'all'
              ? 'No contact matches.'
              : 'No contacts yet. Add the first one.'
          }
        />
      ) : (
        <Loading error={contacts.error} />
      )}
      <ContactForm
        open={adding || !!editing}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false)
            setEditing(undefined)
          }
        }}
        contact={editing}
      />
      {deleting && (
        <DeleteDialog
          type="contact"
          id={deleting.id}
          open
          onOpenChange={(open) => !open && setDeleting(undefined)}
        />
      )}
    </>
  )
}
