import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search, MessageSquare, MessageSquarePlus, AlertCircle, ShieldCheck,
  UserRound, BriefcaseBusiness, Send, Home, Menu, X, Moon, Sun,
  Check, Inbox, Lock
} from 'lucide-react'
import NotificationBell from '../components/NotificationBell'
import { formatDate } from '../utils/helpers'
import { STATUS_LABELS } from '../types'
import type { SuggestionStatus } from '../types'
import { useCategories } from '../hooks/useCategories'
import { useSuggestionTracker } from '../hooks/useSuggestionTracker'
import type { TrackedSuggestion } from '../hooks/useSuggestionTracker'
import { SuggestionForm } from './SubmitSuggestion'

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'


type StepState = 'done' | 'current' | 'upcoming' | 'rejected'

interface ProgressStep {
  label: string
  desc: string
  state: StepState
}

function getProgressSteps(status: SuggestionStatus, closedAt: string | null): ProgressStep[] {
  if (status === 'rejected') {
    return [
      { label: 'Submitted', desc: 'We received your suggestion.', state: 'done' },
      { label: 'Under review', desc: 'Management reviewed it.', state: 'done' },
      { label: 'Not approved', desc: 'Closed with a reason in the conversation.', state: 'rejected' }
    ]
  }

  const inReview = status === 'submitted' || status === 'under_review'
  const decided = status === 'accepted' || status === 'in_progress'
  const resolved = Boolean(closedAt)

  return [
    { label: 'Submitted', desc: 'We received your suggestion.', state: 'done' },
    { label: 'Under review', desc: 'Management is evaluating it.', state: inReview ? 'current' : 'done' },
    { label: 'In progress', desc: 'Accepted and being worked on.', state: decided ? (resolved ? 'done' : 'current') : 'upcoming' },
    { label: 'Resolved', desc: 'Final outcome shared.', state: resolved ? 'done' : 'upcoming' }
  ]
}


export default function StaffWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { categoryLabels } = useCategories()
  const [mainTab, setMainTab] = useState<'track' | 'submit'>(() => searchParams.get('tab') === 'submit' ? 'submit' : 'track')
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
    markConversationRead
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
  const initialChatOpen = searchParams.get('chat') === '1'
  const lastAppliedReference = useRef('')

  const applyFound = useCallback((found: TrackedSuggestion) => {
    lastAppliedReference.current = found.reference_number
    setSearchParams({ ref: found.reference_number })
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

  useEffect(() => {
    if (suggestion) void markConversationRead()
  }, [suggestion?.reference_number, markConversationRead])

  useEffect(() => {
    if (
      initialChatOpen &&
      initialReference &&
      suggestion?.reference_number === initialReference
    ) {
      setReplyOpen(true)
    }
  }, [initialChatOpen, initialReference, suggestion?.reference_number])

  useEffect(() => {
    if (!replyOpen) return
    const el = conversationRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [replyOpen, conversationRef])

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
    await sendReply()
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
    setReplyOpen(false)
    setReferenceNumber(referenceNumber)
    setSearchParams({ ref: referenceNumber })
  }

  const renderSearch = () => (
    <div className="flex justify-center">
      <div className="neu-panel sw-search-card shrink-0">
        <form onSubmit={handleSearch} className="flex items-center justify-center gap-2">
          <div className="sw-search-field">
            <Search className="h-4 w-4" aria-hidden="true" />
            <label htmlFor="staff-workspace-reference" className="sr-only">Reference number</label>
            <input
              id="staff-workspace-reference"
              type="text"
              value={referenceNumber}
              onChange={(event) => setReferenceNumber(event.target.value)}
              placeholder="Reference number"
              className="sw-search-input"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className={`btn btn-primary gap-1.5 px-4 py-2 text-xs ${FOCUS_RING}`}
          >
            {loading ? (
              <span className="spinner" aria-hidden="true" />
            ) : (
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Open
          </button>
        </form>
      </div>
    </div>
  )

  const renderSkeleton = () => (
    <div className="sw-grid" aria-hidden="true">
      <div className="neu-panel p-4">
        <div className="sw-skeleton h-4 w-24" />
        <div className="sw-skeleton mt-3 h-6 w-3/4" />
        <div className="sw-skeleton mt-2 h-3 w-1/2" />
        <div className="mt-5 space-y-3">
          <div className="sw-skeleton h-3 w-full" />
          <div className="sw-skeleton h-3 w-5/6" />
          <div className="sw-skeleton h-3 w-2/3" />
        </div>
        <div className="mt-6 space-y-4">
          <div className="sw-skeleton h-10 w-full" />
          <div className="sw-skeleton h-10 w-full" />
          <div className="sw-skeleton h-10 w-full" />
        </div>
      </div>
      <div className="neu-panel p-4">
        <div className="sw-skeleton h-4 w-32" />
        <div className="mt-6 space-y-3">
          <div className="sw-skeleton h-16 w-2/3" />
          <div className="sw-skeleton ml-auto h-14 w-1/2" />
          <div className="sw-skeleton h-16 w-3/5" />
          <div className="sw-skeleton ml-auto h-12 w-1/3" />
        </div>
      </div>
    </div>
  )

  const renderEmpty = () => (
    <div className="neu-panel sw-empty">
      <span className="sw-empty__icon">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </span>
      <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
        Open a suggestion to get started
      </h2>
      <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-[var(--text-secondary)]">
        Enter the reference number you received after submitting. You can follow its
        progress and continue the conversation with management here.
      </p>
      <div className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-1.5">
        <span className="sw-chip">Submitted</span>
        <span className="sw-chip">Under review</span>
        <span className="sw-chip">In progress</span>
        <span className="sw-chip">Resolved</span>
      </div>
    </div>
  )

  const renderDetail = (className = '', wide = false) => {
    const s = suggestion!
    const steps = getProgressSteps(s.status as SuggestionStatus, s.closed_at)

    return (
      <section className={`neu-panel sw-detail${wide ? ' sw-detail--wide' : ''} ${className}`}>
        <div className="sw-panel-head">
          <span className="sw-panel-icon">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <p className="sw-kicker">Active request</p>
            </div>
            <h2 className="mt-1 break-words text-[15px] font-bold leading-snug text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {s.title}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="sw-ref text-[11px] text-[var(--text-muted)]">#{s.reference_number}</span>
              <span className="sw-chip">{categoryLabels[s.category] || 'Other'}</span>
            </div>
          </div>
          {!replyOpen && (
            <button
              type="button"
              onClick={() => setReplyOpen(true)}
              className={`btn btn-primary flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs ${FOCUS_RING}`}
            >
              {s.closed_at ? (
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {s.closed_at ? 'View' : 'Reply'}
            </button>
          )}
        </div>

        <div className="sw-detail-body chat-scroll">
          <div className="mx-auto w-full max-w-3xl">
            <div className={`sw-section ${replyOpen ? 'text-left' : 'text-center'}`}>
              <p className="sw-label">Progress</p>
              <ol className="sw-steps mt-4">
                {steps.map((step) => (
                  <li key={step.label} className={`sw-step sw-step--${step.state}`}>
                    <span className="sw-step__dot">
                      {step.state === 'done' ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : step.state === 'rejected' ? (
                        <X className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="sw-step__label">{step.label}</p>
                      <p className="sw-step__desc">{step.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>


            {s.resolution_summary && (
              <div className={`sw-section ${replyOpen ? 'text-left' : 'text-center'}`}>
                <p className="sw-label">Final outcome</p>
                <p className="sw-value">{s.resolution_summary}</p>
              </div>
            )}

            <div className={`sw-section ${replyOpen ? 'text-left' : 'text-center'}`}>
              <p className="sw-label">Description</p>
              <p className="sw-value">{s.description}</p>
            </div>

            <div className={`sw-section grid grid-cols-2 gap-3 ${replyOpen ? 'text-left' : 'text-center'}`}>
              <div>
                <p className="sw-label">Submitted</p>
                <p className="mt-1 text-[12px] font-semibold text-[var(--text-primary)]">
                  {formatDate(s.created_at)}
                </p>
              </div>
              <div>
                <p className="sw-label">Identity</p>
                <p className="mt-1 text-[12px] font-semibold text-[var(--text-primary)]">
                  {s.anonymous ? 'Anonymous' : 'Named'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const renderThread = (className = '') => {
    const s = suggestion!
    return (
      <section className={`neu-panel sw-thread ${className}`}>
        <div className="sw-panel-head">
          <span className="sw-panel-icon">
            <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="sw-kicker">Conversation</p>
            <h2 className="mt-1 text-[15px] font-bold leading-snug text-[var(--text-primary)]">Messages</h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              {responses.length} {responses.length === 1 ? 'reply' : 'replies'} · updates automatically
            </p>
          </div>
          {s.needs_staff_reply && !s.closed_at && (
            <span className="sw-status sw-status--under_review shrink-0">Action needed</span>
          )}
          <button
            type="button"
            onClick={() => setReplyOpen(false)}
            className={`btn btn-ghost flex shrink-0 items-center gap-1 px-2 py-1.5 text-xs ${FOCUS_RING}`}
            aria-label="Hide conversation"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Hide</span>
          </button>
        </div>

        <div ref={conversationRef} className="sw-thread-scroll chat-scroll">
          <div className={`relative pl-9 ${responses.length > 0 ? 'pb-2' : ''}`}>
            <span className="absolute left-0 top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--info-soft)] text-[var(--info-ink)]">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </span>
            {responses.length > 0 && (
              <span className="absolute bottom-0 left-[13px] top-8 w-px bg-[var(--border-strong)]" aria-hidden="true" />
            )}
            <div className="rounded-[6px] border border-l-4 border-l-[var(--border-strong)] border-[var(--border-light)] bg-[var(--surface)] p-2.5">
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Your suggestion</p>
                <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(s.created_at)}</span>
              </div>
              <p className="whitespace-pre-wrap break-words text-[12px] leading-snug text-[var(--text-primary)]">
                {s.description}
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
                    ? 'Your follow-up'
                    : isAccepted || isRejected
                      ? 'Management decision'
                      : 'Management reply'
              const RoleIcon = isStaff ? UserRound : BriefcaseBusiness
              const StatusIcon = isClarification || isStatusUpdate ? AlertCircle : RoleIcon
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
                        : 'border-[var(--violet)] border-l-4 border-l-[var(--violet)] bg-[var(--violet-soft)]'
              return (
                <div key={response.id} className={`relative pl-9 ${index < responses.length - 1 ? 'pb-2' : ''}`}>
                  <span className={`absolute left-0 top-0.5 flex h-7 w-7 items-center justify-center rounded-full border bg-[var(--surface)] ${isStaff ? 'border-[var(--border-strong)] bg-[var(--info-soft)] text-[var(--info-ink)]' : 'border-[var(--violet)] bg-[var(--violet-soft)] text-[var(--violet-ink)]'}`}>
                    <RoleIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {index < responses.length - 1 && (
                    <span className="absolute bottom-0 left-[13px] top-8 w-px bg-[var(--border-strong)]" aria-hidden="true" />
                  )}
                  <div className={`rounded-[6px] border p-2.5 ${tone}`}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                        <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{title}</span>
                      </p>
                      <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(response.created_at)}</span>
                    </div>
                    {(isAccepted || isRejected) && (
                      <span className={`neu-badge ${isAccepted ? 'neu-badge--success' : 'neu-badge--danger'}`}>
                        {isAccepted ? 'Accepted' : 'Rejected'}
                      </span>
                    )}
                    {isClarification && (
                      <span className="neu-badge neu-badge--warning">Action needed from you</span>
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

        {s.closed_at ? (
          <div className="sw-note flex items-center gap-2">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            This conversation is closed and read-only.
          </div>
        ) : (
          <form onSubmit={handleReply} className="sw-composer">
            <div className="sw-composer-field">
              <label htmlFor="staff-workspace-reply" className="sr-only">Reply to management</label>
              <textarea
                id="staff-workspace-reply"
                rows={2}
                value={replyText}
                onChange={(event) => setReplyText(event.target.value)}
                placeholder="Write a reply to management..."
                className="sw-textarea"
              />
              <button
                type="submit"
                disabled={replyLoading || !replyText.trim()}
                aria-busy={replyLoading}
                className={`btn btn-primary h-9 shrink-0 px-3 text-xs ${FOCUS_RING}`}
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
              <p className="flex items-center gap-1 text-[11px] text-[var(--danger-ink)]" role="alert" aria-live="assertive">
                <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                {replyError}
              </p>
            )}
          </form>
        )}
      </section>
    )
  }

  const renderTrack = () => (
    <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
      {renderSearch()}

      {(error || responsesError) && (
        <div className="mt-3 space-y-2">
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

      {loading ? (
        renderSkeleton()
      ) : suggestion ? (
        replyOpen ? (
          <div className="sw-grid lg:min-h-0 lg:flex-1">
            <div className="hidden min-h-0 min-w-0 lg:block">
              {renderDetail()}
            </div>
            <div className="min-h-0 min-w-0">
              {renderThread()}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
            {renderDetail('', true)}
          </div>
        )
      ) : (
        renderEmpty()
      )}
    </div>
  )

  const renderSubmit = () => (
    <div className="neu-panel mt-4 overflow-hidden">
      <div className="sw-panel-head">
        <span className="sw-panel-icon">
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="sw-kicker">New submission</p>
          <h2 className="mt-1 text-[15px] font-bold leading-snug text-[var(--text-primary)]">
            Share a suggestion
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Submit an idea and track it right here with its reference number.
          </p>
        </div>
      </div>
      <div className="p-4 sm:p-6">
        <SuggestionForm compact onSubmitted={handleSubmitted} />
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
          className={`fixed inset-0 z-30 bg-[rgba(20,28,26,0.45)] lg:hidden ${FOCUS_RING}`}
        />
      )}

      <aside className={`neu-nav fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-[var(--border-light)] transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-[var(--border-strong)] px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-bold tracking-tight text-[var(--text-primary)]">
              Smart Suggestion Box
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Staff workspace
            </span>
          </span>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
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
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Workspace
          </p>
          <nav className="space-y-1">
            <div className="relative flex items-center gap-2.5 rounded-xl bg-[var(--primary-soft)] px-3 py-2.5 text-[13px] font-semibold text-[var(--primary)]">
              <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[var(--primary)]" aria-hidden="true" />
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              Staff workspace
            </div>
            <Link
              to="/staff/workspace?tab=submit"
              onClick={() => setSidebarOpen(false)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
            >
              <MessageSquarePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Submit suggestion
            </Link>
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
            >
              <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
              Back to site
            </Link>
          </nav>

          <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Appearance
          </p>
          <button
            type="button"
            onClick={() => {
              setDarkMode(!darkMode)
              setSidebarOpen(false)
            }}
            aria-pressed={darkMode}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
          >
            {darkMode ? (
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {darkMode ? 'Light mode' : 'Dark mode'}
          </button>
        </div>

        <div className="border-t border-[var(--border-light)] p-3">
          <div className="rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3 py-2.5">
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

      <div className={`min-w-0 ${mainTab === 'track' ? 'lg:flex lg:h-screen lg:flex-col lg:overflow-hidden' : ''} ${sidebarCollapsed ? 'lg:pl-0' : 'lg:pl-[248px]'}`}>
        {sidebarCollapsed && (
          <div className="fixed left-3 top-3 z-30 hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Show navigation"
              aria-expanded={false}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-light)] bg-[var(--surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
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

        <main id="main-content" className={`page mx-auto flex w-full min-w-0 max-w-[1120px] flex-col px-3 py-3 sm:px-5 sm:py-4 ${mainTab === 'track' ? 'lg:min-h-0 lg:flex-1' : ''}`}>
          <div className="flex shrink-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="ql-kicker">Staff workspace</p>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[1.65rem] sm:leading-tight">Track &amp; submit suggestions</h1>
            </div>
            {suggestion && (
              <span className={`sw-status sw-status--${suggestion.status} mt-1 shrink-0`}>
                {STATUS_LABELS[suggestion.status as SuggestionStatus] || 'Unknown'}
              </span>
            )}
          </div>

          <div className="mt-2 flex shrink-0 gap-5 border-b border-[var(--border-light)]" role="tablist" aria-label="Workspace section">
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
                className={`-mb-px flex items-center gap-1.5 border-b-2 px-1 py-2.5 text-sm font-medium transition-colors duration-150 ${FOCUS_RING} ${
                  mainTab === tab.key
                    ? 'border-[var(--primary)] text-[var(--primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <tab.icon className="h-4 w-4" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </div>

          {mainTab === 'track' ? renderTrack() : renderSubmit()}
        </main>
      </div>
    </div>
  )
}
