import { Link } from 'react-router-dom'
import { ArrowUpRight, Inbox } from 'lucide-react'

export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-[1080px] px-4 pb-10 pt-6 sm:px-6">
      <div className="border-t border-[var(--border-light)] pt-5">
        <div className="flex flex-col items-start justify-between gap-3 text-[12px] text-[var(--text-secondary)] sm:flex-row sm:items-center">
          <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--accent-ink)]">
              <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            Smart Suggestion Box
          </span>

          <div className="flex items-center gap-4">
            <Link
              to="/my-suggestions"
              className="font-medium transition hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
            >
              My Suggestions
            </Link>
            <span className="h-3 w-px bg-[var(--border-strong)]" aria-hidden="true" />
            <Link
              to="/recipient/login"
              className="font-semibold text-[var(--accent-ink)] underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
            >
              Recipient access
            </Link>
            <span className="h-3 w-px bg-[var(--border-strong)]" aria-hidden="true" />
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-ink)] underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
            >
              Admin access
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
