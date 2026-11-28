import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageSquarePlus, Search, Shield, Home, Menu, X } from 'lucide-react'

const navLinks = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/submit', label: 'Submit Suggestion', icon: MessageSquarePlus },
  { to: '/track', label: 'Track Status', icon: Search },
  { to: '/admin/login', label: 'Admin', icon: Shield },
]

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <nav className="border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto w-full max-w-[840px] px-3 sm:px-5">
        <div className="flex h-16 items-center justify-between">
          <Link to="/" className="flex min-w-0 items-center gap-2.5" onClick={() => setMenuOpen(false)}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-500/20">
              <MessageSquarePlus className="h-4 w-4" />
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-slate-900 sm:text-base">
              Smart Suggestion Box
            </span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            {navLinks.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700"
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            className="btn btn-ghost p-2 md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-slate-200/80 bg-white">
          <div className="mx-auto flex w-full max-w-[840px] flex-col gap-1 px-3 py-3 sm:px-5">
            {navLinks.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </nav>
  )
}
