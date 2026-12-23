import { useCallback, useEffect, useRef } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  ListChecks,
  Lock,
  Search,
  Send,
  ShieldCheck,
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

function getStatusTone(status: string) {
  if (status === 'under_review') return 'bg-[#F29122]'
  if (status === 'in_progress') return 'bg-[#2196D2]'
  if (status === 'accepted') return 'bg-[#18D98A]'
  if (status === 'rejected') return 'bg-[#D9272E]'
  return 'bg-[#478F8C]'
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
    <section className="flex flex-col gap-4 rounded-[20px] border border-[#DDE6E6] bg-white p-5 shadow-[0_16px_40px_rgba(15,40,40,0.06)] sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6F1F0] text-[#478F8C]">
          <Search className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-[#252525]">Open a suggestion</h2>
          <p className="mt-0.5 text-[13px] leading-relaxed text-[#596464]">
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
            className="form-input border-[#DADADA] bg-white pl-9 font-mono tracking-wide"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className={`inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] bg-[#478F8C] px-5 text-[13px] font-semibold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS_RING}`}
        >
          {loading ? <span className="spinner" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
          Open
        </button>
      </form>

      <div className="flex items-start gap-2 rounded-[12px] border border-[#DDE6E6] bg-[#F4F8F8] p-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#478F8C]" aria-hidden="true" />
        <p className="text-[11px] leading-relaxed text-[#596464]">
          No sign-in required. Keep your reference number private — anyone with it can view
          the conversation and reply.
        </p>
      </div>
    </section>
  )

  const renderInfoCard = () => (
    <section className="flex flex-col gap-4 rounded-[20px] border border-[#DDE6E6] bg-white p-5 shadow-[0_16px_40px_rgba(15,40,40,0.06)] sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-[#252525]">What you can do here</h2>
        <p className="mt-0.5 text-[13px] leading-relaxed text-[#596464]">
          Follow your suggestion from start to finish.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {[
          'See the current status and full progress',
          'Read every reply from management',
          'Send follow-up messages and answers',
        ].map((item) => (
          <li key={item} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#252525]">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#E6F1F0] text-[#478F8C]">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
            {item}
          </li>
        ))}
      </ul>
      <Link to="/my-suggestions" className={`inline-flex items-center justify-between gap-2 rounded-[12px] border border-[#478F8C] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#478F8C] transition hover:bg-[#F4F8F8] ${FOCUS_RING}`}>
        <span className="inline-flex items-center gap-2">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          My Suggestions
        </span>
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  )

  const renderSuggestionHeader = (s: TrackedSuggestion) => (
    <header className="relative flex h-auto min-h-[88px] shrink-0 items-start justify-between gap-3 rounded-[18px] bg-white px-4 py-3 text-left sm:gap-5 sm:px-5 sm:py-3.5 lg:h-[14%]">
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <h2 className="line-clamp-2 break-words text-left text-[20px] font-bold leading-tight tracking-[-0.01em] text-[#252525] [overflow-wrap:anywhere] sm:text-[23px]">
          {s.title}
        </h2>
        <p className="mt-0.5 text-[11px] font-normal tracking-[0.02em] text-[#596464] sm:text-[12px]">
          {s.reference_number}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-0.5 pt-2 text-[10.5px] leading-snug text-[#596464] sm:text-[11px]">
          <span>
            Submitted
            <strong className="ml-1 font-semibold text-[#252525]">{formatDate(s.created_at)}</strong>
          </span>
          <span>{categoryLabels[s.category] || 'Other'}</span>
          <span>
            Identity
            <strong className="ml-1 font-semibold text-[#252525]">{s.anonymous ? 'Anonymous' : 'Named'}</strong>
          </span>
          <span>
            Last update
            <strong className="ml-1 font-semibold text-[#252525]">{formatDate(s.updated_at)}</strong>
          </span>
        </div>
      </div>
      <div className="flex shrink-0 items-start gap-2">
        <span className="whitespace-nowrap pt-0.5 text-[11px] font-normal text-[#252525]">
          {STATUS_LABELS[s.status as SuggestionStatus] || s.status}
        </span>
      </div>
    </header>
  )

  const renderDescription = (s: TrackedSuggestion) => (
    <section className="relative flex h-[clamp(120px,24vh,190px)] shrink-0 flex-col overflow-hidden rounded-t-[18px] rounded-br-[18px] bg-white lg:h-[clamp(125px,34%,270px)]">
      <div className="flex shrink-0 items-center justify-start px-5 pb-1.5 pt-3 sm:px-8 sm:pt-4">
        <h3 className="text-left text-[18px] font-semibold leading-tight text-[#252525] sm:text-[22px]">
          Full Suggestion Description
        </h3>
      </div>
      <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-3 sm:px-8">
        <p className="max-w-[920px] whitespace-pre-wrap break-words text-left text-[13px] leading-relaxed text-[#252525] [overflow-wrap:anywhere] sm:text-[14px]">
          {s.description || 'No description provided.'}
        </p>
        {s.resolution_summary && (
          <p className="mt-4 max-w-[820px] rounded-xl border border-[#DDE6E6] bg-[#F4F8F8] px-4 py-2 text-[11.5px] leading-relaxed text-[#4E5D5D]">
            <span className="font-semibold text-[#478F8C]">Resolution summary: </span>
            {s.resolution_summary}
          </p>
        )}
      </div>
    </section>
  )

  const renderProgress = (s: TrackedSuggestion) => {
    const steps = getProgressSteps(s.status as SuggestionStatus, s.closed_at)
    return (
      <section className="flex min-h-0 w-full flex-col items-center overflow-y-auto rounded-[16px] bg-white px-4 py-3.5 lg:h-full">
        <h3 className="shrink-0 text-center text-[18px] font-extrabold uppercase leading-none tracking-[0.02em] text-[#478F8C] sm:text-[21px]">
          Progress
        </h3>
        <div className="my-auto flex w-full flex-col items-center pt-3">
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white ${getStatusTone(s.status)}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-white/85" aria-hidden="true" />
          {STATUS_LABELS[s.status as SuggestionStatus] || s.status}
        </span>
        <ol className="mt-3 flex w-full max-w-[300px] flex-col gap-0">
          {steps.map((step, index) => (
            <li key={step.label} className="relative flex gap-3 pb-3 last:pb-0">
              {index < steps.length - 1 && (
                <span
                  className={`absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 ${step.state === 'done' ? 'bg-[#478F8C]' : 'bg-[#DADADA]'}`}
                  aria-hidden="true"
                />
              )}
              <span
                className={`relative z-[1] flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                  step.state === 'done'
                    ? 'border-[#478F8C] bg-[#478F8C] text-white'
                    : step.state === 'current'
                      ? 'border-[#478F8C] bg-white text-[#478F8C] ring-4 ring-[#E6F1F0]'
                      : step.state === 'rejected'
                        ? 'border-[#D9272E] bg-[#D9272E] text-white'
                        : 'border-[#DADADA] bg-white text-[#9A9A9A]'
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
                <p className={`text-[12px] font-semibold ${step.state === 'upcoming' ? 'text-[#8A8A8A]' : 'text-[#252525]'}`}>
                  {step.label}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[#596464]">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-3 shrink-0 text-center text-[10px] leading-snug text-[#8A9494]">
          Last updated {formatDate(s.updated_at)}
        </p>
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
    const tone = isManagement ? 'bg-[#478F8C]' : 'bg-[#91A92A]'

    return (
      <div key={key} className="flex items-start gap-3">
        <span className={`mt-1.5 h-4 w-4 shrink-0 rounded-full ${tone}`} aria-hidden="true" />
        <div className={`min-w-0 flex-1 rounded-[20px] px-4 py-2 text-white sm:px-5 ${tone}`}>
          <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] font-semibold text-white/85">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {label}
              {extra?.isClarification && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                  Action needed
                </span>
              )}
              {(extra?.isAccepted || extra?.isRejected) && (
                <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                  {extra.isAccepted ? 'Accepted' : 'Rejected'}
                </span>
              )}
            </span>
            <span className="font-normal text-white/75">{formatDate(timestamp)}</span>
          </p>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[12.5px] leading-snug [overflow-wrap:anywhere]">
            {text}
          </p>
        </div>
      </div>
    )
  }

  const renderConversation = (s: TrackedSuggestion) => (
    <section className="flex min-h-0 flex-col overflow-hidden rounded-b-[18px] bg-white px-4 pb-3 pt-3 sm:px-5 sm:pt-4">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className="text-[17px] font-semibold text-[#252525] sm:text-[20px]">Conversation History</h3>
          <span className="text-[10.5px] text-[#7A8585]">
            {responses.length} {responses.length === 1 ? 'reply' : 'replies'} · updates automatically
          </span>
        </div>
        {s.needs_staff_reply && !s.closed_at && (
          <span className="shrink-0 rounded-full bg-[#F29122] px-2.5 py-1 text-[10px] font-semibold text-white">
            Reply requested
          </span>
        )}
      </div>

      <div
        ref={conversationRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        className="chat-scroll mt-2.5 max-h-[42vh] min-h-[120px] flex-1 space-y-2 overflow-y-auto pr-1 lg:max-h-none"
      >
        {responsesLoading ? (
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 shrink-0 rounded-full bg-[#478F8C]" aria-hidden="true" />
            <div className="flex h-11 flex-1 items-center gap-2 rounded-full bg-[#478F8C] px-5 text-[12px] font-medium text-white">
              <span className="spinner" aria-hidden="true" />
              Loading conversation...
            </div>
          </div>
        ) : responses.length === 0 ? (
          <div className="flex items-center gap-3">
            <span className="h-4 w-4 shrink-0 rounded-full bg-[#478F8C]" aria-hidden="true" />
            <div className="flex min-h-[44px] flex-1 items-center rounded-full bg-[#478F8C] px-5 py-2.5 text-[12.5px] font-medium text-white">
              No conversation history yet. Management will review your suggestion soon.
            </div>
          </div>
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
        <p className="mt-2.5 flex h-[38px] shrink-0 items-center gap-2 rounded-full bg-[#DADADA] px-5 text-[12px] font-medium text-[#666666]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          This conversation is closed and read-only.
        </p>
      ) : (
        <form onSubmit={handleReply} className="mt-2.5 shrink-0">
          {s.needs_staff_reply && (
            <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#596464]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Management is requesting clarification from you.
            </p>
          )}
          <div className="flex items-stretch gap-3">
            <label htmlFor="staff-workspace-reply" className="sr-only">Reply to management</label>
            <textarea
              id="staff-workspace-reply"
              rows={1}
              value={replyText}
              onChange={(event) => setReplyText(event.target.value)}
              placeholder="Write your reply..."
              className="chat-scroll h-[38px] min-h-[38px] flex-1 resize-none overflow-y-auto rounded-[19px] border-0 bg-[#DADADA] px-5 py-2.5 text-[12.5px] leading-snug text-[#1F1F1F] placeholder:text-[#777777] focus:outline-none focus:ring-2 focus:ring-[#59B5E9]"
            />
            <button
              type="submit"
              disabled={replyLoading || !replyText.trim()}
              aria-busy={replyLoading}
              className={`inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-[19px] bg-[#59B5E9] px-7 text-[13px] font-medium text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              {replyLoading ? <span className="spinner" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              Send
            </button>
          </div>
          {replyError && (
            <p className="mt-2 flex items-center gap-1 text-[11px] text-[#D9272E]" role="alert">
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
        <div className="mx-auto w-full max-w-[1120px] px-4 py-4 sm:px-6 sm:py-6">
          <header className={`${suggestion ? 'mb-3' : 'mb-5'} flex flex-wrap items-start justify-between gap-3`}>
            {suggestion ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  to="/my-suggestions"
                  className={`inline-flex items-center gap-1 text-[12px] font-medium text-[#596464] transition hover:text-[#252525] ${FOCUS_RING}`}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  My Suggestions
                </Link>
                <span className="hidden h-3.5 w-px bg-[#DADADA] sm:inline-block" aria-hidden="true" />
                <p className="text-[12px] leading-relaxed text-[#596464]">
                  Tracking{' '}
                  <span className="font-mono text-[11px] font-semibold text-[#252525]">
                    {suggestion.reference_number}
                  </span>{' '}
                  · updates automatically
                </p>
              </div>
            ) : (
              <div className="min-w-0">
                <Link
                  to="/my-suggestions"
                  className={`mb-2 inline-flex items-center gap-1 text-[12px] font-medium text-[#596464] transition hover:text-[#252525] ${FOCUS_RING}`}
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
            )}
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
            <div className="flex h-[min(78vh,820px)] flex-col overflow-hidden rounded-[22px] bg-[#478F8C] p-2 sm:rounded-[26px] sm:p-2.5" aria-hidden="true">
              <div className="flex min-h-[88px] shrink-0 flex-col rounded-[18px] bg-white px-5 py-3.5 lg:h-[14%]">
                <div className="sw-skeleton h-5 w-1/2" />
                <div className="sw-skeleton mt-2 h-3 w-1/4" />
                <div className="sw-skeleton mt-auto h-3 w-2/3" />
              </div>
              <div className="mt-2.5 flex min-h-0 flex-1 flex-col lg:overflow-hidden">
                <div className="h-[clamp(120px,24vh,190px)] shrink-0 rounded-t-[18px] rounded-br-[18px] bg-white p-5 lg:h-[clamp(125px,34%,270px)]">
                  <div className="sw-skeleton h-6 w-2/5" />
                  <div className="sw-skeleton mt-4 h-3 w-full" />
                  <div className="sw-skeleton mt-2 h-3 w-4/5" />
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,67fr)_minmax(280px,33fr)] lg:overflow-hidden">
                  <div className="flex min-h-0 flex-col bg-white px-5 pb-4 pt-4">
                    <div className="sw-skeleton h-5 w-2/5" />
                    <div className="mt-4 flex items-center gap-3">
                      <span className="h-4 w-4 shrink-0 rounded-full bg-[#478F8C]/50" />
                      <div className="h-11 flex-1 rounded-[20px] bg-[#478F8C]/45" />
                    </div>
                    <div className="mt-2.5 flex items-center gap-3">
                      <span className="h-4 w-4 shrink-0 rounded-full bg-[#91A92A]/50" />
                      <div className="h-11 w-3/4 rounded-[20px] bg-[#91A92A]/45" />
                    </div>
                    <div className="sw-skeleton mt-auto h-[38px] w-full rounded-full" />
                  </div>
                  <div className="flex min-h-0 flex-col bg-[#478F8C] pl-1.5 pt-1.5 lg:pl-2 lg:pt-2">
                    <div className="flex min-h-0 flex-1 flex-col items-center rounded-[16px] bg-white p-5">
                      <div className="sw-skeleton h-6 w-1/2" />
                      <div className="sw-skeleton mt-3 h-5 w-2/5 rounded-full" />
                      <div className="sw-skeleton mt-5 h-12 w-full" />
                      <div className="sw-skeleton mt-3 h-12 w-full" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : suggestion ? (
            <div className="flex h-[min(78vh,820px)] flex-col overflow-hidden rounded-[22px] bg-[#478F8C] p-2 shadow-[0_20px_60px_rgba(0,0,0,0.16)] sm:rounded-[26px] sm:p-2.5">
              {renderSuggestionHeader(suggestion)}
              <div className="chat-scroll mt-2.5 flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden">
                {renderDescription(suggestion)}
                <div className="grid min-h-0 flex-1 grid-cols-1 bg-[#478F8C] lg:grid-cols-[minmax(0,67fr)_minmax(280px,33fr)] lg:overflow-hidden">
                  {renderConversation(suggestion)}
                  <div className="flex min-h-0 flex-col bg-[#478F8C] pl-1.5 pt-1.5 lg:pl-2 lg:pt-2">
                    {renderProgress(suggestion)}
                  </div>
                </div>
              </div>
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
