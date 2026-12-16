import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, Eye, EyeOff, LockKeyhole, Mail, Shield } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isAdminRole, isRecipientRole } from '../utils/helpers'
import PageHeader from '../components/PageHeader'
import { useToast } from '../components/toast-context'
import NotificationBell from '../components/NotificationBell'

export default function AdminLogin() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password,
      })

      if (authError) throw authError

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', data.user.id)
        .maybeSingle()

      if (profileError) throw profileError

      if (!profile) {
        await supabase.auth.signOut()
        throw new Error('No profile found for this account. Add a row to the profiles table with role "admin".')
      }

      const role = (profile.role || '').toLowerCase()
      if (role === 'assistant') {
        navigate('/assistant/dashboard')
        return
      }

      if (isRecipientRole(role)) {
        await supabase.auth.signOut()
        throw new Error('Recipient accounts must use the recipient login page.')
      }

      if (!isAdminRole(role)) {
        await supabase.auth.signOut()
        throw new Error('Access denied. This account does not have admin access.')
      }

      navigate('/admin/dashboard')
    } catch (err: any) {
      const message = err.message || 'An error occurred during login'
      setError(message)
      showToast(message, 'error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main id="main-content" className="w-full">
      <div className="page page--auth py-8 sm:py-10">
        <div className="mb-2 flex justify-end">
          <NotificationBell />
        </div>
        <PageHeader
          icon={Shield}
          eyebrow="Secure Access"
          title="Admin Login"
          subtitle="Sign in to access your management workspace"
          iconClass="bg-[var(--primary-soft)] text-[color:var(--accent-ink)]"
        />

        <div className="card">
          <div className="neu-inset-sm mb-5 flex items-start gap-2.5 p-3">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--accent-ink)]" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-[color:var(--text-secondary)]">
              Management access is limited to authorized team accounts.
            </p>
          </div>

          {error && (
            <div className="alert alert--error mb-5" role="alert" aria-live="assertive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit} aria-busy={loading}>
            <div>
              <label htmlFor="email" className="form-label">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="form-input pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--text-secondary)]"
                  aria-hidden="true"
                />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="form-input pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[color:var(--text-secondary)] transition hover:text-[color:var(--text-primary)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="btn btn-primary w-full"
            >
              {loading ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign in</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
