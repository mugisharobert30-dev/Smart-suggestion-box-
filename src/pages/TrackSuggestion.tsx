import { useState } from 'react'
import { Search, Clock, CheckCircle, XCircle, AlertCircle, MessageSquare, UserRound, ShieldCheck, Star } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PageHeader from '../components/PageHeader'
import { formatDate } from '../utils/helpers'
import { CATEGORY_LABELS, STATUS_LABELS, STATUS_COLORS } from '../types'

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
  admin_id: string
}

export default function TrackSuggestion() {
  const [referenceNumber, setReferenceNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<SuggestionData | null>(null)
  const [responses, setResponses] = useState<ResponseData[]>([])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    setSuggestion(null)
    setResponses([])

    if (!referenceNumber.trim()) {
      setError('Please enter a reference number')
      setLoading(false)
      return
    }

    try {
      const { data: suggestionData, error: suggestionError } = await supabase
        .from('suggestions')
        .select('*')
        .eq('reference_number', referenceNumber.trim().toUpperCase())
        .single()

      if (suggestionError) {
        if (suggestionError.code === 'PGRST116') {
          setError('Suggestion not found. Please check your reference number.')
        } else {
          throw suggestionError
        }
        setLoading(false)
        return
      }

      setSuggestion(suggestionData)

      const { data: responsesData, error: responsesError } = await supabase
        .from('responses')
        .select('*')
        .eq('suggestion_id', suggestionData.id)
        .order('created_at', { ascending: true })

      if (!responsesError && responsesData) {
        setResponses(responsesData)
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred while searching')
    } finally {
      setLoading(false)
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'submitted':
        return <Clock className="h-5 w-5 text-slate-500" />
      case 'under_review':
        return <AlertCircle className="h-5 w-5 text-amber-500" />
      case 'accepted':
      case 'in_progress':
        return <CheckCircle className="h-5 w-5 text-blue-500" />
      case 'rejected':
        return <XCircle className="h-5 w-5 text-rose-500" />
      default:
        return <Clock className="h-5 w-5 text-slate-500" />
    }
  }

  return (
    <main className="page page--portal py-8 sm:py-10">
      <PageHeader
        icon={Search}
        eyebrow="Status Check"
        title="Track Your Suggestion"
        subtitle="Enter your reference number to check the status and responses"
      />

      <div className="card">
        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Search className="h-4 w-4" />
          </span>
          <div>
            <h2 className="section-title">Find your suggestion</h2>
            <p className="page-subtitle">
              Use the reference number from your submission confirmation.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="Enter reference number (e.g., SG-241027-AB12)"
            className="form-input flex-1 uppercase"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary w-full sm:w-auto"
          >
            {loading ? (
              'Searching...'
            ) : (
              <>
                <Search className="h-4 w-4" />
                Search
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="alert alert--error mt-5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}
      </div>

      {suggestion && (
        <div className="stack mt-5">
          <div className="card">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <MessageSquare className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="section-title mb-0.5 break-words">{suggestion.title}</h2>
                  <p className="text-xs text-slate-500 break-all">Ref: {suggestion.reference_number}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {getStatusIcon(suggestion.status)}
                <span className={`px-2 py-1 text-xs font-medium rounded-full ${STATUS_COLORS[suggestion.status as keyof typeof STATUS_COLORS]}`}>
                  {STATUS_LABELS[suggestion.status as keyof typeof STATUS_LABELS]}
                </span>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/70 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Category</p>
                <p className="mt-1 truncate text-[13px] font-medium text-slate-800">
                  {CATEGORY_LABELS[suggestion.category as keyof typeof CATEGORY_LABELS]}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Submitted</p>
                <p className="mt-1 text-[13px] font-medium text-slate-800">{formatDate(suggestion.created_at)}</p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Last Updated</p>
                <p className="mt-1 text-[13px] font-medium text-slate-800">{formatDate(suggestion.updated_at)}</p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Submission Type</p>
                <p className="mt-1 text-[13px] font-medium text-slate-800">
                  {suggestion.anonymous ? 'Anonymous' : 'Identified'}
                </p>
              </div>
            </div>

            {suggestion.priority && (
              <div className="alert alert--warning mt-4">
                <Star className="h-4 w-4 shrink-0 mt-0.5" />
                <p className="font-medium">Marked as High Priority</p>
              </div>
            )}
          </div>

          <div className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="section-title">Conversation</h3>
                  <p className="text-[11px] text-slate-400">You ↔ Management</p>
                </div>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                {responses.length} {responses.length === 1 ? 'reply' : 'replies'}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
              <div className="chat-scroll max-h-[420px] space-y-4 overflow-y-auto pr-1">
                <div className="flex items-end justify-end gap-2.5">
                  <div className="max-w-[78%]">
                    <div className="mb-1 flex items-center justify-end gap-2">
                      <span className="text-[11px] text-slate-400">
                        {formatDate(suggestion.created_at)}
                      </span>
                      <span className="text-xs font-semibold text-slate-700">You</span>
                    </div>
                    <div className="rounded-2xl rounded-br-sm border border-blue-100 bg-blue-50 p-3.5 shadow-sm">
                      <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                        {suggestion.description}
                      </p>
                    </div>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                    <UserRound className="h-4 w-4" />
                  </span>
                </div>

                {responses.length === 0 ? (
                  <div className="flex items-end gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400">
                      <Clock className="h-4 w-4" />
                    </span>
                    <div className="max-w-[78%]">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700">Management</span>
                      </div>
                      <div className="rounded-2xl rounded-bl-sm border border-slate-200/80 bg-white p-3.5 shadow-sm">
                        <p className="text-sm text-slate-500">
                          No replies yet. Management will review your suggestion soon.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  responses.map((response, index) => {
                    const previous = responses[index - 1]
                    const grouped = Boolean(
                      previous &&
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
                        className={`flex items-end gap-2.5 ${grouped ? 'mt-2' : ''}`}
                      >
                        {!grouped && (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white">
                            <ShieldCheck className="h-4 w-4" />
                          </span>
                        )}
                        <div className="max-w-[78%]">
                          {!grouped && (
                            <div className="mb-1 flex items-center gap-2">
                              <span className="text-xs font-semibold text-slate-700">
                                Management
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {formatDate(response.created_at)}
                              </span>
                            </div>
                          )}
                          <div
                            className={`rounded-2xl rounded-bl-sm border p-3.5 shadow-sm ${
                              isAccepted
                                ? 'border-emerald-200 bg-emerald-50'
                                : isRejected
                                  ? 'border-rose-200 bg-rose-50'
                                  : 'border-slate-200/80 bg-white'
                            }`}
                          >
                            {(isAccepted || isRejected) && (
                              <span
                                className={`mb-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  isAccepted
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {isAccepted ? (
                                  <CheckCircle className="h-3 w-3" />
                                ) : (
                                  <XCircle className="h-3 w-3" />
                                )}
                                {isAccepted ? 'Accepted' : 'Rejected'}
                              </span>
                            )}
                            <p className="text-sm leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                              {response.response_text}
                            </p>
                          </div>
                          {grouped && (
                            <p className="mt-1 text-[10px] text-slate-400">
                              {formatDate(response.created_at)}
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
