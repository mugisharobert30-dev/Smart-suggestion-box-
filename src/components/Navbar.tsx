import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { MessageSquarePlus, MessageSquare, Search, Shield, Home, Inbox, Menu, X } from 'lucide-react'
import NotificationBell from './NotificationBell'

const navLinks = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/staff/workspace?tab=submit', label: 'Submit Suggestion', icon: MessageSquarePlus, end: false },
  { to: '/track', label: 'Track Status', icon: Search, end: true },
  { to: '/staff/workspace', label: 'Staff Workspace', icon: MessageSquare, end: true },
  { to: '/admin/login', label: 'Admin', icon: Shield, end: true },
]

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]'

const navItemClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-w-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-[13px] transition-colors duration-150 ${focusRing} ${
    isActive
      ? 'border-[var(--border-strong)] bg-[var(--surface)] font-semibold text-[color:var(--accent-ink)]'
      : 'border-transparent font-medium text-[color:var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[color:var(--text-primary)]'
  }`

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <nav className="neu-nav">
      <div className="mx-auto w-full max-w-[840px] px-3 sm:px-5">
        <div className="flex h-16 items-center justify-between gap-3">
          <Link
            to="/"
            onClick={() => setMenuOpen(false)}
            className={`flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3 ${focusRing}`}
          >
            <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
              <Inbox className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-[color:var(--text-primary)] sm:text-base">
              Smart Suggestion Box
            </span>
          </Link>

          <div className="hidden shrink-0 items-center gap-1 md:flex">
            {navLinks.map(({ to, label, icon: Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={navItemClass}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            aria-controls="public-navigation-menu"
            className={`btn btn-ghost shrink-0 p-2 md:hidden ${focusRing}`}
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <NotificationBell />
        </div>
      </div>

      <div
        id="public-navigation-menu"
        className={menuOpen ? 'border-b border-[var(--border-light)] bg-[var(--surface)] md:hidden' : 'hidden'}
      >
        <div className="mx-auto flex w-full max-w-[840px] flex-col gap-1 px-3 py-3 sm:px-5">
          {navLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMenuOpen(false)}
              className={navItemClass}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  )
}
