import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router'
import { AuthProvider, useAuth } from '@/app/auth'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorBox, Spinner, ToastProvider } from '@/components/ui'
import { ForgotPasswordPage, LoginPage, ResetPasswordPage } from '@/features/auth/AuthPages'
import { CoveragePage } from '@/features/coverage/CoveragePage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { EmployeesPage } from '@/features/employees/EmployeesPage'
import { HelpPage } from '@/features/help/HelpPage'
import { ProfilePage } from '@/features/profile/ProfilePage'
import { NewSchedulePage } from '@/features/schedules/NewSchedulePage'
import { ScheduleEditorPage } from '@/features/schedules/ScheduleEditorPage'
import { SchedulesPage } from '@/features/schedules/SchedulesPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { ShiftsPage } from '@/features/shifts/ShiftsPage'
import { SimulatorPage } from '@/features/simulator/SimulatorPage'
import { StoreDetailPage } from '@/features/stores/StoreDetailPage'
import { StoresPage } from '@/features/stores/StoresPage'

/** Protege as rotas: exige sessão e perfil ativo. (A segurança real está nas políticas RLS do banco.) */
function RequireAuth() {
  const { loading, session, profile } = useAuth()
  if (loading) return <Spinner />
  if (!session) return <Navigate to="/login" replace />
  if (!profile || !profile.active) {
    return (
      <div className="p-6">
        <ErrorBox message="Seu usuário não possui perfil ativo. Procure um administrador." />
      </div>
    )
  }
  return <Outlet />
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/recuperar-senha" element={<ForgotPasswordPage />} />
          <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="lojas" element={<StoresPage />} />
              <Route path="lojas/:id" element={<StoreDetailPage />} />
              <Route path="lojas/:id/cobertura" element={<CoveragePage />} />
              <Route path="funcionarios" element={<EmployeesPage />} />
              <Route path="turnos" element={<ShiftsPage />} />
              <Route path="escalas" element={<SchedulesPage />} />
              <Route path="escalas/nova" element={<NewSchedulePage />} />
              <Route path="escalas/:id" element={<ScheduleEditorPage />} />
              <Route path="simulador" element={<SimulatorPage />} />
              <Route path="configuracoes" element={<SettingsPage />} />
              <Route path="ajuda" element={<HelpPage />} />
              <Route path="perfil" element={<ProfilePage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
