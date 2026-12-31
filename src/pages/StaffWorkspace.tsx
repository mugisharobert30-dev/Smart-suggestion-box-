import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  List,
  ListChecks,
  Lock,
  MessagesSquare,
  MoreHorizontal,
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
const RECENT_CHAT_COUNT = 5

function formatStamp(value: string) {
  return new Date(value)
    .toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    })
    .replace(/\b(am|pm)\b/i, match => match.toUpperCase())
}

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
  const [showAllChat, setShowAllChat] = useState(false)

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
    <section className="sw-card flex flex-col gap-4 p-5 sm:p-6">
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
    <section className="sw-card flex flex-col gap-4 p-5 sm:p-6">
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
    <header className="sw-card sw-card--header sw-suggestion-header relative flex h-auto shrink-0 items-start justify-between gap-3 text-left sm:gap-4">
      <div className="flex min-w-0 flex-1 flex-col self-stretch">
        <h2 className="line-clamp-2 break-words text-left text-[18px] font-bold leading-tight tracking-[-0.01em] text-[#252525] [overflow-wrap:anywhere] sm:text-[20px]">
          {s.title}
        </h2>
        <p className="mt-0.5 text-[11px] font-normal tracking-[0.02em] text-[#596464]">
          {s.reference_number}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-0.5 pt-1 text-[10.5px] leading-snug text-[#596464]">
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
    <div className="rv-description-block">
      <h3 className="rv-section-heading">
        Full Suggestion Description
      </h3>
      <div className="rv-description-scroll chat-scroll">
        <p className="rv-description-text">
          {s.description || 'No description provided.'}
        </p>
        {s.resolution_summary && (
          <div className="rv-resolution">
            <p className="rv-resolution-label">Resolution summary</p>
            <p className="rv-resolution-text">{s.resolution_summary}</p>
          </div>
        )}
      </div>
    </div>
  )

  const renderProgress = (s: TrackedSuggestion) => {
    const steps = getProgressSteps(s.status as SuggestionStatus, s.closed_at)
    return (
      <section className="sw-card sw-card--progress flex min-h-0 w-full flex-col items-center">
        <h3 className="shrink-0 text-center text-[16px] font-extrabold uppercase leading-none tracking-[0.02em] text-[#478F8C] sm:text-[18px]">
          Progress
        </h3>
        <div className="my-auto flex w-full flex-col items-center pt-2">
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold text-white ${getStatusTone(s.status)}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-white/85" aria-hidden="true" />
          {STATUS_LABELS[s.status as SuggestionStatus] || s.status}
        </span>
        <ol className="mt-2 flex w-full max-w-[300px] flex-col gap-0">
          {steps.map((step, index) => (
            <li key={step.label} className="relative flex gap-3 pb-2 last:pb-0">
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
                <p className={`text-[11.5px] font-semibold ${step.state === 'upcoming' ? 'text-[#8A8A8A]' : 'text-[#252525]'}`}>
                  {step.label}
                </p>
                <p className="mt-0.5 text-[10.5px] leading-snug text-[#596464]">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-2 shrink-0 text-center text-[10px] leading-snug text-[#8A9494]">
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
    anonymous: boolean,
    extra?: { isAccepted?: boolean; isRejected?: boolean; isClarification?: boolean }
  ) => {
    const isStaff = author === 'staff'
    const name = isStaff ? (anonymous ? 'Anonymous' : 'You') : 'Management'
    const palette = isStaff
      ? { accent: '#F29C22', avatar: '#F29C22', card: '#FDEFDF', border: '#F4DFC8', name: '#242424' }
      : { accent: '#2A7B5E', avatar: '#226042', card: '#E8EEE5', border: '#D8E4D8', name: '#1D6A4B' }
    const stamp = formatStamp(timestamp)

    return (
      <div
        key={key}
        className={`rv-chat-item ${isStaff ? 'rv-chat-item--staff' : 'rv-chat-item--management'}`}
        role="listitem"
        aria-label={`${name}, ${stamp}`}
      >
        <div className="rv-chat-rail" aria-hidden="true">
          <span className="rv-chat-dot" style={{ borderColor: palette.accent }} />
        </div>
        <span className="rv-chat-avatar" style={{ backgroundColor: palette.avatar }} aria-hidden="true">
          <UserRound className="h-6 w-6" strokeWidth={2.25} />
        </span>
        <div className="rv-chat-card" style={{ backgroundColor: palette.card, borderColor: palette.border }}>
          <div className="rv-chat-card-head">
            <p className="rv-chat-card-meta">
              <strong className="rv-chat-card-name" style={{ color: palette.name }}>{name}</strong>
              {extra?.isClarification && (
                <span className="rounded-full bg-[#FFF1DF] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#B36A12]">
                  Action needed
                </span>
              )}
              {(extra?.isAccepted || extra?.isRejected) && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                    extra.isAccepted ? 'bg-[#E5F8EF] text-[#0F8A57]' : 'bg-[#FBE7E8] text-[#B01F26]'
                  }`}
                >
                  {extra.isAccepted ? 'Accepted' : 'Rejected'}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <time dateTime={timestamp}>{stamp}</time>
            </p>
            <MoreHorizontal className="rv-chat-more" aria-hidden="true" />
          </div>
          <p className="rv-chat-card-text">{text}</p>
        </div>
      </div>
    )
  }

  const renderConversation = (s: TrackedSuggestion) => {
    const visibleResponses = showAllChat ? responses : responses.slice(-RECENT_CHAT_COUNT)

    return (
      <div className="rv-conversation-block">
        <div className="rv-chat-header">
          <h3 className="rv-chat-title">
            <MessagesSquare className="rv-chat-title-icon" strokeWidth={2.2} aria-hidden="true" />
            Conversation History
          </h3>
          {!responsesLoading && responses.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAllChat(value => !value)}
              aria-pressed={showAllChat}
              aria-label={showAllChat ? 'Show only recent conversation messages' : 'View all conversation messages'}
              title={showAllChat ? 'Show only recent messages' : 'View all messages'}
              className={`rv-chat-view-btn ${FOCUS_RING}`}
            >
              {showAllChat ? 'Show recent' : 'View all'}
              <List className="h-[17px] w-[17px]" strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>

        {responsesLoading ? (
          <div className="rv-conversation-state">
            <span className="spinner" aria-hidden="true" />
            Loading conversation...
          </div>
        ) : responses.length === 0 ? (
          <div className="rv-conversation-state">
            No conversation history yet. Management will review your suggestion soon.
          </div>
        ) : (
          <div
            ref={conversationRef}
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            className="rv-conversation-scroll chat-scroll"
          >
            <div className="rv-chat-timeline" role="list" aria-label="Conversation messages">
              {visibleResponses.map((response) => {
                const isStaff = response.author_role === 'staff'
                const isAccepted = response.decision === 'accepted'
                const isRejected = response.decision === 'rejected'
                const isClarification = Boolean(response.needs_staff_reply)
                return renderMessage(
                  response.id,
                  isStaff ? 'staff' : 'management',
                  response.response_text,
                  response.created_at,
                  s.anonymous,
                  { isAccepted, isRejected, isClarification }
                )
              })}
            </div>
          </div>
        )}

        <footer className="rv-composer-row">
          {s.closed_at ? (
            <p className="rv-closed-note flex items-center justify-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              This conversation is closed and read-only.
            </p>
          ) : (
            <form onSubmit={handleReply} className="w-full">
              {s.needs_staff_reply && (
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#596464]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Management is requesting clarification from you.
                </p>
              )}
              <div className="rv-composer">
                <label htmlFor="staff-workspace-reply" className="sr-only">Reply to management</label>
                <textarea
                  id="staff-workspace-reply"
                  rows={1}
                  value={replyText}
                  onChange={(event) => setReplyText(event.target.value)}
                  placeholder="Write a response..."
                  className="rv-composer-input chat-scroll"
                  aria-label="Write a response to management"
                />
                <button
                  type="submit"
                  disabled={replyLoading || !replyText.trim()}
                  aria-busy={replyLoading}
                  className={`rv-send-btn ${FOCUS_RING}`}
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
                <p className="mt-2 flex items-center gap-1 text-[11px] text-[#D9272E]" role="alert">
                  <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {replyError}
                </p>
              )}
            </form>
          )}
        </footer>
      </div>
    )
  }

  return (
    <div className={`app-shell flex min-h-screen flex-col ${suggestion ? 'sw-detail-shell' : ''}`}>
      <Navbar />

      <main id="main-content" className={`sw-stage w-full flex-1 ${suggestion ? 'sw-detail-main' : ''}`}>
        <div className={suggestion ? 'sw-detail-container mx-auto w-full max-w-[1120px]' : 'mx-auto w-full max-w-[1120px] px-4 py-6 sm:px-6 sm:py-10'}>
          <header className={suggestion ? 'sw-detail-topbar flex flex-wrap items-start justify-between gap-3' : 'mb-6 flex flex-wrap items-start justify-between gap-3'}>
            {suggestion ? (
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  to="/my-suggestions"
                  className={`inline-flex items-center gap-1 text-[12px] font-medium text-[#C7D6D5] transition hover:text-white ${FOCUS_RING}`}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  My Suggestions
                </Link>
                <span className="hidden h-3.5 w-px bg-white/20 sm:inline-block" aria-hidden="true" />
                <p className="text-[12px] leading-relaxed text-[#B7C8C7]">
                  Tracking{' '}
                  <span className="font-mono text-[11px] font-semibold text-white">
                    {suggestion.reference_number}
                  </span>{' '}
                  · updates automatically
                </p>
              </div>
            ) : (
              <div className="min-w-0">
                <Link
                  to="/my-suggestions"
                  className={`mb-2 inline-flex items-center gap-1 text-[12px] font-medium text-[#C7D6D5] transition hover:text-white ${FOCUS_RING}`}
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  My Suggestions
                </Link>
                <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[1.7rem]">
                  Suggestion workspace
                </h1>
                <p className="mt-1 max-w-lg text-[13px] leading-relaxed text-[#B7C8C7]">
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
            <div className="sw-suspended" aria-hidden="true">
              <div className="sw-card sw-card--header flex min-h-[110px] shrink-0 flex-col px-5 py-4 sm:px-6 sm:py-5">
                <div className="sw-skeleton h-5 w-1/2" />
                <div className="sw-skeleton mt-2 h-3 w-1/4" />
                <div className="sw-skeleton mt-auto h-3 w-2/3" />
              </div>
              <div className="sw-suspend-grid">
                <div className="sw-suspend-col">
                  <div className="sw-rope" />
                  <div className="sw-tilt sw-tilt--progress">
                    <div className="sw-card sw-card--progress flex flex-col items-center p-5 sm:p-6">
                      <div className="sw-skeleton h-5 w-1/2" />
                      <div className="sw-skeleton mt-4 h-5 w-2/5 rounded-full" />
                      <div className="sw-skeleton mt-4 h-10 w-full" />
                      <div className="sw-skeleton mt-3 h-10 w-full" />
                      <div className="sw-skeleton mt-3 h-10 w-4/5" />
                    </div>
                  </div>
                </div>
                <div className="sw-suspend-col">
                  <div className="sw-rope" />
                  <div className="sw-tilt sw-tilt--main">
                    <div className="sw-card sw-card--main">
                      <div className="sw-detail-panel">
                        <div className="sw-skeleton h-6 w-2/5" />
                        <div className="sw-skeleton mt-4 h-3 w-full" />
                        <div className="sw-skeleton mt-2 h-3 w-5/6" />
                        <div className="sw-skeleton mt-2 h-3 w-3/4" />
                        <div className="sw-skeleton mt-7 h-5 w-2/5" />
                        <div className="mt-4 flex items-center gap-3">
                          <span className="h-4 w-4 shrink-0 rounded-full bg-[#2A7B5E]/50" />
                          <div className="h-9 flex-1 rounded-[5px] bg-[#E8EEE5]" />
                        </div>
                        <div className="mt-2.5 flex items-center gap-3">
                          <span className="h-4 w-4 shrink-0 rounded-full bg-[#F29C22]/50" />
                          <div className="h-9 w-3/4 rounded-[5px] bg-[#FDEFDF]" />
                        </div>
                        <div className="sw-skeleton mt-5 h-[44px] w-full rounded-[14px]" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : suggestion ? (
            <div className="sw-suspended">
              {renderSuggestionHeader(suggestion)}
              <div className="sw-suspend-grid">
                <div className="sw-suspend-col">
                  <div className="sw-rope" aria-hidden="true" />
                  <div className="sw-tilt sw-tilt--progress">
                    {renderProgress(suggestion)}
                  </div>
                </div>
                <div className="sw-suspend-col">
                  <div className="sw-rope" aria-hidden="true" />
                  <div className="sw-tilt sw-tilt--main">
                    <div className="sw-card sw-card--main">
                      <div className="sw-detail-panel">
                        {renderDescription(suggestion)}
                        {renderConversation(suggestion)}
                      </div>
                    </div>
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

      {!suggestion && <Footer />}
    </div>
  )
}
