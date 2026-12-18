import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { crmApi } from '@/crm/api'
import { StatusBadge } from '@/crm/components/Badges'
import { DealList, Detail } from '@/crm/components/DealList'
import { DeleteDialog } from '@/crm/components/DeleteDialog'
import { EmptyState, Loading } from '@/components/EmptyState'
import { PageHeader, Panel } from '@/components/PageHeader'
import { WhoLine } from '@/components/WhoLine'
import { Button } from '@/components/ui/button'
import { ContactForm } from '@/crm/forms/ContactForm'
import { DealForm } from '@/crm/forms/DealForm'
import { OrganizationForm } from '@/crm/forms/OrganizationForm'
import { plural } from '@/lib/format'

export function NotFound({ what, back }: { what: string; back: string }) {
  return (
    <EmptyState
      action={
        <Button asChild variant="outline">
          <Link to={back}>Back to the list</Link>
        </Button>
      }
    >
      This {what} was deleted, or never existed. Recently deleted can bring it back.
    </EmptyState>
  )
}

export default function OrganizationPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const organization = useQuery({
    queryKey: ['organizations', id],
    queryFn: () => crmApi.organization(id),
  })
  const [dialog, setDialog] = useState<'edit' | 'delete' | 'contact' | 'deal' | null>(null)
  const close = (open: boolean) => !open && setDialog(null)

  if (organization.error && 'status' in organization.error && organization.error.status === 404) {
    return <NotFound what="organization" back="/organizations" />
  }
  if (!organization.data) return <Loading error={organization.error} />
  const org = organization.data

  return (
    <>
      <PageHeader
        title={org.name}
        subtitle={[org.industry, org.website].filter(Boolean).join(' · ') || ' '}
      >
        <Button variant="outline" onClick={() => setDialog('edit')}>
          <Pencil /> Edit
        </Button>
        <Button variant="outline" className="text-alert-text" onClick={() => setDialog('delete')}>
          <Trash2 /> Delete
        </Button>
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Details">
          <dl className="grid gap-4">
            <Detail label="Industry">{org.industry}</Detail>
            <Detail label="Website">{org.website}</Detail>
            <Detail label="Notes">
              {org.notes && <span className="whitespace-pre-line">{org.notes}</span>}
            </Detail>
          </dl>
          <WhoLine record={org} />
        </Panel>
        <div className="grid gap-6">
          <Panel
            title="Contacts"
            subtitle={plural(org.contacts.length, 'contact')}
            actions={
              <Button size="sm" onClick={() => setDialog('contact')}>
                <Plus /> Add contact
              </Button>
            }
          >
            {org.contacts.length === 0 ? (
              <EmptyState>No contacts here yet. Add the first one.</EmptyState>
            ) : (
              <ul className="divide-y divide-lines" aria-label="Contacts">
                {org.contacts.map((contact) => (
                  <li key={contact.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link to={`/contacts/${contact.id}`} className="font-medium hover:underline">
                        {contact.name}
                      </Link>
                      <p className="text-xs text-muted-text">{contact.job_title}</p>
                    </div>
                    <span className="text-xs text-muted-text">{contact.email}</span>
                    <StatusBadge status={contact.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel
            title="Deals"
            subtitle={plural(org.deals.length, 'deal')}
            actions={
              <Button
                size="sm"
                onClick={() => setDialog('deal')}
                disabled={org.contacts.length === 0}
              >
                <Plus /> Add deal
              </Button>
            }
          >
            <DealList deals={org.deals} empty="No deals here yet." />
          </Panel>
        </div>
      </div>
      <OrganizationForm open={dialog === 'edit'} onOpenChange={close} organization={org} />
      <ContactForm open={dialog === 'contact'} onOpenChange={close} organizationId={id} />
      <DealForm open={dialog === 'deal'} onOpenChange={close} organizationId={id} />
      <DeleteDialog
        type="organization"
        id={id}
        open={dialog === 'delete'}
        onOpenChange={close}
        onDeleted={() => navigate('/organizations')}
      />
    </>
  )
}
