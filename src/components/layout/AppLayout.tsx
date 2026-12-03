import {
  Calculator,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  Clock,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Store,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/app/auth'
import { IconButton, Menu } from '@/components/ui'

const groups = [
  {
    title: 'Operação',
    items: [
      { to: '/', label: 'Visão geral', icon: LayoutDashboard, end: true },
      { to: '/escalas', label: 'Escalas', icon: CalendarDays },
    ],
  },
  {
    title: 'Cadastros',
    items: [
      { to: '/lojas', label: 'Lojas', icon: Store },
      { to: '/turnos', label: 'Turnos', icon: Clock },
      { to: '/funcionarios', label: 'Funcionários', icon: Users },
    ],
  },
  {
    title: 'Apoio',
    items: [
      { to: '/simulador', label: 'Simulador 5x2', icon: Calculator },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
      { to: '/ajuda', label: 'Ajuda', icon: CircleHelp },
    ],
  },
] as { title: string; items: { to: string; label: string; icon: typeof Store; end?: boolean }[] }[]
const items = groups.flatMap((g) => g.items)

const STORAGE_KEY = 'jb-escalas:menu-recolhido'

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-control bg-brand text-caption font-bold text-ink">
        JB
      </span>
      {!compact && <span className="text-heading font-bold text-white">JB Escalas</span>}
    </div>
  )
}

function Nav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-2 py-2">
      {groups.map((g) => (
        <div key={g.title} className="pb-3">
          {!collapsed && <p className="px-3 pb-1 text-caption font-medium text-white/60">{g.title}</p>}
      {g.items.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          title={collapsed ? label : undefined}
          className={({ isActive }) =>
            `group relative flex min-h-10 items-center gap-3 rounded-control px-3 text-body transition-colors ${collapsed ? 'justify-center px-0' : ''} ${
              isActive ? 'bg-white/10 font-semibold text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r bg-brand" />}
              <Icon className="size-4 shrink-0" aria-hidden />
              {collapsed ? <span className="sr-only">{label}</span> : <span>{label}</span>}
            </>
          )}
        </NavLink>
      ))}
        </div>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const { profile, signOut, isAdmin } = useAuth()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(STORAGE_KEY) === '1')
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const current = items.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))?.label ?? (location.pathname === '/perfil' ? 'Meu perfil' : '')

  useEffect(() => localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0'), [collapsed])
  useEffect(() => setMobileOpen(false), [location.pathname])

  const initials = (profile?.full_name || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  return (
    <div className="flex h-full">
      {/* menu lateral (desktop) */}
      <aside
        aria-label="Navegação"
        className={`no-print hidden shrink-0 flex-col bg-ink transition-[width] md:flex ${collapsed ? 'w-16' : 'w-60'}`}
      >
        <div className={`flex h-14 items-center ${collapsed ? 'justify-center' : 'px-4'}`}>
          <Brand compact={collapsed} />
        </div>
        <Nav collapsed={collapsed} />
        <div className="border-t border-white/10 p-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-pressed={collapsed}
            className={`flex min-h-10 w-full items-center gap-3 rounded-control px-3 text-body text-slate-300 hover:bg-white/5 hover:text-white ${collapsed ? 'justify-center px-0' : ''}`}
          >
            {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
            {!collapsed && 'Recolher menu'}
          </button>
        </div>
      </aside>

      {/* menu (celular) */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fechar menu" className="absolute inset-0 bg-ink/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-ink">
            <div className="flex h-14 items-center justify-between px-4">
              <Brand />
              <IconButton label="Fechar menu" className="text-white hover:bg-white/10" onClick={() => setMobileOpen(false)}>
                <X className="size-5" aria-hidden />
              </IconButton>
            </div>
            <Nav collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4">
          <div className="flex items-center gap-2">
            <IconButton label="Abrir menu" className="md:hidden" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}>
              <MenuIcon className="size-5" aria-hidden />
            </IconButton>
            <span className="text-body font-semibold">{current}</span>
          </div>
          <div className="flex items-center gap-1">
          <NavLink to="/ajuda" aria-label="Ajuda" title="Ajuda" className="inline-flex size-10 items-center justify-center rounded-control text-muted-strong transition-colors hover:bg-surface-2 hover:text-fg">
            <CircleHelp className="size-5" aria-hidden />
          </NavLink>
          <Menu
            label="Menu do usuário"
            triggerLabel={null}
            items={[
              { label: 'Meu perfil', icon: <UserRound className="size-4" aria-hidden />, onSelect: () => navigate('/perfil') },
              { label: 'Sair', icon: <LogOut className="size-4" aria-hidden />, onSelect: () => void signOut() },
            ]}
            trigger={
              <>
                <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-ink text-caption font-semibold text-white">
                  {initials}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-body font-medium leading-tight">{profile?.full_name || 'Usuário'}</span>{' '}
                  <span className="block text-caption leading-tight text-muted">{isAdmin ? 'Administrador' : 'Gestor de loja'}</span>
                </span>
                <ChevronDown className="size-4 text-muted" aria-hidden />
                <span className="sr-only">(menu do usuário)</span>
              </>
            }
          />
          </div>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
          {/* cada página entra com um leve deslizar (chave = rota) */}
          <div key={location.pathname} className="animate-fade-up">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
