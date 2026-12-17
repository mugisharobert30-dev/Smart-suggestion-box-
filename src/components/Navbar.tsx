import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Inbox, ListChecks, MessageSquarePlus, Menu, X, Sun, Moon, Search } from 'lucide-react'
import NotificationBell from './NotificationBell'

const navLinks = [
  { to: '/', label: 'Home', icon: Inbox, end: true },
  { to: '/track', label: 'Track', icon: Search, end: false },
  { to: '/my-suggestions', label: 'My Suggestions', icon: ListChecks, end: false },
]

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]'

const navItemClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-w-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 ${focusRing} ${
    isActive
      ? 'bg-[var(--primary-soft)] font-semibold text-[var(--accent-ink)]'
      : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
  }`

function applyTheme(dark: boolean) {
  const theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#151A17' : '#F3F1EA')
  try {
    window.localStorage.setItem('theme', theme)
  } catch {
    return
  }
}

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return document.documentElement.dataset.theme === 'dark'
    } catch {
      return false
    }
  })

  useEffect(() => {
    applyTheme(darkMode)
  }, [darkMode])

  return (
    <nav className="sticky top-0 z-40 border-b border-[var(--border-light)] bg-[var(--surface)]">
      <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center gap-3 px-4 sm:px-6">
        <Link
          to="/"
          onClick={() => setMenuOpen(false)}
          className={`flex min-w-0 items-center gap-2.5 ${focusRing}`}
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--solid-ink)]">
            <Inbox className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="truncate text-sm font-bold tracking-tight text-[var(--text-primary)] sm:text-[15px]">
            Smart Suggestion Box
          </span>
        </Link>

        <div className="ml-auto hidden shrink-0 items-center gap-1 md:flex">
          {navLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={navItemClass}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}

          <button
            type="button"
            onClick={() => setDarkMode((value) => !value)}
            aria-pressed={darkMode}
            aria-label="Toggle dark mode"
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${focusRing}`}
          >
            {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          <NotificationBell />

          <Link to="/submit" className={`btn btn-primary ml-1 gap-1.5 ${focusRing}`}>
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            Submit
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          aria-controls="public-navigation-menu"
          className={`btn btn-ghost ml-auto shrink-0 p-2 md:hidden ${focusRing}`}
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      <div
        id="public-navigation-menu"
        className={menuOpen ? 'border-t border-[var(--border-light)] md:hidden' : 'hidden'}
      >
        <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-1 px-4 py-3 sm:px-6">
          {navLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={navItemClass}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
          <div className="mt-2 flex items-center gap-2">
            <Link
              to="/submit"
              onClick={() => setMenuOpen(false)}
              className="btn btn-primary flex-1 gap-1.5"
            >
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              Submit a suggestion
            </Link>
            <button
              type="button"
              onClick={() => setDarkMode((value) => !value)}
              aria-pressed={darkMode}
              aria-label="Toggle dark mode"
              className={`btn btn-secondary p-2 ${focusRing}`}
            >
              {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </nav>
  )
}
