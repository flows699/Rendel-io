import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { LoginPage, RequireRole, RoleRedirect } from '@/features/auth'
import { AdminArea } from '@/pages/admin/AdminArea'
import { BarArea } from '@/pages/bar/BarArea'
import { PincerArea } from '@/pages/pincer/PincerArea'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forbidden" element={<ForbiddenPage />} />

        <Route element={<RequireRole roles={['admin']} />}>
          <Route path="/admin/*" element={<AdminArea />} />
        </Route>

        <Route element={<RequireRole roles={['bartender']} />}>
          <Route path="/bar/*" element={<BarArea />} />
        </Route>

        <Route element={<RequireRole roles={['waiter']} />}>
          <Route path="/pincer/*" element={<PincerArea />} />
        </Route>

        <Route path="/" element={<RoleRedirect />} />
        {/* A real 404, not a redirect home: a mistyped URL silently landing on
            the dashboard is indistinguishable from the app working. */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster richColors position="top-right" />
    </BrowserRouter>
  )
}
