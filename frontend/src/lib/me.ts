import { createContext, useContext } from 'react'
import type { Person } from '@/api'

/** Where the signed-in person is cached. */
export const ME_KEY = ['me']

export const MeContext = createContext<Person | null>(null)

/** Who is signed in, inside MeGate. */
export function useMe(): Person {
  const me = useContext(MeContext)
  if (!me) throw new Error('useMe needs a MeGate around it')
  return me
}
