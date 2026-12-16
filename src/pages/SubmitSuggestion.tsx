import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send, AlertCircle, MessageSquarePlus, PenLine, ListFilter, UserRound, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/toast-context'
import { generateReferenceNumber } from '../utils/helpers'
import { useCategories } from '../hooks/useCategories'
import { rememberReference } from '../lib/mySuggestions'
import type { SuggestionCategory } from '../types'

type SuggestionFormProps = {
  onSubmitted?: (referenceNumber: string, title: string) => void
  compact?: boolean
}

export function SuggestionForm({ onSubmitted, compact = false }: SuggestionFormProps) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { categories } = useCategories()
  const [team, setTeam] = useState<{user_id: string; display_name: string | null; role: string}[]>([])
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: '' as SuggestionCategory | '',
    anonymous: true,
    submitterName: '',
    submitterEmail: '',
    directedTo: [] as string[]
  })

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.rpc('list_management_team')
      if (Array.isArray(data)) setTeam(data as any)
    })()
  }, [])
  const [showIdentity, setShowIdentity] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleDescriptionChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setFormData({ ...formData, description: e.target.value })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    if (!formData.title.trim() || !formData.description.trim() || !formData.category) {
      const message = 'Please fill in all required fields'
      setError(message)
      showToast(message, 'error')
      setLoading(false)
      return
    }

    try {
      const referenceNumber = generateReferenceNumber()
      const hasIdentity = showIdentity && (formData.submitterName?.trim() || formData.submitterEmail?.trim())
      const isAnonymous = !hasIdentity

      const directedTo = formData.directedTo.length > 0 ? formData.directedTo : null

      const { error: submitError } = await supabase
        .from('suggestions')
        .insert({
          reference_number: referenceNumber,
          title: formData.title.trim(),
          description: formData.description.trim(),
          category: formData.category,
          anonymous: isAnonymous,
          submitter_name: hasIdentity ? formData.submitterName.trim() || null : null,
          submitter_email: hasIdentity ? formData.submitterEmail.trim() || null : null,
          directed_to: directedTo,
          status: 'submitted',
          priority: false
        })

      if (submitError) throw submitError

      rememberReference(referenceNumber)
      showToast('Suggestion submitted successfully.', 'success')
      if (onSubmitted) {
        onSubmitted(referenceNumber, formData.title.trim())
      } else {
        navigate('/submit/success', {
          state: {
            referenceNumber,
            title: formData.title
          }
        })
      }
    } catch (err: any) {
      const message = err.message || 'An error occurred while submitting'
      setError(message)
      showToast(message, 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={compact ? '' : 'card'}>
      {error && (
        <div className={`alert alert--error ${compact ? 'mb-4' : 'mb-6'}`} role="alert" aria-live="assertive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className={compact ? 'space-y-4' : 'space-y-6'} aria-busy={loading}>
          <section>
            <div className={`${compact ? 'mb-2' : 'mb-4'} flex items-start gap-3`}>
              <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                <PenLine className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="section-title">Your Suggestion</h2>
                <p className="page-subtitle">Tell us what you would like to improve and why it matters.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="title" className="form-label">
                  Suggestion Title *
                </label>
                <input
                  type="text"
                  id="title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="form-input"
                  placeholder="Brief summary of your suggestion"
                  maxLength={100}
                  aria-describedby="title-hint title-counter"
                  required
                />
                <div
                  id="title-hint"
                  className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-[color:var(--text-secondary)]"
                >
                  <span>A short, clear summary works best</span>
                  <span
                    id="title-counter"
                    className="shrink-0 tabular-nums"
                    aria-live="polite"
                  >
                    {formData.title.length}/100
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="description" className="form-label">
                  Description *
                </label>
                <textarea
                  id="description"
                  value={formData.description}
                  onChange={handleDescriptionChange}
                  rows={compact ? 4 : 6}
                  className="form-input"
                  placeholder="Provide detailed explanation of your suggestion..."
                  required
                />
              </div>
            </div>
          </section>

          <div className="neu-divider" />

          <section>
            <div className={`${compact ? 'mb-2' : 'mb-4'} flex items-start gap-3`}>
              <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                <ListFilter className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="section-title">Category</h2>
                <p className="page-subtitle">Choose the area your suggestion belongs to.</p>
              </div>
            </div>

            <div>
              <label htmlFor="category" className="form-label">
                Category *
              </label>
              <select
                id="category"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value as SuggestionCategory })}
                className="form-input"
                required
              >
                <option value="">Select a category</option>
                {categories.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className="neu-divider" />

          <section>
            <div className={`${compact ? 'mb-2' : 'mb-4'} flex items-start gap-3`}>
              <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                <Users className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="section-title">Route to (optional)</h2>
                <p className="page-subtitle">Choose specific recipients. Leave empty to send to the whole management team.</p>
              </div>
            </div>
            {team.length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {team.map((member) => {
                  const checked = formData.directedTo.includes(member.user_id)
                  return (
                    <label key={member.user_id} className="flex items-center gap-2.5 rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...formData.directedTo, member.user_id]
                            : formData.directedTo.filter(id => id !== member.user_id)
                          setFormData({ ...formData, directedTo: next })
                        }}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      <span className="min-w-0 truncate">{member.display_name || member.user_id.slice(0, 8)}</span>
                    </label>
                  )
                })}
              </div>
            ) : (
              <p className="text-[12px] text-[var(--text-secondary)]">No specific recipients listed; your suggestion will go to the management team.</p>
            )}
          </section>

          <div className="neu-divider" />

          <section>
            <div className={`${compact ? 'mb-2' : 'mb-4'} flex items-start gap-3`}>
              <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[color:var(--accent-ink)]">
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="section-title">Identity</h2>
                <p className="page-subtitle">You can share your details or stay completely anonymous.</p>
              </div>
            </div>

            <div className="card card--subtle">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[color:var(--text-primary)]">
                    Anonymous submission
                  </p>
                  <p className="page-subtitle mt-1">
                    Management will only see your suggestion, not your name or email.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIdentity(!showIdentity)}
                  aria-expanded={showIdentity}
                  aria-controls="identity-fields"
                  className="btn btn-secondary shrink-0"
                >
                  {showIdentity ? 'Hide my information' : "I'd like to provide my identity (optional)"}
                </button>
              </div>
            </div>

            <div
              id="identity-fields"
              className={showIdentity ? 'mt-4 grid gap-4 sm:grid-cols-2' : 'hidden'}
            >
              <div>
                <label htmlFor="submitterName" className="form-label">
                  Full Name
                </label>
                <input
                  type="text"
                  id="submitterName"
                  value={formData.submitterName}
                  onChange={(e) => setFormData({ ...formData, submitterName: e.target.value })}
                  className="form-input"
                  placeholder="Enter your full name (optional)"
                  autoComplete="name"
                />
              </div>
              <div>
                <label htmlFor="submitterEmail" className="form-label">
                  Email Address
                </label>
                <input
                  type="email"
                  id="submitterEmail"
                  value={formData.submitterEmail}
                  onChange={(e) => setFormData({ ...formData, submitterEmail: e.target.value })}
                  className="form-input"
                  placeholder="Enter your email (optional)"
                  autoComplete="email"
                />
              </div>
            </div>
          </section>

          <div className="neu-divider" />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="page-subtitle">
              Your suggestion will be reviewed by management and can be tracked with a reference number.
            </p>
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="btn btn-primary sm:min-w-[200px]"
            >
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Submit Suggestion</span>
                </>
              )}
            </button>
          </div>
      </form>
    </div>
  )
}

export default function SubmitSuggestion() {
  return (
    <div className="page page--portal py-8 sm:py-10">
      <PageHeader
        icon={MessageSquarePlus}
        eyebrow="New Submission"
        title="Submit a Suggestion"
        subtitle="Share your ideas to help improve the company. All fields marked with * are required."
      />
      <SuggestionForm />
    </div>
  )
}

