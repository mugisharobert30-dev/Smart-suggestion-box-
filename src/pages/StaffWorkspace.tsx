import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search, MessageSquare, MessageSquarePlus, AlertCircle, ShieldCheck,
  UserRound, Send, Home, Menu, X, Moon, Sun
} from 'lucide-react'
import NotificationBell from '../components/NotificationBell'
import { formatDate } from '../utils/helpers'
import { CATEGORY_LABELS, STATUS_LABELS, STATUS_COLORS } from '../types'
import type { SuggestionStatus } from '../types'
import { useSuggestionTracker } from '../hooks/useSuggestionTracker'
import type { TrackedSuggestion } from '../hooks/useSuggestionTracker'
import { SuggestionForm } from './SubmitSuggestion'

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

const STATUS_MEANINGS: Record<SuggestionStatus, string> = {
  submitted: 'Received. Waiting for management review.',
  under_review: 'Management is reviewing your suggestion.',
  accepted: 'Approved. Implementation is planned.',
  in_progress: 'Management is working on this.',
  rejected: 'Not approved at this time. Check the reply for the reason.'
}

function formatWorkspaceTime(value: string) {
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function StaffWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [mainTab, setMainTab] = useState<'track' | 'submit'>(() => searchParams.get('tab') === 'submit' ? 'submit' : 'track')
  const [activeTab, setActiveTab] = useState<'conversation' | 'details'>('conversation')
  const [replyOpen, setReplyOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const stored = localStorage.getItem('theme')
      if (stored === 'dark' || stored === 'light') {
        return stored === 'dark'
      }
    } catch {}
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })
  const {
    referenceNumber,
    setReferenceNumber,
    loading,
    error,
    suggestion,
    responses,
    responsesLoading,
    responsesError,
    replyText,
    setReplyText,
    replyLoading,
    replyError,
    conversationRef,
    lookup,
    sendReply,
    clear
  } = useSuggestionTracker()

  useEffect(() => {
    const theme = darkMode ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkMode ? '#202626' : '#ECE4D5')
    try {
      localStorage.setItem('theme', theme)
    } catch {}
  }, [darkMode])

  const initialReference = (searchParams.get('ref') || '').trim().toUpperCase()
  const lastAppliedReference = useRef('')

  const applyFound = useCallback((found: TrackedSuggestion) => {
    lastAppliedReference.current = found.reference_number
    setSearchParams({ ref: found.reference_number })
    setActiveTab('conversation')
    setReplyOpen(false)
  }, [setSearchParams])

  useEffect(() => {
    if (!initialReference || lastAppliedReference.current === initialReference) return
    lastAppliedReference.current = initialReference
    setReferenceNumber(initialReference)
    void lookup(initialReference).then((found) => {
      if (found) applyFound(found)
    })
  }, [initialReference, setReferenceNumber, lookup, applyFound])

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault()
    const found = await lookup()
    if (found) {
      applyFound(found)
    } else {
      setSearchParams({})
    }
  }

  const handleReply = async (event: FormEvent) => {
    event.preventDefault()
    const sent = await sendReply()
    if (sent) {
      setReplyOpen(false)
      setActiveTab('details')
    }
  }

  const handleClear = () => {
    clear()
    setSearchParams({})
    setActiveTab('conversation')
    setReplyOpen(false)
  }

  const switchMainTab = (tab: 'track' | 'submit') => {
    setMainTab(tab)
    const next = new URLSearchParams(searchParams)
    if (tab === 'submit') next.set('tab', 'submit')
    else next.delete('tab')
    setSearchParams(next)
  }

  const handleSubmitted = (referenceNumber: string) => {
    setMainTab('track')
    setActiveTab('conversation')
    setReferenceNumber(referenceNumber)
    setSearchParams({ ref: referenceNumber })
  }

  const toggleReply = () => {
    if (!suggestion) return
    const next = !replyOpen
    setReplyOpen(next)
    setActiveTab(next ? 'conversation' : 'details')
  }

  const renderConversation = () => (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1 sm:gap-1.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="section-title">Conversation</p>
        <button
          type="button"
          onClick={toggleReply}
          className={`btn btn-ghost h-7 px-2 text-[10px] ${FOCUS_RING}`}
        >
          <X className="h-3 w-3" aria-hidden="true" />
          Close
        </button>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-lg bg-[var(--surface-muted)] px-2.5 py-1.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Current status</p>
          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {STATUS_LABELS[suggestion!.status as SuggestionStatus] || 'Unknown'}
          </p>
        </div>
        <span className={`inline-flex items-center ${STATUS_COLORS[suggestion!.status as SuggestionStatus] || 'neu-badge'}`}>
          {STATUS_LABELS[suggestion!.status as SuggestionStatus] || 'Unknown'}
        </span>
      </div>

      {suggestion!.needs_staff_reply && !suggestion!.closed_at && (
        <div className="shrink-0 rounded-lg border border-[var(--warning)] bg-[var(--warning-soft)] px-2.5 py-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--warning-ink)]">Action needed</p>
          <p className="text-[11px] text-[var(--text-primary)]">Management needs your response.</p>
        </div>
      )}

      {suggestion!.closed_at && (
        <div className="shrink-0 rounded-lg border border-[var(--border-light)] bg-[var(--surface-muted)] px-2.5 py-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Final outcome</p>
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            {STATUS_LABELS[suggestion!.status as SuggestionStatus] || 'Closed'}
          </p>
          {suggestion!.resolution_summary && (
            <p className="mt-0.5 text-[10px] text-[var(--text-secondary)]">{suggestion!.resolution_summary}</p>
          )}
        </div>
      )}

      <div ref={conversationRef} className="chat-scroll neu-inset min-h-0 flex-1 space-y-2 overflow-y-auto p-2 sm:p-2.5">
        <div className={`relative pl-6 ${responses.length > 0 ? 'pb-2' : ''}`}>
          <span className="absolute left-0 top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-light)] bg-[var(--surface)] text-[var(--accent-ink)]">
            <UserRound className="h-2.5 w-2.5" aria-hidden="true" />
          </span>
          {responses.length > 0 && (
            <span className="absolute bottom-0 left-[7px] top-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
          )}
          <div className="rounded-xl border border-l-4 border-l-[var(--border-strong)] border-[var(--border-light)] bg-[var(--surface)] p-2.5 shadow-[var(--neu-shadow-sm)]">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Submitted by staff</p>
              <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(suggestion!.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-[12px] leading-snug text-[var(--text-primary)]">
              {suggestion!.description}
            </p>
          </div>
        </div>

        {responsesLoading ? (
          <p className="flex items-center justify-center gap-2 py-2 text-xs text-[var(--text-secondary)]">
            <span className="spinner" aria-hidden="true" />
            Loading conversation...
          </p>
        ) : responses.length === 0 ? (
          <p className="mx-auto w-fit rounded-full border border-[var(--border-light)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
            No replies yet. Management will review your suggestion soon.
          </p>
        ) : (
          responses.map((response, index) => {
            const isStaff = response.author_role === 'staff'
            const isAccepted = response.decision === 'accepted'
            const isRejected = response.decision === 'rejected'
            const isStatusUpdate = response.response_text.startsWith('Status changed to ')
            const isClarification = response.needs_staff_reply
            const title = isClarification
              ? 'Clarification requested'
              : isStatusUpdate
                ? 'Status update'
                : isStaff
                  ? 'Staff follow-up'
                  : isAccepted || isRejected
                    ? 'Management decision'
                    : 'Management reply'
            const Icon = isClarification || isStatusUpdate ? AlertCircle : isStaff ? UserRound : ShieldCheck
            const tone = isAccepted
              ? 'border-[var(--status-accepted-border)] border-l-4 border-l-[var(--status-accepted-ink)] bg-[var(--status-accepted-bg)]'
              : isRejected
                ? 'border-[var(--status-rejected-border)] border-l-4 border-l-[var(--status-rejected-ink)] bg-[var(--status-rejected-bg)]'
                : isClarification
                  ? 'border-[var(--warning)] border-l-4 border-l-[var(--warning)] bg-[var(--warning-soft)]'
                  : isStatusUpdate
                    ? 'border-[var(--border-strong)] border-l-4 border-l-[var(--warning)] bg-[var(--surface-muted)]'
                    : isStaff
                      ? 'border-[var(--border-light)] border-l-4 border-l-[var(--border-strong)] bg-[var(--surface)]'
                      : 'border-[var(--accent-border)] border-l-4 border-l-[var(--accent)] bg-[var(--primary-soft)]'
            return (
              <div key={response.id} className={`relative pl-6 ${index < responses.length - 1 ? 'pb-2' : ''}`}>
                <span className="absolute left-0 top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[var(--border-light)] bg-[var(--surface)] text-[color:var(--accent-ink)]">
                  <Icon className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                {index < responses.length - 1 && (
                  <span className="absolute bottom-0 left-[7px] top-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
                )}
                <div className={`rounded-xl border p-2.5 shadow-[var(--neu-shadow-sm)] ${tone}`}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{title}</p>
                    <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(response.created_at)}</span>
                  </div>
                  {(isAccepted || isRejected) && (
                    <span className={`neu-badge ${isAccepted ? 'neu-badge--success' : 'neu-badge--danger'}`}>
                      {isAccepted ? 'Accepted' : 'Rejected'}
                    </span>
                  )}
                  {isClarification && (
                    <span className="neu-badge neu-badge--warning">Your response is needed</span>
                  )}
                  {(isAccepted || isRejected) && (
                    <p className="mt-1 text-[10px] font-semibold text-[var(--text-secondary)]">Reason</p>
                  )}
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-snug text-[var(--text-primary)]">
                    {response.response_text}
                  </p>
                </div>
              </div>
            )
          })
        )}
      </div>

      {suggestion!.closed_at ? (
        <p className="mt-auto shrink-0 rounded-lg border border-[var(--border-light)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
          This conversation is closed and read-only.
        </p>
      ) : (
        <form onSubmit={handleReply} className="mt-auto shrink-0 space-y-1">
          <div className="neu-panel-sm flex items-end gap-1.5 p-1.5">
            <label htmlFor="staff-workspace-reply" className="sr-only">Reply to management</label>
            <textarea
              id="staff-workspace-reply"
              rows={2}
              value={replyText}
              onChange={(event) => setReplyText(event.target.value)}
              placeholder="Reply to management..."
              className="form-input h-12 min-h-[48px] flex-1 resize-none py-1.5 text-xs leading-snug"
            />
            <button
              type="submit"
              disabled={replyLoading || !replyText.trim()}
              aria-busy={replyLoading}
              className={`btn btn-primary h-8 shrink-0 px-2 text-xs ${FOCUS_RING}`}
            >
              {replyLoading ? (
                <span className="spinner" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Send
            </button>
          </div>
          {replyError && (
            <p className="flex items-center gap-1 text-[10px] text-[var(--danger-ink)]" role="alert" aria-live="assertive">
              <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
              {replyError}
            </p>
          )}
        </form>
      )}
    </div>
  )

  const renderSuggestionDetails = () => (
    <div className="neu-panel-sm workspace-side-panel flex min-h-0 min-w-0 flex-col p-2">
      <div className="chat-scroll h-full min-h-0 shrink-0 overflow-y-auto">
        {suggestion ? (
          <div className="neu-inset overflow-hidden">
            <div className="flex items-start gap-2.5 border-b border-[var(--border-light)] bg-[var(--surface)] px-3 py-2.5">
              <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Suggestion</p>
                <h2 className="mt-0.5 truncate text-[14px] font-bold leading-snug text-[var(--text-primary)]">
                  {suggestion.title}
                </h2>
                <p className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                  # {suggestion.reference_number}
                </p>
              </div>
                <button
                  type="button"
                  onClick={toggleReply}
                  aria-label={replyOpen ? 'Close chat' : suggestion.closed_at ? 'View conversation' : 'Reply to management'}
                  title={replyOpen ? 'Close chat' : suggestion.closed_at ? 'View conversation' : 'Reply to management'}
                  className={`btn btn-ghost h-7 w-7 shrink-0 p-0 ${FOCUS_RING}`}
                >
                  {replyOpen ? (
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : suggestion.closed_at ? (
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
            </div>

            <div className="space-y-2.5 p-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="neu-badge">
                  {CATEGORY_LABELS[suggestion.category as keyof typeof CATEGORY_LABELS] || 'Other'}
                </span>
                <span className="neu-badge">{suggestion.anonymous ? 'Anonymous' : 'Named'}</span>
                {suggestion.priority && <span className="neu-badge neu-badge--warning">Priority</span>}
              </div>

              <div className="rounded-xl border border-[var(--border-light)] bg-[var(--surface)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Status</p>
                  <span className={`inline-flex items-center ${STATUS_COLORS[suggestion.status as SuggestionStatus] || 'neu-badge'}`}>
                    {STATUS_LABELS[suggestion.status as SuggestionStatus] || 'Unknown'}
                  </span>
                </div>
                <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  <AlertCircle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                  {STATUS_MEANINGS[suggestion.status as SuggestionStatus] || 'Status is being reviewed.'}
                </p>
                <p className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                  Updated {formatWorkspaceTime(suggestion.updated_at || suggestion.created_at)}
                </p>
                {suggestion.needs_staff_reply && !suggestion.closed_at && (
                  <p className="mt-1.5 rounded-md bg-[var(--warning-soft)] px-1.5 py-1 text-[10px] font-semibold text-[var(--warning-ink)]">
                    Management needs your response.
                  </p>
                )}
              </div>

              {suggestion.resolution_summary && (
                <div className="rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Final outcome</p>
                  <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-primary)]">{suggestion.resolution_summary}</p>
                </div>
              )}

              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Description</p>
                <p className="whitespace-pre-wrap break-words rounded-xl border border-[var(--border-light)] bg-[var(--surface)] p-2.5 text-[12px] leading-relaxed text-[var(--text-primary)]">
                  {suggestion.description}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-[var(--surface-muted)] p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Submitted</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                    {formatDate(suggestion.created_at)}
                  </p>
                </div>
                <div className="rounded-lg bg-[var(--surface-muted)] p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Identity</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                    {suggestion.anonymous ? 'Anonymous' : 'Named'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <p className="empty-state">Check a reference number to view suggestion details</p>
        )}
      </div>
    </div>
  )

  return (
    <div className="app-shell min-h-screen">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className={`fixed inset-0 z-30 bg-[rgba(28,42,40,0.38)] backdrop-blur-[2px] lg:hidden ${FOCUS_RING}`}
        />
      )}

      <aside className={`neu-nav fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r-0 transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-[var(--border-strong)] px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--solid-ink)]">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
              Smart Suggestion Box
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Staff Workspace
            </span>
          </span>
          <div className="ml-auto">
            <NotificationBell />
          </div>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false)
              setSidebarCollapsed(true)
            }}
            aria-label="Hide navigation"
            className={`btn btn-ghost p-2 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Workspace
          </p>
          <div className="relative flex items-center gap-2.5 rounded-xl bg-[var(--primary-soft)] px-3 py-2.5 text-[13px] font-semibold text-[var(--primary)]">
            <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[var(--primary)]" aria-hidden="true" />
            <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
            Staff Workspace
          </div>
          <div className="mt-1 space-y-1">
            <Link
              to="/staff/workspace?tab=submit"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary)] hover:text-[var(--solid-ink)] ${FOCUS_RING}`}
            >
              <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Submit Suggestion
            </Link>
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary)] hover:text-[var(--solid-ink)] ${FOCUS_RING}`}
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              Back to Site
            </Link>
          </div>

          <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Actions
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setDarkMode(!darkMode)
                setSidebarOpen(false)
              }}
              aria-pressed={darkMode}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--primary)] hover:text-[var(--solid-ink)] ${FOCUS_RING}`}
            >
              {darkMode ? (
                <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>
          </div>
        </div>

        <div className="border-t border-[var(--border-strong)] p-3">
          <div className="neu-inset-sm px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
              Reference-based access
            </p>
            <p className="mt-1 text-[10px] leading-snug text-[var(--text-secondary)]">
              No sign-in required. Keep your reference number private.
            </p>
          </div>
        </div>
      </aside>

      <div className={`min-w-0 ${sidebarCollapsed ? 'lg:pl-0' : 'lg:pl-[248px]'}`}>
        {sidebarCollapsed && (
          <div className="fixed left-3 top-3 z-30 hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Show navigation"
              aria-expanded={false}
              className={`flex h-9 w-9 items-center justify-center rounded-xl neu-panel-sm text-[var(--text-primary)] transition hover:-translate-y-px ${FOCUS_RING}`}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <NotificationBell />
          </div>
        )}

        <div className="neu-nav flex h-16 items-center gap-3 px-3 sm:px-5 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            className={`btn btn-ghost p-2 ${FOCUS_RING}`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Staff Workspace
          </span>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </div>

        <main id="main-content" className="page mx-auto flex w-full min-w-0 max-w-[880px] flex-col px-3 py-4 sm:px-4 sm:py-6">
          <div className="mb-3 min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">Staff Workspace</h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Check a reference number and continue the conversation with management.
            </p>
          </div>

          <div className="neu-inset mb-3 flex w-full max-w-sm gap-1 p-1" role="tablist" aria-label="Workspace section">
            {([
              { key: 'track', label: 'Track', icon: Search },
              { key: 'submit', label: 'Submit', icon: MessageSquarePlus }
            ] as const).map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={mainTab === tab.key}
                onClick={() => switchMainTab(tab.key)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${FOCUS_RING} ${
                  mainTab === tab.key
                    ? 'neu-panel-sm text-[var(--accent-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <tab.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </div>

          {mainTab === 'track' ? (
            <div className="staff-workspace-shell workspace-shell flex h-[560px] min-w-0 flex-col overflow-hidden">
              <div className="workspace-header flex shrink-0 flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
              <div className="min-w-0">
                <p className="section-title">{suggestion ? suggestion.title : 'Conversation'}</p>
                <p className="truncate text-[11px] text-[var(--text-secondary)]">
                  {suggestion
                    ? `${STATUS_LABELS[suggestion.status as SuggestionStatus] || 'Unknown'} · ${CATEGORY_LABELS[suggestion.category as keyof typeof CATEGORY_LABELS] || 'Other'} · Updated ${formatWorkspaceTime(suggestion.updated_at || suggestion.created_at)}`
                    : 'Enter a reference number to open the conversation'}
                </p>
              </div>
              <form onSubmit={handleSearch} className="flex w-full shrink-0 items-center gap-1.5 sm:w-auto">
                <input
                  id="staff-workspace-reference"
                  type="text"
                  value={referenceNumber}
                  onChange={(event) => setReferenceNumber(event.target.value)}
                  placeholder="Reference number"
                  aria-label="Reference number"
                  className="form-input h-8 w-full min-w-0 text-xs uppercase sm:w-[190px]"
                />
                <button
                  type="submit"
                  disabled={loading}
                  aria-busy={loading}
                  className={`btn btn-primary h-8 shrink-0 px-2 text-xs ${FOCUS_RING}`}
                >
                  {loading ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : (
                    <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Open
                </button>
                {(suggestion || referenceNumber) && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear reference number"
                    className={`btn btn-ghost h-8 shrink-0 px-2 text-xs ${FOCUS_RING}`}
                  >
                    Clear
                  </button>
                )}
              </form>
            </div>

            {(error || responsesError) && (
              <div className="space-y-2 px-3 pt-2 sm:px-4">
                {error && (
                  <div className="alert alert--error" role="alert" aria-live="assertive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{error}</p>
                  </div>
                )}
                {responsesError && (
                  <div className="alert alert--error" role="alert" aria-live="assertive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{responsesError}</p>
                  </div>
                )}
              </div>
            )}

            {replyOpen && suggestion && (
              <div className="mx-3 mt-3 flex gap-1 neu-inset p-1 sm:mx-4 lg:hidden">
                {([
                  { key: 'details', label: 'Details' },
                  { key: 'conversation', label: 'Conversation' }
                ] as const).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    aria-pressed={activeTab === tab.key}
                    className={`min-w-fit flex-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition sm:px-3 sm:text-sm ${FOCUS_RING} ${
                      activeTab === tab.key
                        ? 'neu-panel-sm text-[var(--accent-ink)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className={`workspace-panels-area hidden h-[480px] min-w-0 gap-1 overflow-x-hidden p-1 sm:gap-1.5 sm:p-1.5 lg:grid ${replyOpen && suggestion ? 'lg:grid-cols-[minmax(220px,0.55fr)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1fr)]'}`}>
              {renderSuggestionDetails()}
              {replyOpen && suggestion && renderConversation()}
            </div>

            <div className="workspace-panels-area flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden p-1 sm:p-1.5 lg:hidden">
              {replyOpen && suggestion && activeTab === 'conversation'
                ? renderConversation()
                : renderSuggestionDetails()}
            </div>
            </div>
          ) : (
            <div className="staff-workspace-shell workspace-shell flex h-[560px] min-w-0 flex-col overflow-hidden">
              <div className="workspace-header flex shrink-0 items-center px-3 py-2.5 sm:px-4">
                <div className="min-w-0">
                  <p className="section-title">Submit a Suggestion</p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    Share a new idea and track it here with its reference number.
                  </p>
                </div>
              </div>
              <div className="workspace-panels-area h-[490px] p-1 sm:p-1.5">
                <div className="neu-panel-sm h-full min-h-0 overflow-y-auto p-3 sm:p-4">
                  <SuggestionForm compact onSubmitted={handleSubmitted} />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
