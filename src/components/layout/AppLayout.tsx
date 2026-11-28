import { Calculator, CalendarDays, Clock, LayoutDashboard, LogOut, Menu, Settings, Store, Users } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui'

const items = [
  { to: '/', label: 'Painel inicial', icon: LayoutDashboard, end: true },
  { to: '/lojas', label: 'Lojas', icon: Store },
  { to: '/funcionarios', label: 'Funcionários', icon: Users },
  { to: '/turnos', label: 'Turnos', icon: Clock },
  { to: '/escalas', label: 'Escalas', icon: CalendarDays },
  { to: '/simulador', label: 'Simulador 5x2', icon: Calculator },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]

export function AppLayout() {
  const { profile, signOut, isAdmin } = useAuth()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <header className="no-print flex items-center justify-between bg-ink px-4 py-3 text-white md:hidden">
        <span className="font-bold">
          JB <span className="text-brand">Escalas</span>
        </span>
        <button aria-label="Abrir menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="rounded p-2 hover:bg-white/10">
          <Menu className="size-5" />
        </button>
      </header>

      <aside
        className={`no-print bg-ink text-white md:flex md:w-60 md:shrink-0 md:flex-col ${open ? 'flex flex-col' : 'hidden'}`}
        aria-label="Menu principal"
      >
        <div className="hidden px-5 py-5 text-xl font-bold md:block">
          JB <span className="text-brand">Escalas</span>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-2">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-brand font-semibold text-ink' : 'text-slate-200 hover:bg-white/10'}`
              }
            >
              <Icon className="size-4" aria-hidden /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4 text-sm">
          <p className="truncate font-medium">{profile?.full_name || 'Usuário'}</p>
          <p className="mb-2 text-xs text-slate-400">{isAdmin ? 'Administrador' : 'Gestor de loja'}</p>
          <Button variant="ghost" className="w-full justify-start text-white hover:bg-white/10" onClick={() => void signOut()}>
            <LogOut className="size-4" aria-hidden /> Sair
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  )
}
