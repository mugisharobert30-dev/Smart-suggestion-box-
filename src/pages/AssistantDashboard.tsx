import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClipboardList, LogOut, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, isManagementRole } from '../utils/helpers'
import type { Suggestion, Response } from '../types'
import { useToast } from '../components/toast-context'
import { useCategories } from '../hooks/useCategories'

type ManagedSuggestion = Suggestion & {
  pending_staff_messages?: number
  pending_management_messages?: number
}

export default function AssistantDashboard() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { categoryLabels } = useCategories()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [suggestions, setSuggestions] = useState<ManagedSuggestion[]>([])
  const [responses, setResponses] = useState<Response[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selected = suggestions.find(s => s.id === selectedId) || null

  useEffect(() => { void checkAuth() }, [])
  useEffect(() => {
    if (!user || authError) return
    void fetchSuggestions()
  }, [user, authError])

  useEffect(() => {
    if (!selectedId) { setResponses([]); return }
    void (async () => {
      const { data } = await supabase
        .from('responses')
        .select('*')
        .eq('suggestion_id', selectedId)
        .order('created_at', { ascending: true })
      setResponses((data || []) as Response[])
    })()
  }, [selectedId])

  const checkAuth = async () => {
    try {
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error) throw error
      if (!session) { navigate('/admin/login'); return }
      const { data: profile, error: pErr } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .single()
      if (pErr) throw pErr
      const role = (profile?.role || '').toLowerCase()
      if (role !== 'assistant') {
        if (isManagementRole(role)) { navigate('/admin/dashboard'); return }
        await supabase.auth.signOut()
        navigate('/admin/login')
        return
      }
      setUser(session.user)
    } catch (e: any) {
      setAuthError(e?.message || 'Unable to verify access.')
      showToast(e?.message || 'Unable to verify access.', 'error')
    } finally {
      setLoading(false)
    }
  }

  const fetchSuggestions = async () => {
    const { data, error } = await supabase
      .from('management_suggestions')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) { showToast(error.message || 'Failed to load assignments.', 'error'); return }
    setSuggestions((data || []) as ManagedSuggestion[])
    if (!selectedId && data && data.length) setSelectedId((data[0] as any).id)
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    navigate('/admin/login')
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-[var(--text-secondary)]">Loading...</div>
  }

  if (authError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="card max-w-md text-center">
          <p className="text-sm text-red-600">{authError}</p>
          <button className="btn btn-primary mt-4" onClick={() => navigate('/admin/login')}>Back to login</button>
        </div>
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-[var(--bg)]">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="portal-pill">Assistant workspace</span>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">Assigned suggestions</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">Read-only view of suggestions assigned to you.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary" onClick={() => void fetchSuggestions()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
            </button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="card p-0 overflow-hidden">
            <div className="border-b border-[var(--border-light)] px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">Assignments ({suggestions.length})</p>
            </div>
            <div className="max-h-[70vh] overflow-y-auto px-1">
              {suggestions.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]">
                  <ClipboardList className="mx-auto mb-2 h-8 w-8 text-[var(--text-muted)]" />
                  No suggestions assigned yet.
                </div>
              ) : suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`suggestion-card w-full border-b border-[var(--border-light)] px-3 py-3 text-left hover:bg-[var(--surface-muted)] ${selectedId === s.id ? 'bg-[var(--gold-soft)]' : ''}`}
                >
                  <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">{s.title}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{s.reference_number} ? {s.status.replace('_', ' ')}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="card zoom-card">
            {!selected ? (
              <p className="text-sm text-[var(--text-secondary)]">Select an assigned suggestion to view details.</p>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">{selected.reference_number}</p>
                  <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">{selected.title}</h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {categoryLabels[selected.category] || selected.category} ? {selected.status.replace('_', ' ')} ? {formatDate(selected.created_at)}
                  </p>
                </div>
                <div className="neu-inset-sm p-4">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">{selected.description}</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Conversation (read-only)</h3>
                  <div className="mt-2 space-y-2">
                    {responses.length === 0 ? (
                      <p className="text-sm text-[var(--text-secondary)]">No responses yet.</p>
                    ) : responses.map((r) => (
                      <div key={r.id} className="rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3.5 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          {r.author_role === 'staff' ? 'Staff' : 'Management'} ? {formatDate(r.created_at)}
                        </p>
                        <p className="mt-1 text-sm whitespace-pre-wrap text-[var(--text-primary)]">{r.response_text}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">This workspace is read-only. Contact your admin/recipient for updates.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

