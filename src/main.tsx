import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from '@/features/auth'
import { ThemeProvider } from '@/features/theme'
import { ErrorBoundary } from '@/components/shared/ErrorBoundary'

// ErrorBoundary sits inside ThemeProvider so the fallback is themed too, and
// outside AuthProvider so an error thrown while resolving the session is caught.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
)
