import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// RTL does not auto-clean when it cannot detect the test framework's globals,
// and Vitest runs without them unless `globals: true` is set — which the project
// does not do, since every test imports from 'vitest' explicitly.
afterEach(cleanup)
