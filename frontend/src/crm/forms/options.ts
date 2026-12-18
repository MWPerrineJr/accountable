import { useQuery } from '@tanstack/react-query'
import { crmApi, type Contact } from '@/crm/api'
import type { ComboOption } from '@/components/RecordCombobox'

/** Every organization as a combobox option, loaded only while the form is open. */
export function useOrganizationOptions(open: boolean): ComboOption[] {
  const organizations = useQuery({
    queryKey: ['organizations'],
    queryFn: crmApi.organizations,
    enabled: open,
  })
  return (organizations.data ?? []).map((o) => ({ id: o.id, label: o.name, detail: o.industry }))
}

/** Every contact, loaded only while the form is open. */
export function useContacts(open: boolean): Contact[] {
  const contacts = useQuery({ queryKey: ['contacts'], queryFn: crmApi.contacts, enabled: open })
  return contacts.data ?? []
}

/** The contacts at one organization as combobox options. */
export function contactOptions(contacts: Contact[], organizationId: number | null): ComboOption[] {
  return contacts
    .filter((c) => c.organization_id === organizationId)
    .map((c) => ({ id: c.id, label: c.name, detail: c.job_title }))
}
