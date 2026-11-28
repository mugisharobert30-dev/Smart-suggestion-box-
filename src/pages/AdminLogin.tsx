import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Shield, AlertCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { isAdminRole } from '../utils/helpers'
import PageHeader from '../components/PageHeader'

export default function AdminLogin() {
  const navigate = useNavigate()
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })
  const [loading, setLoading] = useState(false)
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

      // Check if user has admin role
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

      if (!isAdminRole(profile.role)) {
        await supabase.auth.signOut()
        throw new Error('Access denied. This account is not an admin. Set its role to "admin" or "superadmin" in the profiles table.')
      }

      navigate('/admin/dashboard')
    } catch (err: any) {
      setError(err.message || 'An error occurred during login')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="w-full">
      <div className="page page--auth py-8 sm:py-10">
        <PageHeader
          icon={Shield}
          eyebrow="Secure Access"
          title="Admin Login"
          subtitle="Sign in to access the management dashboard"
          iconClass="bg-indigo-50 text-indigo-600"
        />

        <div className="card">
          {error && (
            <div className="alert alert--error mb-5">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="form-label">
                Email Address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="form-input"
              />
            </div>

            <div>
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                className="form-input"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}
