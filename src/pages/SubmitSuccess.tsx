import { useLocation, Link } from 'react-router-dom'
import { AlertCircle, CheckCircle, Copy, ArrowRight, Search, MessageSquarePlus, House } from 'lucide-react'
import { useEffect, useState } from 'react'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/toast-context'
import { rememberReference } from '../lib/mySuggestions'

const STORAGE_KEY = 'smart-suggestion-box:last-submission'

interface SubmissionState {
  referenceNumber: string
  title: string
}

function readStoredSubmission(): SubmissionState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SubmissionState>
    if (typeof parsed.referenceNumber !== 'string' || !parsed.referenceNumber) return null
    return {
      referenceNumber: parsed.referenceNumber,
      title: typeof parsed.title === 'string' ? parsed.title : ''
    }
  } catch {
    return null
  }
}

export default function SubmitSuccess() {
  const location = useLocation()
  const locationState = location.state as Partial<SubmissionState> | null
  const locationReference = locationState?.referenceNumber
  const locationTitle = locationState?.title
  const submission: SubmissionState | null = locationReference
    ? { referenceNumber: locationReference, title: locationTitle || '' }
    : readStoredSubmission()
  const [copied, setCopied] = useState(false)
  const { showToast } = useToast()

  useEffect(() => {
    if (!locationReference) return
    rememberReference(locationReference)
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ referenceNumber: locationReference, title: locationTitle || '' })
      )
    } catch {
      return
    }
  }, [locationReference, locationTitle])

  const copyToClipboard = async () => {
    if (!submission?.referenceNumber) return

    try {
      await navigator.clipboard.writeText(submission.referenceNumber)
      setCopied(true)
      showToast('Reference number copied to clipboard.', 'success')
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      showToast('Could not copy the reference number. Please copy it manually.', 'error')
    }
  }

  if (!submission?.referenceNumber) {
    return (
      <div className="page page--narrow py-8 sm:py-10">
        <div className="card text-center">
          <span className="neu-icon mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="neu-badge neu-badge--warning">No submission data</span>
          <h1 className="page-title mt-3">No submission data found</h1>
          <p className="page-subtitle mx-auto mt-2 max-w-xs">
            Submit a suggestion to receive a reference number, then return here to track it.
          </p>
          <div className="mt-5 flex flex-col items-center justify-center gap-2 sm:flex-row">
            <Link to="/submit" className="btn btn-primary">
              Submit a new suggestion
            </Link>
            <Link to="/track" className="btn btn-secondary gap-1.5">
              <Search className="h-4 w-4" aria-hidden="true" />
              Track by reference
            </Link>
          </div>
          <div className="mt-2">
            <Link to="/" className="btn btn-ghost">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page page--narrow py-8 sm:py-10">
      <PageHeader
        icon={CheckCircle}
        eyebrow="Submission Complete"
        title="Suggestion Submitted!"
        subtitle="Thank you for your suggestion. Your feedback has been received."
        iconClass="bg-[var(--success-soft)] text-[var(--success-ink)]"
      />

      <div className="card">
        <div className="card card--subtle mb-5 p-5 text-center">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-[color:var(--text-secondary)]">
            Reference Number
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <code className="neu-inset-sm break-all px-3 py-2 font-mono text-[15px] font-bold tracking-wide text-[color:var(--accent-ink)]">
              {submission.referenceNumber}
            </code>
            <button
              type="button"
              onClick={copyToClipboard}
              aria-label="Copy reference number"
              title="Copy to clipboard"
              className="neu-icon flex h-9 w-9 items-center justify-center rounded-xl text-[color:var(--text-secondary)] transition hover:text-[color:var(--accent-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {copied && (
            <p className="mt-2 text-xs font-semibold text-[var(--success-ink)]" role="status" aria-live="polite">
              Copied to clipboard!
            </p>
          )}
        </div>

        <div className="alert alert--info mb-5 flex-col gap-1 text-left">
          <p className="font-semibold">Suggestion:</p>
          <p>{submission.title || 'Untitled suggestion'}</p>
        </div>

        <p className="page-subtitle mb-2 text-center">
          Save this reference number to track the status of your suggestion.
        </p>
        <p className="page-subtitle mb-5 text-center text-[color:var(--warning-ink)]">
          Keep it private: anyone with this number can view the conversation and reply.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            to={`/track?ref=${encodeURIComponent(submission.referenceNumber)}`}
            className="neu-panel-sm group flex min-w-0 items-center gap-3 p-3.5 transition hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)] sm:col-span-2"
          >
            <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[color:var(--text-primary)]">
                Track Suggestion
              </span>
              <span className="page-subtitle block text-[11px]">
                See the latest status and management replies.
              </span>
            </span>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-[color:var(--text-secondary)] transition group-hover:text-[color:var(--accent-ink)]"
              aria-hidden="true"
            />
          </Link>
          <Link
            to="/submit"
            className="neu-panel-sm group flex min-w-0 items-center gap-3 p-3.5 transition hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
          >
            <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[color:var(--text-primary)]">
                Submit Another Suggestion
              </span>
            </span>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-[color:var(--text-secondary)] transition group-hover:text-[color:var(--accent-ink)]"
              aria-hidden="true"
            />
          </Link>
          <Link
            to="/"
            className="neu-panel-sm group flex min-w-0 items-center gap-3 p-3.5 transition hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]"
          >
            <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[color:var(--text-primary)]">
              <House className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-[color:var(--text-primary)]">
                Back to Home
              </span>
            </span>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-[color:var(--text-secondary)] transition group-hover:text-[color:var(--accent-ink)]"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
    </div>
  )
}
