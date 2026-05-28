import { collection } from 'firebase/firestore'
import { db } from '@/lib/firebase/init'
import { userConverter } from '@/lib/firebase/converters'
import { useFirestoreCollection } from '@/hooks/useFirestoreCollection'

// Module-level query is stable — satisfies useFirestoreCollection's stability requirement
const usersQuery = collection(db, 'users').withConverter(userConverter)

export function useUsers() {
  return useFirestoreCollection(usersQuery)
}
