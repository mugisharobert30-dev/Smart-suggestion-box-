import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { 
  LogOut, Filter, Search, Download, MessageSquare, 
  Clock, CheckCircle, AlertCircle, XCircle, Star,
  UserPlus, Users, Pencil, Trash2, ShieldCheck,
  LayoutDashboard, ArrowLeft, Menu, X, UserRound, Send,
  Activity, ArrowUpRight
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, isAdminRole } from '../utils/helpers'
import { 
  CATEGORY_LABELS, STATUS_LABELS, STATUS_COLORS, 
} from '../types'
import type { SuggestionCategory, SuggestionStatus, Response } from '../types'

interface Suggestion {
  id: string
  reference_number: string
  title: string
  description: string
  category: SuggestionCategory
  anonymous: boolean
  submitter_id: string | null
  status: SuggestionStatus
  priority: boolean
  created_at: string
  updated_at: string
}

interface AdminProfile {
  user_id: string
  display_name: string | null
  role: string
  created_at: string
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [filters, setFilters] = useState({
    category: '',
    status: '',
    search: '',
    priority: ''
  })
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null)
  const [activeTab, setActiveTab] = useState<'details' | 'manage' | 'respond'>('details')
  const [responseText, setResponseText] = useState('')
  const [decision, setDecision] = useState<'accepted' | 'rejected' | ''>('')
  const [responses, setResponses] = useState<Response[]>([])
  const [responsesLoading, setResponsesLoading] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    accepted: 0,
    priority: 0
  })
  const [role, setRole] = useState('')
  const [showAdmins, setShowAdmins] = useState(false)
  const [admins, setAdmins] = useState<AdminProfile[]>([])
  const [adminForm, setAdminForm] = useState({ displayName: '', email: '', password: '' })
  const [adminSaving, setAdminSaving] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [adminSuccess, setAdminSuccess] = useState('')
  const [editingAdmin, setEditingAdmin] = useState<AdminProfile | null>(null)
  const [adminEditForm, setAdminEditForm] = useState({ displayName: '', role: 'admin', password: '' })
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    checkAuth()
  }, [])

  useEffect(() => {
    if (user) {
      fetchSuggestions()
      fetchStats()
      fetchAdmins()
    }
  }, [user])

  useEffect(() => {
    if (selectedSuggestion) {
      fetchResponses(selectedSuggestion.id)
    } else {
      setResponses([])
    }
  }, [selectedSuggestion?.id])

  const checkAuth = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      navigate('/admin/login')
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('user_id', session.user.id)
      .single()

    if (!profile || !isAdminRole(profile.role)) {
      await supabase.auth.signOut()
      navigate('/admin/login')
      return
    }

    setRole((profile.role || '').toLowerCase())
    setUser(session.user)
  }

  const fetchAdmins = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id, display_name, role, created_at')
      .in('role', ['admin', 'superadmin'])
      .order('created_at', { ascending: true })

    if (!error && data) setAdmins(data as AdminProfile[])
  }

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminError('')
    setAdminSuccess('')

    if (!adminForm.displayName.trim() || !adminForm.email.trim()) {
      setAdminError('Name and email are required.')
      return
    }
    if (adminForm.password.length < 6) {
      setAdminError('Password must be at least 6 characters.')
      return
    }

    setAdminSaving(true)
    try {
      const { error } = await supabase.rpc('create_admin_account', {
        p_email: adminForm.email.trim(),
        p_password: adminForm.password,
        p_display_name: adminForm.displayName.trim()
      })

      if (error) throw error

      setAdminSuccess(`Admin account created for ${adminForm.email.trim()}.`)
      setAdminForm({ displayName: '', email: '', password: '' })
      fetchAdmins()
    } catch (err: any) {
      setAdminError(err?.message || 'Failed to create admin.')
    } finally {
      setAdminSaving(false)
    }
  }

  const startEditAdmin = (admin: AdminProfile) => {
    setAdminError('')
    setAdminSuccess('')
    setEditingAdmin(admin)
    setAdminEditForm({
      displayName: admin.display_name || '',
      role: admin.role === 'superadmin' ? 'superadmin' : 'admin',
      password: ''
    })
  }

  const saveAdminChanges = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingAdmin) return

    setAdminError('')
    setAdminSuccess('')
    setAdminSaving(true)
    try {
      const { error } = await supabase.rpc('update_admin_account', {
        p_user_id: editingAdmin.user_id,
        p_display_name: adminEditForm.displayName.trim(),
        p_role: adminEditForm.role,
        p_password: adminEditForm.password ? adminEditForm.password : null
      })

      if (error) throw error

      setAdminSuccess('Admin account updated.')
      setEditingAdmin(null)
      fetchAdmins()
    } catch (err: any) {
      setAdminError(err?.message || 'Failed to update admin.')
    } finally {
      setAdminSaving(false)
    }
  }

  const deleteAdmin = async (admin: AdminProfile) => {
    const label = admin.display_name || admin.user_id
    if (!window.confirm(`Delete admin "${label}"? This cannot be undone.`)) return

    setAdminError('')
    setAdminSuccess('')
    setAdminSaving(true)
    try {
      const { error } = await supabase.rpc('delete_admin_account', {
        p_user_id: admin.user_id
      })

      if (error) throw error

      setAdminSuccess('Admin account deleted.')
      if (editingAdmin?.user_id === admin.user_id) setEditingAdmin(null)
      fetchAdmins()
    } catch (err: any) {
      setAdminError(err?.message || 'Failed to delete admin.')
    } finally {
      setAdminSaving(false)
    }
  }

  const fetchSuggestions = async (overrides?: Partial<typeof filters>) => {
    const activeFilters = { ...filters, ...overrides }
    setLoading(true)
    try {
      let query = supabase
        .from('suggestions')
        .select('*')
        .order('created_at', { ascending: false })

      if (activeFilters.category) {
        query = query.eq('category', activeFilters.category)
      }
      if (activeFilters.status === 'pending') {
        query = query.in('status', ['submitted', 'under_review'])
      } else if (activeFilters.status === 'active') {
        query = query.in('status', ['accepted', 'in_progress'])
      } else if (activeFilters.status) {
        query = query.eq('status', activeFilters.status)
      }
      if (activeFilters.priority === 'true') {
        query = query.eq('priority', true)
      }

      const { data, error } = await query
      if (error) throw error

      let filteredData = data || []
      if (activeFilters.search) {
        const searchLower = activeFilters.search.toLowerCase()
        filteredData = filteredData.filter(s => 
          s.title.toLowerCase().includes(searchLower) ||
          s.description.toLowerCase().includes(searchLower) ||
          s.reference_number.toLowerCase().includes(searchLower)
        )
      }

      setSuggestions(filteredData)
    } catch (error) {
      console.error('Error fetching suggestions:', error)
    } finally {
      setLoading(false)
    }
  }

  const applyQuickFilter = (next: Partial<typeof filters>) => {
    const updated = {
      category: '',
      status: '',
      priority: '',
      search: '',
      ...next
    }
    setFilters(updated)
    fetchSuggestions(updated)
  }

  const fetchStats = async () => {
    try {
      const { data: all } = await supabase.from('suggestions').select('status, priority')
      if (all) {
        setStats({
          total: all.length,
          pending: all.filter(s => s.status === 'submitted' || s.status === 'under_review').length,
          accepted: all.filter(s => s.status === 'accepted' || s.status === 'in_progress').length,
          priority: all.filter(s => s.priority).length
        })
      }
    } catch (error) {
      console.error('Error fetching stats:', error)
    }
  }

  const updateSuggestion = async (suggestionId: string, updates: Partial<Suggestion>) => {
    setUpdating(true)
    try {
      const { error } = await supabase
        .from('suggestions')
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', suggestionId)

      if (error) throw error

      if (selectedSuggestion?.id === suggestionId) {
        setSelectedSuggestion({ ...selectedSuggestion, ...updates })
      }

      fetchSuggestions()
      fetchStats()
    } catch (error) {
      console.error('Error updating suggestion:', error)
    } finally {
      setUpdating(false)
    }
  }

  const fetchResponses = async (suggestionId: string) => {
    setResponsesLoading(true)
    try {
      const { data, error } = await supabase
        .from('responses')
        .select('*')
        .eq('suggestion_id', suggestionId)
        .order('created_at', { ascending: true })

      if (error) throw error
      setResponses((data || []) as Response[])
    } catch (error) {
      console.error('Error fetching responses:', error)
      setResponses([])
    } finally {
      setResponsesLoading(false)
    }
  }

  const submitResponse = async (nextDecision: 'accepted' | 'rejected') => {
    if (!selectedSuggestion) return

    setUpdating(true)
    try {
      const fallback =
        nextDecision === 'accepted' ? 'Suggestion accepted.' : 'Suggestion rejected.'
      const payload: Record<string, unknown> = {
        suggestion_id: selectedSuggestion.id,
        admin_id: user.id,
        response_text: responseText.trim() || fallback,
        decision: nextDecision
      }

      let { error } = await supabase.from('responses').insert(payload)

      if (error && /decision/i.test(error.message)) {
        delete payload.decision
        ;({ error } = await supabase.from('responses').insert(payload))
      }

      if (error) throw error

      const { error: statusError } = await supabase
        .from('suggestions')
        .update({ status: nextDecision, updated_at: new Date().toISOString() })
        .eq('id', selectedSuggestion.id)

      if (statusError) throw statusError

      setResponseText('')
      setDecision('')
      setSelectedSuggestion({ ...selectedSuggestion, status: nextDecision })
      fetchResponses(selectedSuggestion.id)
      fetchSuggestions()
      fetchStats()
    } catch (error) {
      console.error('Error adding response:', error)
      alert('Error adding response')
    } finally {
      setUpdating(false)
    }
  }

  const exportToCSV = () => {
    const headers = ['Reference', 'Title', 'Category', 'Status', 'Priority', 'Anonymous', 'Created']
    const rows = suggestions.map(s => [
      s.reference_number,
      s.title,
      CATEGORY_LABELS[s.category],
      STATUS_LABELS[s.status],
      s.priority ? 'Yes' : 'No',
      s.anonymous ? 'Yes' : 'No',
      formatDate(s.created_at)
    ])

    const csvContent = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `suggestions-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    navigate('/admin/login')
  }

  const getStatusIcon = (status: SuggestionStatus) => {
    switch (status) {
      case 'submitted': return <Clock className="h-4 w-4" />
      case 'under_review': return <AlertCircle className="h-4 w-4" />
      case 'accepted':
      case 'in_progress': return <CheckCircle className="h-4 w-4" />
      case 'rejected': return <XCircle className="h-4 w-4" />
      default: return <Clock className="h-4 w-4" />
    }
  }

  return (
    <div className="min-h-screen">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-slate-200/80 px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-500/20">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold tracking-tight text-slate-900">
              Smart Suggestion Box
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-400">
              Management
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
            className="btn btn-ghost ml-auto p-2 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Workspace
          </p>
          <div className="flex items-center gap-2.5 rounded-xl bg-blue-50 px-3 py-2.5 text-[13px] font-semibold text-blue-700">
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            Dashboard
          </div>
          <div className="mt-1 space-y-1">
            {role === 'superadmin' && (
              <button
                type="button"
                onClick={() => {
                  setShowAdmins(true)
                  setSidebarOpen(false)
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700"
              >
                <Users className="h-4 w-4 shrink-0" />
                Manage Admins
              </button>
            )}
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-slate-600 hover:bg-blue-50 hover:text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              Back to Site
            </Link>
          </div>
        </div>

        <div className="border-t border-slate-200/80 p-3">
          {user?.email && (
            <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-700">
                {(user.email as string).charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 truncate text-xs text-slate-600">{user.email}</span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="btn btn-ghost w-full justify-start text-rose-600 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="lg:pl-[248px]">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur sm:px-5 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            className="btn btn-ghost p-2"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-sm font-semibold tracking-tight text-slate-900">
            Admin Dashboard
          </span>
        </div>

        <main className="mx-auto w-full max-w-[1200px] px-3 py-6 sm:px-5 sm:py-8">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">
                Management Console
              </p>
              <h1 className="page-title mt-2">Suggestion Overview</h1>
              <p className="page-subtitle">
                Review feedback, prioritize what matters, and keep staff in the loop.
              </p>
            </div>
            <button onClick={exportToCSV} className="btn btn-secondary self-start sm:self-auto">
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link
              to="/admin/dashboard"
              onClick={() => applyQuickFilter({})}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-lg hover:shadow-blue-500/5"
            >
              <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-blue-500 via-blue-300 to-transparent" />
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <MessageSquare className="h-5 w-5" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-blue-500" />
              </div>
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Total Suggestions
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">{stats.total}</p>
                  <span className="text-[11px] text-slate-400">View all</span>
                </div>
              </div>
            </Link>

            <Link
              to="/admin/dashboard?status=pending"
              onClick={() => applyQuickFilter({ status: 'pending' })}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-200 hover:shadow-lg hover:shadow-amber-500/5"
            >
              <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-amber-500 via-amber-300 to-transparent" />
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Clock className="h-5 w-5" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-amber-500" />
              </div>
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Awaiting Review
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">{stats.pending}</p>
                  <span className="text-[11px] text-slate-400">Open queue</span>
                </div>
              </div>
            </Link>

            <Link
              to="/admin/dashboard?status=active"
              onClick={() => applyQuickFilter({ status: 'active' })}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-200 hover:shadow-lg hover:shadow-emerald-500/5"
            >
              <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-emerald-500 via-emerald-300 to-transparent" />
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Activity className="h-5 w-5" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-emerald-500" />
              </div>
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  In Progress
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">{stats.accepted}</p>
                  <span className="text-[11px] text-slate-400">Accepted + active</span>
                </div>
              </div>
            </Link>

            <Link
              to="/admin/dashboard?priority=true"
              onClick={() => applyQuickFilter({ priority: 'true' })}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg hover:shadow-indigo-500/5"
            >
              <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-indigo-500 via-indigo-300 to-transparent" />
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <Star className="h-5 w-5" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-indigo-500" />
              </div>
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  High Priority
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <p className="text-2xl font-bold tracking-tight text-slate-900">{stats.priority}</p>
                  <span className="text-[11px] text-slate-400">Needs attention</span>
                </div>
              </div>
            </Link>
          </div>

        <div className="mb-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="border-b border-slate-200/80 p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="section-title">All Suggestions</h2>
                <p className="page-subtitle">
                  {suggestions.length} {suggestions.length === 1 ? 'result' : 'results'} in the current view
                </p>
              </div>
              <span className="hidden rounded-full bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-700 sm:inline">
                Live queue
              </span>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <div className="w-full sm:flex-1 sm:min-w-64">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search suggestions..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    onKeyPress={(e) => e.key === 'Enter' && fetchSuggestions()}
                    className="form-input pl-10"
                  />
                </div>
              </div>
              <select
                value={filters.category}
                onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                className="form-input w-full sm:w-auto"
              >
                <option value="">All Categories</option>
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              <select
                value={filters.status}
                onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                className="form-input w-full sm:w-auto"
              >
                <option value="">All Status</option>
                <option value="pending">Pending (submitted + under review)</option>
                <option value="active">In Progress (accepted + active)</option>
                {Object.entries(STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              <select
                value={filters.priority}
                onChange={(e) => setFilters({ ...filters, priority: e.target.value })}
                className="form-input w-full sm:w-auto"
              >
                <option value="">All Priorities</option>
                <option value="true">High Priority</option>
                <option value="false">Normal</option>
              </select>
              <button
                onClick={() => fetchSuggestions()}
                className="btn btn-primary w-full sm:w-auto"
              >
                <Filter className="h-4 w-4" />
                Apply
              </button>
            </div>
          </div>

          <div className="table-shell">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ref</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading...</td>
                  </tr>
                ) : suggestions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">No suggestions found</td>
                  </tr>
                ) : (
                  suggestions.map((suggestion) => (
                    <tr
                      key={suggestion.id}
                      onClick={() => {
                        setSelectedSuggestion(suggestion)
                        setActiveTab('details')
                      }}
                      className="cursor-pointer transition-colors hover:bg-blue-50/50"
                    >
                      <td className="whitespace-nowrap text-sm font-mono text-blue-600">
                        {suggestion.reference_number}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          {suggestion.priority && (
                            <Star className="h-4 w-4 text-amber-500 fill-current shrink-0" />
                          )}
                          <span className="text-sm font-medium text-slate-900 max-w-xs truncate">
                            {suggestion.title}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-full ${STATUS_COLORS[suggestion.status]}`}>
                          {getStatusIcon(suggestion.status)}
                          <span className="ml-1">{STATUS_LABELS[suggestion.status]}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-sm text-slate-500">
                        {formatDate(suggestion.created_at)}
                      </td>
                      <td className="whitespace-nowrap text-sm font-medium text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedSuggestion(suggestion)
                            setActiveTab('details')
                          }}
                          className="font-semibold text-blue-600 hover:text-blue-800"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {selectedSuggestion && (
          <div className="modal-backdrop">
            <div className="modal-panel max-w-2xl">
              <div className="p-5 sm:p-6 border-b border-slate-200/80">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl break-words">{selectedSuggestion.title}</h2>
                    <p className="text-sm text-slate-500">Ref: {selectedSuggestion.reference_number}</p>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedSuggestion(null)
                      setResponseText('')
                      setDecision('')
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    ×
                  </button>
                </div>

                <div className="mt-4 flex gap-1 rounded-xl bg-slate-100 p-1">
                  {([
                    { key: 'details', label: 'Details' },
                    { key: 'manage', label: 'Manage' },
                    { key: 'respond', label: 'Respond' }
                  ] as const).map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setActiveTab(tab.key)}
                      className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
                        activeTab === tab.key
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 sm:p-6">
                {activeTab === 'details' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-xs text-slate-500 uppercase tracking-wide">Category</p>
                        <p className="text-sm font-medium text-slate-900">{CATEGORY_LABELS[selectedSuggestion.category]}</p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-xs text-slate-500 uppercase tracking-wide">Status</p>
                        <span className={`inline-flex items-center px-2 py-1 mt-1 text-xs font-medium rounded-full ${STATUS_COLORS[selectedSuggestion.status]}`}>
                          {getStatusIcon(selectedSuggestion.status)}
                          <span className="ml-1">{STATUS_LABELS[selectedSuggestion.status]}</span>
                        </span>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-xs text-slate-500 uppercase tracking-wide">Priority</p>
                        <p className="text-sm font-medium text-slate-900 flex items-center gap-1">
                          {selectedSuggestion.priority ? (
                            <>
                              <Star className="h-4 w-4 text-amber-500 fill-current" />
                              High Priority
                            </>
                          ) : 'Normal'}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-xs text-slate-500 uppercase tracking-wide">Type</p>
                        <p className="text-sm font-medium text-slate-900">{selectedSuggestion.anonymous ? 'Anonymous' : 'Identified'}</p>
                      </div>
                    </div>

                    {!selectedSuggestion.anonymous && ((selectedSuggestion as any).submitter_name || (selectedSuggestion as any).submitter_email) && (
                      <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-sm">
                        <p className="font-medium text-blue-900">Submitter Information</p>
                        {(selectedSuggestion as any).submitter_name && <p className="text-blue-800">Name: {(selectedSuggestion as any).submitter_name}</p>}
                        {(selectedSuggestion as any).submitter_email && <p className="text-blue-800">Email: {(selectedSuggestion as any).submitter_email}</p>}
                      </div>
                    )}

                    <div>
                      <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Submitted</p>
                      <p className="text-sm text-slate-600 mb-3">{formatDate(selectedSuggestion.created_at)}</p>
                      <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Description</p>
                      <p className="text-slate-700 whitespace-pre-wrap">{selectedSuggestion.description}</p>
                    </div>
                  </div>
                )}

                {activeTab === 'manage' && (
                  <div className="space-y-4">
                    <div>
                      <label className="form-label">Status</label>
                      <select
                        value={selectedSuggestion.status}
                        onChange={(e) => updateSuggestion(selectedSuggestion.id, { status: e.target.value as SuggestionStatus })}
                        disabled={updating}
                        className="form-input"
                      >
                        {Object.entries(STATUS_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="form-label">Priority</label>
                      <button
                        onClick={() => updateSuggestion(selectedSuggestion.id, { priority: !selectedSuggestion.priority })}
                        disabled={updating}
                        className={`w-full px-3 py-2 rounded-xl border ${
                          selectedSuggestion.priority
                            ? 'bg-amber-50 border-amber-300 text-amber-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        {selectedSuggestion.priority ? '★ High Priority' : 'Mark as High Priority'}
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'respond' && (
                  <div className="space-y-5">
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="section-title">Conversation</h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                            Staff ↔ Management
                          </span>
                        </div>
                        <span className="text-xs text-slate-400">
                          Ref: {selectedSuggestion.reference_number}
                        </span>
                      </div>

                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 sm:p-4">
                        <div className="chat-scroll max-h-[340px] space-y-4 overflow-y-auto pr-1">
                          <div className="flex items-end gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-700">
                              {selectedSuggestion.anonymous
                                ? '?'
                                : (((selectedSuggestion as any).submitter_name as string | undefined)?.charAt(0)?.toUpperCase() || 'S')}
                            </span>
                            <div className="max-w-[78%]">
                              <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-slate-700">
                                  {selectedSuggestion.anonymous
                                    ? 'Anonymous staff member'
                                    : ((selectedSuggestion as any).submitter_name || 'Staff member')}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {formatDate(selectedSuggestion.created_at)}
                                </span>
                              </div>
                              <div className="rounded-2xl rounded-bl-sm border border-slate-200/80 bg-white p-3.5 shadow-sm">
                                <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
                                  {selectedSuggestion.description}
                                </p>
                              </div>
                            </div>
                          </div>

                          {responsesLoading ? (
                            <p className="py-2 text-center text-xs text-slate-400">
                              Loading conversation...
                            </p>
                          ) : responses.length === 0 ? (
                            <p className="mx-auto w-fit rounded-full bg-white px-3 py-1.5 text-[11px] text-slate-400 ring-1 ring-slate-200/80">
                              No management replies yet
                            </p>
                          ) : (
                            responses.map((response, index) => {
                              const previous = responses[index - 1]
                              const grouped = Boolean(
                                previous &&
                                  previous.admin_id === response.admin_id &&
                                  new Date(response.created_at).getTime() -
                                    new Date(previous.created_at).getTime() <
                                    5 * 60 * 1000
                              )
                              const isAccepted = response.decision === 'accepted'
                              const isRejected = response.decision === 'rejected'
                              return (
                                <div
                                  key={response.id}
                                  className={`flex items-end justify-end gap-2.5 ${grouped ? 'mt-2' : ''}`}
                                >
                                  <div className="max-w-[78%]">
                                    {!grouped && (
                                      <div className="mb-1 flex items-center justify-end gap-2">
                                        <span className="text-[11px] text-slate-400">
                                          {formatDate(response.created_at)}
                                        </span>
                                        <span className="text-xs font-semibold text-slate-700">
                                          {response.admin_id === user?.id ? 'You' : 'Management'}
                                        </span>
                                      </div>
                                    )}
                                    <div
                                      className={`rounded-2xl rounded-br-sm border p-3.5 shadow-sm ${
                                        isAccepted
                                          ? 'border-emerald-200 bg-emerald-50'
                                          : isRejected
                                            ? 'border-rose-200 bg-rose-50'
                                            : 'border-blue-100 bg-blue-50'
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
                                      <p className="mt-1 text-right text-[10px] text-slate-400">
                                        {formatDate(response.created_at)}
                                      </p>
                                    )}
                                  </div>
                                  {!grouped && (
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                                      <UserRound className="h-4 w-4" />
                                    </span>
                                  )}
                                </div>
                              )
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 sm:p-4">
                      <label className="form-label">Reply as management</label>
                      <textarea
                        value={responseText}
                        onChange={(e) => setResponseText(e.target.value)}
                        rows={2}
                        className="form-input"
                        placeholder="Write a reply to this suggestion..."
                      />
                      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setDecision('accepted')}
                            disabled={updating}
                            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${
                              decision === 'accepted'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                            }`}
                          >
                            <CheckCircle className="h-4 w-4" />
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => setDecision('rejected')}
                            disabled={updating}
                            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${
                              decision === 'rejected'
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-rose-50'
                            }`}
                          >
                            <XCircle className="h-4 w-4" />
                            Reject
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => decision && submitResponse(decision)}
                          disabled={updating || !decision}
                          className="btn btn-primary sm:min-w-[170px]"
                        >
                          <Send className="h-4 w-4" />
                          {updating
                            ? 'Sending...'
                            : decision === 'accepted'
                              ? 'Send & Accept'
                              : decision === 'rejected'
                                ? 'Send & Reject'
                                : 'Select a decision'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {showAdmins && (
          <div className="modal-backdrop">
            <div className="modal-panel max-w-2xl">
              <div className="p-5 sm:p-6 border-b border-slate-200/80 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">Manage Admins</h2>
                  <p className="text-sm text-slate-500">Create an account and grant it admin access.</p>
                </div>
                <button
                  onClick={() => {
                    setShowAdmins(false)
                    setAdminError('')
                    setAdminSuccess('')
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  ×
                </button>
              </div>

              <div className="space-y-5 p-5 sm:p-6">
                {adminError && (
                  <div className="alert alert--error">{adminError}</div>
                )}
                {adminSuccess && (
                  <div className="alert alert--success">{adminSuccess}</div>
                )}

                <form onSubmit={createAdmin} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Full name"
                      value={adminForm.displayName}
                      onChange={(e) => setAdminForm({ ...adminForm, displayName: e.target.value })}
                      className="form-input"
                    />
                    <input
                      type="email"
                      placeholder="Email address"
                      value={adminForm.email}
                      onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <input
                    type="password"
                    placeholder="Temporary password (min 6 characters)"
                    value={adminForm.password}
                    onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                    className="form-input"
                  />
                  <button
                    type="submit"
                    disabled={adminSaving}
                    className="btn btn-primary"
                  >
                    <UserPlus className="h-4 w-4" />
                    {adminSaving ? 'Creating...' : 'Create Admin'}
                  </button>
                </form>

                {editingAdmin && (
                  <form onSubmit={saveAdminChanges} className="p-4 border border-blue-200 bg-blue-50 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-blue-900">
                        Edit {editingAdmin.display_name || 'admin'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setEditingAdmin(null)}
                        className="text-sm text-blue-700 hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        placeholder="Full name"
                        value={adminEditForm.displayName}
                        onChange={(e) => setAdminEditForm({ ...adminEditForm, displayName: e.target.value })}
                        className="form-input"
                      />
                      <select
                        value={adminEditForm.role}
                        onChange={(e) => setAdminEditForm({ ...adminEditForm, role: e.target.value })}
                        disabled={editingAdmin.user_id === user?.id}
                        className="form-input disabled:bg-slate-100"
                      >
                        <option value="admin">Admin</option>
                        <option value="superadmin">Superadmin</option>
                      </select>
                    </div>
                    <input
                      type="password"
                      placeholder="New password (leave blank to keep current)"
                      value={adminEditForm.password}
                      onChange={(e) => setAdminEditForm({ ...adminEditForm, password: e.target.value })}
                      className="form-input"
                    />
                    <button
                      type="submit"
                      disabled={adminSaving}
                      className="btn btn-primary"
                    >
                      {adminSaving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </form>
                )}

                <div>
                  <h3 className="section-title mb-2">Existing Admins</h3>
                  <div className="border border-slate-200/80 rounded-xl divide-y divide-slate-200/80">
                    {admins.length === 0 ? (
                      <p className="p-3 text-sm text-slate-500">No admins found.</p>
                    ) : (
                      admins.map((admin) => (
                        <div key={admin.user_id} className="p-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">{admin.display_name || 'Unnamed admin'}</p>
                            <p className="text-xs text-slate-500 font-mono truncate">{admin.user_id}</p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className={`px-2 py-1 text-xs font-medium rounded-full ${
                                admin.role === 'superadmin'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-blue-50 text-blue-700'
                              }`}
                            >
                              {admin.role}
                            </span>
                            <button
                              type="button"
                              onClick={() => startEditAdmin(admin)}
                              aria-label="Edit admin"
                              title="Edit admin"
                              className="rounded-lg p-2 text-blue-600 hover:bg-blue-50 hover:text-blue-800"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            {admin.user_id !== user?.id && (
                              <button
                                type="button"
                                onClick={() => deleteAdmin(admin)}
                                disabled={adminSaving}
                                aria-label="Delete admin"
                                title="Delete admin"
                                className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        </main>
      </div>
    </div>
  )
}
