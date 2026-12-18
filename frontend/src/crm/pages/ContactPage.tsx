import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { crmApi } from '@/crm/api'
import { StatusBadge } from '@/crm/components/Badges'
import { DealList, Detail } from '@/crm/components/DealList'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { Loading } from '@/components/EmptyState'
import { PageHeader, Panel } from '@/components/PageHeader'
import { WhoLine } from '@/components/WhoLine'
import { Timeline } from '@/crm/components/Timeline'
import { Button } from '@/components/ui/button'
import { ContactForm } from '@/crm/forms/ContactForm'
import { DealForm } from '@/crm/forms/DealForm'
import { plural } from '@/lib/format'
import { NotFound } from './OrganizationPage'

export default function ContactPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ['contacts', id], queryFn: () => crmApi.contact(id) })
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'deal' | null>(null)
  const close = (open: boolean) => !open && setDialog(null)

  if (query.error && 'status' in query.error && query.error.status === 404) {
    return <NotFound what="contact" back="/contacts" />
  }
  if (!query.data) return <Loading error={query.error} />
  const contact = query.data

  return (
    <>
      <PageHeader
        title={contact.name}
        subtitle={[contact.job_title, contact.organization_name].filter(Boolean).join(' at ')}
      >
        <Button variant="outline" onClick={() => setDialog('edit')}>
          <Pencil /> Edit
        </Button>
        <Button variant="outline" className="text-alert-text" onClick={() => setDialog('delete')}>
          <Trash2 /> Delete
        </Button>
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid gap-6">
          <Panel title="Details">
            <dl className="grid grid-cols-2 gap-4">
              <Detail label="Organization">
                <Link
                  to={`/organizations/${contact.organization_id}`}
                  className="text-info-text hover:underline"
                >
                  {contact.organization_name}
                </Link>
              </Detail>
              <Detail label="Status">
                <StatusBadge status={contact.status} />
              </Detail>
              <Detail label="Job title">{contact.job_title}</Detail>
              <Detail label="Email">
                {contact.email && (
                  <a href={`mailto:${contact.email}`} className="text-info-text hover:underline">
                    {contact.email}
                  </a>
                )}
              </Detail>
              <Detail label="Phone">
                {contact.phone && <span className="num">{contact.phone}</span>}
              </Detail>
            </dl>
            <WhoLine record={contact} />
          </Panel>
          <Panel
            title="Deals"
            subtitle={`${plural(contact.deals.length, 'deal')} as main contact`}
            actions={
              <Button size="sm" onClick={() => setDialog('deal')}>
                <Plus /> Add deal
              </Button>
            }
          >
            <DealList deals={contact.deals} empty="No deals with them yet." />
          </Panel>
        </div>
        <Timeline entries={contact.timeline} contactId={id} />
      </div>
      <ContactForm open={dialog === 'edit'} onOpenChange={close} contact={contact} />
      <DealForm
        open={dialog === 'deal'}
        onOpenChange={close}
        organizationId={contact.organization_id}
        contactId={id}
      />
      <DeleteDialog
        type="contact"
        id={id}
        open={dialog === 'delete'}
        onOpenChange={close}
        onDeleted={() => navigate('/contacts')}
      />
    </>
  )
}
