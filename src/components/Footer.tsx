import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'

export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-[840px] px-3 pb-8 pt-2 sm:px-5">
      <div className="neu-divider" aria-hidden="true" />
      <div className="flex flex-col items-center justify-between gap-2 pt-4 text-[11px] text-[color:var(--text-secondary)] sm:flex-row">
        <span className="inline-flex items-center gap-2 font-medium">
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="absolute inset-0 rounded-full bg-[var(--accent)] opacity-30 blur-[2px]" />
            <span className="relative h-2 w-2 rounded-full bg-[var(--accent)]" />
          </span>
          Smart Suggestion Box
        </span>
        <Link
          to="/admin/login"
          className="inline-flex items-center gap-1 font-semibold text-[color:var(--accent-ink)] underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
        >
          Admin access
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </footer>
  )
}
