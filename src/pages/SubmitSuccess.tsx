import { useLocation, Link } from 'react-router-dom'
import { AlertCircle, CheckCircle, Copy } from 'lucide-react'
import { useState } from 'react'
import PageHeader from '../components/PageHeader'

export default function SubmitSuccess() {
  const location = useLocation()
  const { referenceNumber, title } = location.state || {}
  const [copied, setCopied] = useState(false)

  const copyToClipboard = () => {
    if (referenceNumber) {
      navigator.clipboard.writeText(referenceNumber)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (!referenceNumber) {
    return (
      <main className="w-full">
        <div className="page page--narrow py-8 sm:py-10">
          <div className="card text-center">
            <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <AlertCircle className="h-5 w-5" />
            </span>
            <p className="page-subtitle mb-4">No submission data found</p>
            <Link to="/submit" className="text-[13px] font-semibold text-blue-600 hover:text-blue-700">
              Submit a new suggestion
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="w-full">
      <div className="page page--narrow py-8 sm:py-10">
        <PageHeader
          icon={CheckCircle}
          eyebrow="Submission Complete"
          title="Suggestion Submitted!"
          subtitle="Thank you for your suggestion. Your feedback has been received."
          iconClass="bg-emerald-50 text-emerald-600"
        />

        <div className="card">
          <div className="card card--subtle mb-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Reference Number</p>
            <div className="flex items-center justify-center gap-2">
              <code className="text-sm font-mono font-bold text-blue-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 break-all">
                {referenceNumber}
              </code>
              <button
                onClick={copyToClipboard}
                className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                title="Copy to clipboard"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            {copied && (
              <p className="text-xs font-medium text-emerald-600 mt-2">Copied to clipboard!</p>
            )}
          </div>

          <div className="alert alert--info text-left flex-col gap-1 mb-5">
            <p className="font-semibold">Suggestion:</p>
            <p>{title}</p>
          </div>

          <p className="page-subtitle mb-5">
            Save this reference number to track the status of your suggestion.
          </p>

          <div className="stack">
            <Link
              to="/track"
              className="btn btn-primary"
            >
              Track Status
            </Link>
            <Link
              to="/submit"
              className="btn btn-secondary"
            >
              Submit Another Suggestion
            </Link>
            <Link
              to="/"
              className="btn btn-ghost"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
