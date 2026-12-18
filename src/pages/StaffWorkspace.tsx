import { useCallback, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  BriefcaseBusiness,
  Check,
  ChevronRight,
  ListChecks,
  Lock,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { formatDate } from '../utils/helpers'
import { STATUS_LABELS } from '../types'
import type { SuggestionStatus } from '../types'
import { useCategories } from '../hooks/useCategories'
import { useSuggestionTracker } from '../hooks/useSuggestionTracker'
import type { TrackedSuggestion } from '../hooks/useSuggestionTracker'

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

function StatusPill({ status }: { status: string }) {
  const key = status as SuggestionStatus
  return <span className={`sw-status sw-status--${key}`}>{STATUS_LABELS[key] || 'Submitted'}</span>
}

export default function StaffWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { categoryLabels } = useCategories()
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

  const initialReference = (searchParams.get('ref') || '').trim().toUpperCase()
  const lastAppliedReference = useRef('')

  const applyFound = useCallback((found: TrackedSuggestion) => {
    lastAppliedReference.current = found.reference_number
    setSearchParams({ ref: found.reference_number })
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
    const el = conversationRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [responses, conversationRef, suggestion?.id, suggestion?.closed_at])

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

  const renderSearchCard = () => (
    <section className="card zoom-card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
          <Search className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Open a suggestion</h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
            Enter the reference number you received after submitting.
          </p>
        </div>
      </div>

      <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="staff-workspace-reference" className="sr-only">Reference number</label>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            id="staff-workspace-reference"
            type="text"
            value={referenceNumber}
            onChange={(event) => setReferenceNumber(event.target.value)}
            placeholder="e.g. SG-240114-ABCDEFGH"
            autoCapitalize="characters"
            className="form-input pl-9 font-mono tracking-wide"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className={`btn btn-primary shrink-0 gap-1.5 ${FOCUS_RING}`}
        >
          {loading ? <span className="spinner" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
          Open
        </button>
      </form>

      <div className="neu-inset-sm flex items-start gap-2 p-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-ink)]" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
          No sign-in required. Keep your reference number private — anyone with it can view
          the conversation and reply.
        </p>
      </div>
    </section>
  )

  const renderInfoCard = () => (
    <section className="zoom-card flex flex-col gap-4 rounded-2xl border border-[var(--border-light)] bg-[var(--surface-muted)] p-5 sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-[var(--text-primary)]">What you can do here</h2>
        <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          Follow your suggestion from start to finish.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {[
          'See the current status and full progress',
          'Read every reply from management',
          'Send follow-up messages and answers',
        ].map((item) => (
          <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[var(--text-primary)]">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--accent-ink)]">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
            {item}
          </li>
        ))}
      </ul>
      <Link to="/my-suggestions" className={`btn btn-secondary justify-between gap-2 ${FOCUS_RING}`}>
        <span className="inline-flex items-center gap-2">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          My Suggestions
        </span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  )

  const renderDetails = (s: TrackedSuggestion) => {
    const steps = getProgressSteps(s.status as SuggestionStatus, s.closed_at)
    return (
      <section className="card zoom-card flex flex-col gap-5 p-5 sm:p-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">Suggestion details</p>
          <h2 className="mt-1.5 break-words text-lg font-semibold leading-snug text-[var(--text-primary)] [overflow-wrap:anywhere]">
            {s.title}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusPill status={s.status} />
            <span className="font-mono text-[11px] text-[var(--text-muted)]">{s.reference_number}</span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-[var(--border-subtle)] py-4">
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Submitted</dt>
            <dd className="mt-1 text-[12px] font-medium text-[var(--text-primary)]">{formatDate(s.created_at)}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Category</dt>
            <dd className="mt-1 text-[12px] font-medium text-[var(--text-primary)]">{categoryLabels[s.category] || 'Other'}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Identity</dt>
            <dd className="mt-1 text-[12px] font-medium text-[var(--text-primary)]">{s.anonymous ? 'Anonymous' : 'Named'}</dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Last update</dt>
            <dd className="mt-1 text-[12px] font-medium text-[var(--text-primary)]">{formatDate(s.updated_at)}</dd>
          </div>
        </dl>

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Description</p>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">
            {s.description}
          </p>
        </div>

        {s.resolution_summary && (
          <div className="rounded-xl border border-[var(--status-accepted-border)] bg-[var(--status-accepted-bg)] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--status-accepted-ink)]">Final outcome</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {s.resolution_summary}
            </p>
          </div>
        )}

        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Progress</p>
          <ol className="mt-3 flex flex-col gap-0">
            {steps.map((step, index) => (
              <li key={step.label} className="relative flex gap-3 pb-4 last:pb-0">
                {index < steps.length - 1 && (
                  <span
                    className={`absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 ${step.state === 'done' ? 'bg-[var(--primary)]' : 'bg-[var(--border-light)]'}`}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`relative z-[1] flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                    step.state === 'done'
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--solid-ink)]'
                      : step.state === 'current'
                        ? 'border-[var(--primary)] bg-[var(--surface)] text-[var(--primary)] ring-4 ring-[var(--accent-veil)]'
                        : step.state === 'rejected'
                          ? 'border-[var(--status-rejected-ink)] bg-[var(--status-rejected-ink)] text-[var(--solid-ink)]'
                          : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)]'
                  }`}
                >
                  {step.state === 'done' ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : step.state === 'rejected' ? (
                    <X className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className={`text-[12px] font-semibold ${step.state === 'upcoming' ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}`}>
                    {step.label}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">{step.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    )
  }

  const renderMessage = (
    key: string,
    author: 'staff' | 'management',
    text: string,
    timestamp: string,
    extra?: { isAccepted?: boolean; isRejected?: boolean; isClarification?: boolean; isStatusUpdate?: boolean }
  ) => {
    const isManagement = author === 'management'
    const label = isManagement
      ? extra?.isClarification
        ? 'Management · Clarification'
        : extra?.isStatusUpdate
          ? 'Management · Status update'
          : 'Management'
      : 'You'
    const Icon = isManagement ? BriefcaseBusiness : UserRound

    const tone = extra?.isAccepted
      ? 'border-[var(--status-accepted-border)] bg-[var(--status-accepted-bg)]'
      : extra?.isRejected
        ? 'border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)]'
        : extra?.isClarification
          ? 'border-[var(--warning)] bg-[var(--warning-soft)]'
          : isManagement
            ? 'border-[var(--accent-border)] bg-[var(--primary-soft)]'
            : 'border-[var(--border-light)] bg-[var(--surface-muted)]'

    return (
      <div key={key} className="flex gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
            isManagement
              ? 'border-[var(--accent-border)] bg-[var(--surface)] text-[var(--accent-ink)]'
              : 'border-[var(--border-light)] bg-[var(--surface)] text-[var(--text-secondary)]'
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className={`min-w-0 flex-1 rounded-2xl border p-3.5 ${tone}`}>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              {label}
              {extra?.isClarification && (
                <span className="rounded-full bg-[var(--warning)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[var(--solid-ink)]">
                  Action needed
                </span>
              )}
            </span>
            <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(timestamp)}</span>
          </div>
          {(extra?.isAccepted || extra?.isRejected) && (
            <span className={`neu-badge mb-1.5 ${extra.isAccepted ? 'neu-badge--success' : 'neu-badge--danger'}`}>
              {extra.isAccepted ? 'Accepted' : 'Rejected'}
            </span>
          )}
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-primary)] [overflow-wrap:anywhere]">
            {text}
          </p>
        </div>
      </div>
    )
  }

  const renderConversation = (s: TrackedSuggestion) => (
    <section className="card zoom-card flex min-h-0 flex-col overflow-hidden p-0">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-[var(--border-light)] px-4 py-3 sm:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--accent-ink)]">
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--text-primary)]">Conversation</p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {responses.length} {responses.length === 1 ? 'reply' : 'replies'} · updates automatically
          </p>
        </div>
        {s.needs_staff_reply && !s.closed_at && (
          <span className="ml-auto shrink-0 rounded-full bg-[var(--warning-soft)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[var(--warning-ink)]">
            Reply requested
          </span>
        )}
      </div>

      <div ref={conversationRef} className="chat-scroll flex max-h-[62vh] min-h-[220px] flex-col gap-3 overflow-y-auto p-4 sm:p-5">
        {renderMessage('submission', 'staff', s.description, s.created_at)}

        {responsesLoading ? (
          <p className="flex items-center justify-center gap-2 py-2 text-xs text-[var(--text-secondary)]">
            <span className="spinner" aria-hidden="true" />
            Loading conversation...
          </p>
        ) : responses.length === 0 ? (
          <p className="mx-auto w-fit rounded-full border border-[var(--border-light)] bg-[var(--surface-muted)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
            No replies yet. Management will review your suggestion soon.
          </p>
        ) : (
          responses.map((response) => {
            const isStaff = response.author_role === 'staff'
            const isAccepted = response.decision === 'accepted'
            const isRejected = response.decision === 'rejected'
            const isStatusUpdate = response.response_text.startsWith('Status changed to ')
            const isClarification = Boolean(response.needs_staff_reply)
            return renderMessage(
              response.id,
              isStaff ? 'staff' : 'management',
              response.response_text,
              response.created_at,
              { isAccepted, isRejected, isClarification, isStatusUpdate }
            )
          })
        )}
      </div>

      {s.closed_at ? (
        <div className="flex items-center gap-2 border-t border-[var(--border-light)] px-4 py-3 text-[12px] text-[var(--text-secondary)] sm:px-5">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          This conversation is closed and read-only.
        </div>
      ) : (
        <form onSubmit={handleReply} className="border-t border-[var(--border-light)] p-3 sm:p-4">
          {s.needs_staff_reply && (
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--warning-ink)]">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Management is requesting clarification from you.
            </p>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-[var(--border-light)] bg-[var(--surface-muted)] p-1.5 focus-within:border-[var(--focus-ring)] focus-within:bg-[var(--surface)] focus-within:ring-[3px] focus-within:ring-[var(--focus-ring)]">
            <label htmlFor="staff-workspace-reply" className="sr-only">Reply to management</label>
            <textarea
              id="staff-workspace-reply"
              rows={2}
              value={replyText}
              onChange={(event) => setReplyText(event.target.value)}
              placeholder="Write your reply..."
              className="max-h-40 min-h-[40px] flex-1 resize-none border-0 bg-transparent px-2 py-1.5 text-[13px] leading-relaxed text-[var(--text-primary)] outline-none"
            />
            <button
              type="submit"
              disabled={replyLoading || !replyText.trim()}
              aria-busy={replyLoading}
              className={`btn btn-primary h-9 shrink-0 gap-1.5 px-3.5 text-xs ${FOCUS_RING}`}
            >
              {replyLoading ? <span className="spinner" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              Send
            </button>
          </div>
          {replyError && (
            <p className="mt-2 flex items-center gap-1 text-[11px] text-[var(--danger-ink)]" role="alert">
              <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
              {replyError}
            </p>
          )}
        </form>
      )}
    </section>
  )

  return (
    <div className="app-shell flex min-h-screen flex-col">
      <Navbar />

      <main id="main-content" className="w-full flex-1">
        <div className="mx-auto w-full max-w-[1080px] px-4 py-8 sm:px-6 sm:py-10">
          <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <Link
                to="/my-suggestions"
                className={`mb-2 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] ${FOCUS_RING}`}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                My Suggestions
              </Link>
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[1.7rem]">
                Suggestion workspace
              </h1>
              <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-[var(--text-secondary)]">
                Track progress and reply to management in one place.
              </p>
            </div>
            {suggestion && <StatusPill status={suggestion.status} />}
          </header>

          {(error || responsesError) && (
            <div className="mb-5 space-y-2">
              {error && (
                <div className="alert alert--error" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{error}</p>
                </div>
              )}
              {responsesError && (
                <div className="alert alert--error" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{responsesError}</p>
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]" aria-hidden="true">
              <div className="card flex flex-col gap-3 p-5">
                <div className="sw-skeleton h-5 w-1/2" />
                <div className="sw-skeleton h-3 w-3/4" />
                <div className="sw-skeleton mt-2 h-24 w-full" />
              </div>
              <div className="card flex flex-col gap-3 p-5">
                <div className="sw-skeleton h-4 w-1/3" />
                <div className="sw-skeleton h-16 w-2/3" />
                <div className="sw-skeleton ml-auto h-14 w-1/2" />
                <div className="sw-skeleton h-16 w-3/5" />
              </div>
            </div>
          ) : suggestion ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:items-start">
              {renderDetails(suggestion)}
              {renderConversation(suggestion)}
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
              {renderSearchCard()}
              {renderInfoCard()}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  )
}
