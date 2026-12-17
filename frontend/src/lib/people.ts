import type { Person, Role } from '@/api'

export const ROLE_LABELS: Record<Role, string> = { manager: 'Manager', rep: 'Sales rep' }

/** What to call someone: their email until they have a name (R34). */
export function displayName(person: Person): string {
  return person.name || person.email
}
