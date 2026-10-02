import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'

/**
 * Stand-in for `@/lib/firebase/init` in component tests:
 *
 *     vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))
 *
 * The real module calls connectAuthEmulator / connectFirestoreEmulator /
 * connectFunctionsEmulator at import time, because `import.meta.env.DEV` is true
 * under Vitest — so merely importing a component that touches it wires the test
 * run to localhost. This app is never connected to anything.
 *
 * `db` is a genuine Firestore instance rather than a stub because components build
 * real references with it (`doc(db, 'tables', id)` in OrderPage, the module-scope
 * queries in the feature hooks), and those constructors validate their arguments.
 * Nothing ever subscribes: every hook that would call `onSnapshot` is mocked out
 * by the test that needs it.
 */
const app = initializeApp({ projectId: 'demo-rendel-io' }, 'component-tests')

export const db = getFirestore(app)

// Only the two callables' creation sites read these, and those modules are mocked
// wherever they appear; a real instance would just add an emulator connection.
export const auth = {} as never
export const functions = {} as never
