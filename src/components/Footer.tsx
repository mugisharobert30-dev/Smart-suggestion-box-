import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-[840px] px-3 pb-8 pt-2 sm:px-5">
      <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-[11px] text-slate-400 sm:flex-row">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Smart Suggestion Box
        </span>
        <Link
          to="/admin/login"
          className="font-medium text-slate-500 hover:text-blue-600"
        >
          Admin access
        </Link>
      </div>
    </footer>
  )
}
