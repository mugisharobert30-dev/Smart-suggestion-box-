import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Inbox,
  ListChecks,
  MessageSquarePlus,
  MessageSquareReply,
  RefreshCw,
  Search,
} from 'lucide-react'
import { fetchMySuggestions, readMyReferences, type MySuggestion } from '../lib/mySuggestions'
import { useCategories } from '../hooks/useCategories'
import { formatDate } from '../utils/helpers'
import { STATUS_LABELS } from '../types'
import type { SuggestionStatus } from '../types'

function StatusPill({ status }: { status: string }) {
  const key = status as SuggestionStatus
  const label = STATUS_LABELS[key] || 'Submitted'
  return <span className={`sw-status sw-status--${key}`}>{label}</span>
}

function SuggestionCard({ suggestion, categoryLabel }: { suggestion: MySuggestion; categoryLabel: string }) {
  return (
    <article className="group flex flex-col gap-3 rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] p-4 shadow-[var(--shadow-soft)] transition-all duration-150 hover:border-[var(--accent-border)] hover:shadow-[var(--shadow-card)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
            {suggestion.title}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-muted)]">
            <span className="font-mono tracking-wide text-[var(--text-secondary)]">{suggestion.reference_number}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDate(suggestion.created_at)}</span>
            <span aria-hidden="true">·</span>
            <span>{categoryLabel}</span>
          </div>
        </div>
        <StatusPill status={suggestion.status} />
      </div>

      <p className="line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {suggestion.description}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
        {suggestion.managementResponded ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--success-ink)]">
            <MessageSquareReply className="h-3.5 w-3.5" aria-hidden="true" />
            Management responded
            {suggestion.pending_staff_messages > 0 && (
              <span className="ml-0.5 rounded-full bg-[var(--success)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--solid-ink)]">
                New
              </span>
            )}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
            <Inbox className="h-3.5 w-3.5" aria-hidden="true" />
            Awaiting response
          </span>
        )}

        <Link
          to={`/track?ref=${encodeURIComponent(suggestion.reference_number)}`}
          className="btn btn-secondary gap-1.5 text-[13px]"
        >
          Track Suggestion
          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  )
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)]" aria-hidden="true">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="sw-skeleton h-4 w-2/3" />
          <div className="sw-skeleton mt-2 h-3 w-1/2" />
        </div>
        <div className="sw-skeleton h-6 w-20 rounded-full" />
      </div>
      <div className="sw-skeleton mt-4 h-3 w-full" />
      <div className="sw-skeleton mt-2 h-3 w-4/5" />
      <div className="sw-skeleton mt-4 h-9 w-full rounded-xl" />
    </div>
  )
}

export default function MySuggestions() {
  const { categoryLabels } = useCategories()
  const [loading, setLoading] = useState(true)
  const [items, setItems] = useState<MySuggestion[]>([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const refs = readMyReferences()
      const data = await fetchMySuggestions(refs)
      setItems(data)
    } catch {
      setError('We could not load your suggestions right now. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <main className="w-full">
      <div className="mx-auto w-full max-w-[1080px] px-4 py-8 sm:px-6 sm:py-10">
        <header className="mb-6 flex flex-col gap-3 border-b border-[var(--border-light)] pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Staff
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[1.7rem]">
              My Suggestions
            </h1>
            <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Every suggestion you submitted from this device, with its latest status and conversation.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link to="/track" className="btn btn-secondary gap-1.5 text-[13px]">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Track by reference
            </Link>
            <button type="button" onClick={() => void load()} className="btn btn-secondary gap-1.5 text-[13px]" disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <Link to="/submit" className="btn btn-primary gap-1.5 text-[13px]">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              New suggestion
            </Link>
          </div>
        </header>

        {error && (
          <div className="alert alert--error mb-5" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid gap-4">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-14 text-center shadow-[var(--shadow-soft)]">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
              <ListChecks className="h-7 w-7" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">No suggestions yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Suggestions you submit will appear here. Already have a reference number?
              Open your workspace to track it.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
              <Link to="/submit" className="btn btn-primary gap-1.5">
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                Submit a suggestion
              </Link>
              <Link to="/track" className="btn btn-secondary gap-1.5">
                <Search className="h-4 w-4" aria-hidden="true" />
                Track by reference
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            {items.map((suggestion) => (
              <SuggestionCard
                key={suggestion.id}
                suggestion={suggestion}
                categoryLabel={categoryLabels[suggestion.category] || 'Other'}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
