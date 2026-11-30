import { useEffect, useRef, useState } from 'react'
import { Search, Clock, CheckCircle, XCircle, AlertCircle, MessageSquare, UserRound, ShieldCheck, Star, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/toast-context'
import { formatDate } from '../utils/helpers'
import { CATEGORY_LABELS, STATUS_LABELS, STATUS_COLORS } from '../types'
import type { SuggestionStatus } from '../types'

interface SuggestionData {
  id: string
  reference_number: string
  title: string
  description: string
  category: string
  anonymous: boolean
  status: string
  priority: boolean
  created_at: string
  updated_at: string
}

interface ResponseData {
  id: string
  response_text: string
  decision: 'accepted' | 'rejected' | null
  created_at: string
  admin_id: string | null
}

export default function TrackSuggestion() {
  const { showToast } = useToast()
  const [referenceNumber, setReferenceNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<SuggestionData | null>(null)
  const [responses, setResponses] = useState<ResponseData[]>([])
  const [replyText, setReplyText] = useState('')
  const [replyLoading, setReplyLoading] = useState(false)
  const [replyError, setReplyError] = useState('')
  const [responsesError, setResponsesError] = useState('')
  const conversationRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const conversation = conversationRef.current
    if (conversation) conversation.scrollTop = conversation.scrollHeight
  }, [responses, suggestion?.id])

  const loadResponses = async (suggestionId: string) => {
    const { data, error } = await supabase
      .from('responses')
      .select('id, suggestion_id, admin_id, response_text, decision, created_at')
      .eq('suggestion_id', suggestionId)
      .order('created_at', { ascending: true })

    if (error) {
      setResponsesError('Could not load replies for this suggestion.')
      setResponses([])
      return
    }

    setResponsesError('')
    setResponses((data || []) as ResponseData[])
  }

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!suggestion || !replyText.trim()) return

    setReplyLoading(true)
    setReplyError('')
    try {
      const { error } = await supabase.rpc('reply_to_suggestion', {
        p_reference_number: suggestion.reference_number,
        p_response_text: replyText.trim()
      })
      if (error) throw error
      setReplyText('')
      await loadResponses(suggestion.id)
      showToast('Reply sent successfully.', 'success')
    } catch (err: any) {
      const message = err?.message || 'Could not send your reply.'
      setReplyError(message)
      showToast(message, 'error')
    } finally {
      setReplyLoading(false)
    }
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSuggestion(null)
    setResponses([])
    setReplyText('')
    setReplyError('')
    setResponsesError('')

    if (!referenceNumber.trim()) {
      const message = 'Please enter a reference number'
      setError(message)
      showToast(message, 'error')
      setLoading(false)
      return
    }

    try {
      const { data: suggestionData, error: suggestionError } = await supabase
        .from('suggestions')
        .select('id, reference_number, title, description, category, anonymous, status, priority, created_at, updated_at')
        .eq('reference_number', referenceNumber.trim().toUpperCase())
        .single()

      if (suggestionError) {
        if (suggestionError.code === 'PGRST116') {
          const message = 'Suggestion not found. Please check your reference number.'
          setError(message)
          showToast(message, 'error')
        } else {
          throw suggestionError
        }
        setLoading(false)
        return
      }

      setSuggestion(suggestionData)
      await loadResponses(suggestionData.id)
    } catch (err: any) {
      const message = err.message || 'An error occurred while searching'
      setError(message)
      showToast(message, 'error')
    } finally {
      setLoading(false)
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'submitted':
        return <Clock className="h-5 w-5 text-[color:var(--text-secondary)]" aria-hidden="true" />
      case 'under_review':
        return <AlertCircle className="h-5 w-5 text-[var(--warning-ink)]" aria-hidden="true" />
      case 'accepted':
        return <CheckCircle className="h-5 w-5 text-[var(--success-ink)]" aria-hidden="true" />
      case 'in_progress':
        return <CheckCircle className="h-5 w-5 text-[color:var(--accent-ink)]" aria-hidden="true" />
      case 'rejected':
        return <XCircle className="h-5 w-5 text-[var(--danger-ink)]" aria-hidden="true" />
      default:
        return <Clock className="h-5 w-5 text-[color:var(--text-secondary)]" aria-hidden="true" />
    }
  }

  return (
    <div className="page page--portal py-8 sm:py-10">
      <PageHeader
        icon={Search}
        eyebrow="Status Check"
        title="Track Your Suggestion"
        subtitle="Enter your reference number to check the status and responses"
      />

      <div className="card">
        <div className="mb-4 flex items-start gap-3">
          <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="section-title">Find your suggestion</h2>
            <p className="page-subtitle">
              Use the reference number from your submission confirmation. Keep it private; anyone with it can view and reply.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="reference-number" className="form-label">
              Reference Number
            </label>
            <input
              type="text"
              id="reference-number"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="SG-YYMMDD-XXXXXXXX"
              aria-label="Reference number"
              className="form-input uppercase"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className="btn btn-primary w-full sm:w-auto"
          >
            {loading ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <span>Searching...</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" aria-hidden="true" />
                <span>Search</span>
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="alert alert--error mt-5" role="alert" aria-live="assertive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}
        {responsesError && (
          <div className="alert alert--error mt-5" role="alert" aria-live="assertive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{responsesError}</p>
          </div>
        )}
      </div>

      {loading && (
        <div className="card mt-5 flex items-center justify-center gap-3" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span className="page-subtitle">Searching for your suggestion...</span>
        </div>
      )}

      {!loading && !error && !suggestion && (
        <div className="card mt-5">
          <div className="empty-state">
            <span className="neu-icon mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-muted)] text-[color:var(--accent-ink)]">
              <Search className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="font-semibold text-[color:var(--text-primary)]">No suggestion loaded</p>
            <p className="page-subtitle mt-1">
              Enter a reference number above to see its status and conversation.
            </p>
          </div>
        </div>
      )}

      {suggestion && (
        <div className="stack mt-5">
          <div className="card">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="neu-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="section-title mb-0.5 break-words">{suggestion.title}</h2>
                  <p className="break-all text-xs text-[color:var(--text-secondary)]">
                    Ref: {suggestion.reference_number}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {getStatusIcon(suggestion.status)}
                <span className={STATUS_COLORS[suggestion.status as SuggestionStatus] || 'neu-badge'}>
                  {STATUS_LABELS[suggestion.status as SuggestionStatus] || 'Unknown'}
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="neu-inset-sm min-w-0 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[color:var(--text-secondary)]">
                  Category
                </p>
                <p className="mt-1 truncate text-[13px] font-semibold text-[color:var(--text-primary)]">
                  {CATEGORY_LABELS[suggestion.category as keyof typeof CATEGORY_LABELS]}
                </p>
              </div>
              <div className="neu-inset-sm min-w-0 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[color:var(--text-secondary)]">
                  Submitted
                </p>
                <p className="mt-1 text-[13px] font-semibold text-[color:var(--text-primary)]">
                  {formatDate(suggestion.created_at)}
                </p>
              </div>
              <div className="neu-inset-sm min-w-0 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[color:var(--text-secondary)]">
                  Last Updated
                </p>
                <p className="mt-1 text-[13px] font-semibold text-[color:var(--text-primary)]">
                  {formatDate(suggestion.updated_at)}
                </p>
              </div>
              <div className="neu-inset-sm min-w-0 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-[color:var(--text-secondary)]">
                  Submission Type
                </p>
                <p className="mt-1 text-[13px] font-semibold text-[color:var(--text-primary)]">
                  {suggestion.anonymous ? 'Anonymous' : 'Identified'}
                </p>
              </div>
            </div>

            {suggestion.priority && (
              <div className="alert alert--warning mt-4" role="status">
                <Star className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-ink)]" aria-hidden="true" />
                <p className="font-medium">Marked as High Priority</p>
              </div>
            )}
          </div>

          <div className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="neu-icon flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="section-title">Conversation</h3>
                  <p className="text-[11px] text-[color:var(--text-secondary)]">You ↔ Management</p>
                </div>
              </div>
              <span className="neu-badge">
                {responses.length} {responses.length === 1 ? 'reply' : 'replies'}
              </span>
            </div>

            <div className="neu-inset p-2 sm:p-2.5">
              <div ref={conversationRef} className="chat-scroll max-h-[320px] space-y-2 overflow-y-auto pr-1">
                <div className="flex items-end justify-end gap-2">
                  <div className="max-w-[78%]">
                    <div className="mb-1 flex items-center justify-end gap-2">
                      <span className="text-[11px] text-[color:var(--text-secondary)]">
                        {formatDate(suggestion.created_at)}
                      </span>
                      <span className="text-xs font-semibold text-[color:var(--text-primary)]">You</span>
                    </div>
                    <div className="neu-bubble rounded-xl rounded-br-sm border-[rgba(15,78,81,0.35)] bg-[var(--primary-soft)] p-2">
                      <p className="whitespace-pre-wrap break-words text-[13px] leading-snug text-[color:var(--text-primary)]">
                        {suggestion.description}
                      </p>
                    </div>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--solid-ink)]">
                    <UserRound className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>

                {responses.length === 0 ? (
                  <div className="flex items-end gap-2.5">
                    <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[color:var(--text-secondary)]">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="max-w-[78%]">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-xs font-semibold text-[color:var(--text-primary)]">
                          Management
                        </span>
                      </div>
                      <div className="neu-bubble rounded-2xl rounded-bl-sm bg-[var(--surface-muted)] p-3.5">
                        <p className="text-sm text-[color:var(--text-secondary)]">
                          No replies yet. Management will review your suggestion soon.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  responses.map((response, index) => {
                    const previous = responses[index - 1]
                    const isStaff = !response.admin_id
                    const grouped = Boolean(
                      previous &&
                        previous.admin_id === response.admin_id &&
                        previous.decision === response.decision &&
                        new Date(response.created_at).getTime() -
                          new Date(previous.created_at).getTime() <
                          5 * 60 * 1000
                    )
                    const isAccepted = response.decision === 'accepted'
                    const isRejected = response.decision === 'rejected'
                    return (
                      <div
                        key={response.id}
                        className={`flex items-end gap-2 ${isStaff ? 'justify-end' : ''} ${grouped ? 'mt-1' : ''}`}
                      >
                        {!grouped && !isStaff && (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[color:var(--accent-ink)]">
                            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="max-w-[78%]">
                          {!grouped && (
                            <div className={`mb-1 flex items-center gap-2 ${isStaff ? 'justify-end' : ''}`}>
                              <span className="text-xs font-semibold text-[color:var(--text-primary)]">
                                {isStaff ? 'You' : 'Management'}
                              </span>
                              <span className="text-[11px] text-[color:var(--text-secondary)]">
                                {formatDate(response.created_at)}
                              </span>
                            </div>
                          )}
                          <div
                            className={`neu-bubble rounded-xl px-2.5 py-1.5 ${
                              isStaff
                                ? 'rounded-br-sm border-[var(--status-progress-border)] bg-[var(--status-progress-bg)]'
                                : isAccepted
                                  ? 'rounded-bl-sm border-[var(--status-accepted-border)] bg-[var(--status-accepted-bg)]'
                                  : isRejected
                                    ? 'rounded-bl-sm border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)]'
                                    : 'rounded-bl-sm border-[var(--border-strong)] bg-[var(--surface)]'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words text-[13px] leading-snug text-[color:var(--text-primary)]">
                              {response.response_text}
                            </p>
                          </div>
                          {grouped && (
                            <p
                              className={`mt-0.5 text-[10px] text-[color:var(--text-secondary)] ${isStaff ? 'text-right' : ''}`}
                            >
                              {formatDate(response.created_at)}
                            </p>
                          )}
                        </div>
                        {!grouped && isStaff && (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--solid-ink)]">
                            <UserRound className="h-4 w-4" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>

          <div className="card mt-4">
            <form onSubmit={sendReply} className="space-y-3">
              <div>
                <label className="form-label" htmlFor="staff-reply">
                  Reply to management
                </label>
                <textarea
                  id="staff-reply"
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Ask a question or add more details..."
                  aria-label="Reply to management"
                  className="form-input"
                />
              </div>
              {replyError && (
                <div className="alert alert--error" role="alert" aria-live="assertive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{replyError}</p>
                </div>
              )}
              <button
                type="submit"
                disabled={replyLoading || !replyText.trim()}
                aria-busy={replyLoading}
                className="btn btn-primary w-full sm:w-auto"
              >
                {replyLoading ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Send Reply</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
