import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogOut, Filter, Search, Download, MessageSquare,
  Clock, CheckCircle, AlertCircle, XCircle, Star,
  UserPlus, Users, Pencil, Trash2, ShieldCheck,
  ArrowLeft, Menu, X, UserRound, BriefcaseBusiness, Send,
  Activity, Moon, Sun, Tag
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, isAdminRole } from '../utils/helpers'
import {
  STATUS_LABELS, STATUS_COLORS,
} from '../types'
import type { SuggestionCategory, SuggestionStatus, Response } from '../types'
import { useToast } from '../components/toast-context'
import { useCategories, type CategoryOption } from '../hooks/useCategories'
import NotificationBell from '../components/NotificationBell'

interface Suggestion {
  id: string
  reference_number: string
  title: string
  description: string
  category: SuggestionCategory
  anonymous: boolean
  submitter_id: string | null
  submitter_name?: string | null
  submitter_email?: string | null
  status: SuggestionStatus
  priority: boolean
  assigned_to?: string | null
  assigned_at?: string | null
  assigned_by?: string | null
  needs_staff_reply?: boolean
  needs_management_reply?: boolean
  pending_staff_messages?: number
  pending_management_messages?: number
  closed_at?: string | null
  resolution_summary?: string | null
  created_at: string
  updated_at: string
}

interface AdminProfile {
  user_id: string
  display_name: string | null
  role: string
  created_at: string
}

const RESPOND_STATUSES = ['under_review', 'in_progress', 'accepted', 'rejected'] as const

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

const ACTION_BUTTON_CLASS = `btn w-full px-3 py-1.5 text-[11px] sm:w-auto sm:min-w-[130px] ${FOCUS_RING}`

const STATUS_BUTTON_TONES: Record<
  (typeof RESPOND_STATUSES)[number],
  { soft: string; solid: string; send: string }
> = {
  under_review: {
    soft: 'border-[var(--status-review-border)] bg-[var(--status-review-bg)] text-[var(--status-review-ink)] hover:brightness-95',
    solid: 'border-[var(--status-review-ink)] bg-[var(--status-review-ink)] text-[var(--solid-ink)] font-semibold',
    send: 'bg-[var(--status-review-ink)] hover:brightness-110'
  },
  in_progress: {
    soft: 'border-[var(--status-progress-border)] bg-[var(--status-progress-bg)] text-[var(--status-progress-ink)] hover:brightness-95',
    solid: 'border-[var(--status-progress-ink)] bg-[var(--status-progress-ink)] text-[var(--solid-ink)] font-semibold',
    send: 'bg-[var(--status-progress-ink)] hover:brightness-110'
  },
  accepted: {
    soft: 'border-[var(--status-accepted-border)] bg-[var(--status-accepted-bg)] text-[var(--status-accepted-ink)] hover:brightness-95',
    solid: 'border-[var(--status-accepted-ink)] bg-[var(--status-accepted-ink)] text-[var(--solid-ink)] font-semibold',
    send: 'bg-[var(--status-accepted-ink)] hover:brightness-110'
  },
  rejected: {
    soft: 'border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-ink)] hover:brightness-95',
    solid: 'border-[var(--status-rejected-ink)] bg-[var(--status-rejected-ink)] text-[var(--solid-ink)] font-semibold',
    send: 'bg-[var(--status-rejected-ink)] hover:brightness-110'
  }
}

const CONFIRM_LABELS: Record<(typeof RESPOND_STATUSES)[number], string> = {
  under_review: 'Confirm Review',
  in_progress: 'Confirm Progress',
  accepted: 'Confirm Accepted',
  rejected: 'Confirm Rejected'
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  return error instanceof Error && error.message ? error.message : fallback
}

function nowIso() {
  return new Date().toISOString()
}

function slugifyCategory(label: string) {
  return label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function formatWorkspaceTime(value: string) {
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function AdminDashboard() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()
  const { categories: categoryOptions, categoryLabels, refreshCategories } = useCategories()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [user, setUser] = useState<any>(null)
  const [filters, setFilters] = useState({
    category: '',
    status: '',
    search: '',
    priority: '',
    assignedTo: ''
  })
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null)
  const [activeTab, setActiveTab] = useState<'details' | 'respond'>('details')
  const [responseText, setResponseText] = useState('')
  const [pendingStatus, setPendingStatus] = useState<SuggestionStatus | ''>('')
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
  const adminsDialogRef = useRef<HTMLDivElement>(null)
  const [showCategories, setShowCategories] = useState(false)
  const [newCategoryLabel, setNewCategoryLabel] = useState('')
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState('')
  const [categorySuccess, setCategorySuccess] = useState('')
  const [editingCategory, setEditingCategory] = useState<CategoryOption | null>(null)
  const [categoryEditLabel, setCategoryEditLabel] = useState('')
  const seenManagementNotificationsRef = useRef(new Set<string>())
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const [showFilters, setShowFilters] = useState(false)
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const stored = localStorage.getItem('theme')
      if (stored === 'dark' || stored === 'light') {
        return stored === 'dark'
      }
    } catch {}
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  useEffect(() => {
    const theme = darkMode ? 'dark' : 'light'
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', darkMode ? '#202626' : '#ECE4D5')
    try {
      localStorage.setItem('theme', theme)
    } catch {}
  }, [darkMode])

  useEffect(() => {
    checkAuth()
  }, [])

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') navigate('/admin/login')
    })
    return () => subscription.unsubscribe()
  }, [navigate])

  useEffect(() => {
    if (user && !authError) {
      fetchSuggestions()
      fetchStats()
      fetchAdmins()
    }
  }, [user, authError])

  useEffect(() => {
    if (selectedSuggestion) {
      fetchResponses(selectedSuggestion.id)
    } else {
      setResponses([])
    }
  }, [selectedSuggestion?.id])

  useEffect(() => {
    if (!selectedSuggestion || selectedSuggestion.closed_at) return
    const shouldOpen = selectedSuggestion.status === 'submitted'
    const shouldClear = (selectedSuggestion.pending_management_messages || 0) > 0
    if (!shouldOpen && !shouldClear) return

    let active = true
    void supabase
      .rpc('management_open_suggestion', { p_suggestion_id: selectedSuggestion.id })
      .then(async ({ error }) => {
        if (!active || error) return
        const { data } = await supabase
          .from('management_suggestions')
          .select('*')
          .eq('id', selectedSuggestion.id)
          .maybeSingle()
        if (active && data) {
          const next = data as Suggestion
          setSelectedSuggestion(next)
          setSuggestions((current) => current.map((item) => (item.id === next.id ? next : item)))
        }
      })

    return () => {
      active = false
    }
  }, [
    selectedSuggestion?.id,
    selectedSuggestion?.status,
    selectedSuggestion?.pending_management_messages,
    selectedSuggestion?.closed_at
  ])

  const checkAuth = async () => {
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      if (!session) {
        navigate('/admin/login')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('user_id', session.user.id)
        .single()

      if (profileError) throw profileError

      if (!profile || !isAdminRole(profile.role)) {
        await supabase.auth.signOut()
        navigate('/admin/login')
        return
      }

      setAuthError('')
      setRole((profile.role || '').toLowerCase())
      setUser(session.user)
    } catch (error) {
      const message = getErrorMessage(error, 'Unable to verify admin access.')
      setAuthError(message)
      setLoading(false)
      showToast(message, 'error')
    }
  }

  const fetchAdmins = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id, display_name, role, created_at')
      .in('role', ['admin', 'superadmin'])
      .order('created_at', { ascending: true })

    if (error) {
      showToast('Unable to load admin accounts.', 'error')
      return
    }
    if (data) setAdmins(data as AdminProfile[])
  }

  const getAssigneeName = (userId?: string | null) => {
    if (!userId) return 'Unassigned'
    const admin = admins.find(a => a.user_id === userId)
    return admin?.display_name || admin?.user_id || userId
  }

  const canChangeAssignee = role === 'superadmin'

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminError('')
    setAdminSuccess('')

    if (!adminForm.displayName.trim() || !adminForm.email.trim()) {
      setAdminError('Name and email are required.')
      showToast('Name and email are required.', 'error')
      return
    }
    if (adminForm.password.length < 6) {
      setAdminError('Password must be at least 6 characters.')
      showToast('Password must be at least 6 characters.', 'error')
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

      const message = `Admin account created for ${adminForm.email.trim()}.`
      setAdminSuccess(message)
      showToast(message, 'success')
      setAdminForm({ displayName: '', email: '', password: '' })
      fetchAdmins()
    } catch (err: any) {
      const message = getErrorMessage(err, 'Failed to create admin.')
      setAdminError(message)
      showToast(message, 'error')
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
      showToast('Admin account updated.', 'success')
      setEditingAdmin(null)
      fetchAdmins()
    } catch (err: any) {
      const message = getErrorMessage(err, 'Failed to update admin.')
      setAdminError(message)
      showToast(message, 'error')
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
      showToast('Admin account deleted.', 'success')
      if (editingAdmin?.user_id === admin.user_id) setEditingAdmin(null)
      fetchAdmins()
      fetchSuggestions()
    } catch (err: any) {
      const message = getErrorMessage(err, 'Failed to delete admin.')
      setAdminError(message)
      showToast(message, 'error')
    } finally {
      setAdminSaving(false)
    }
  }

  const closeCategories = () => {
    setShowCategories(false)
    setEditingCategory(null)
    setCategoryEditLabel('')
  }

  const createCategory = async (event: React.FormEvent) => {
    event.preventDefault()
    const label = newCategoryLabel.trim()
    const key = slugifyCategory(label)

    setCategoryError('')
    setCategorySuccess('')

    if (label.length < 2) {
      setCategoryError('Enter a category name with at least 2 characters.')
      return
    }
    if (!key) {
      setCategoryError('Use letters or numbers in the category name.')
      return
    }
    if (categoryOptions.some((category) => category.key === key || category.label.toLowerCase() === label.toLowerCase())) {
      setCategoryError('That category already exists.')
      return
    }

    setCategorySaving(true)
    try {
      const { error } = await supabase.from('categories').insert({
        key,
        label,
        created_by: user?.id ?? null
      })
      if (error) throw error

      await refreshCategories()
      setNewCategoryLabel('')
      setCategorySuccess(`Added "${label}".`)
      showToast('Category added.', 'success')
    } catch (error) {
      const message = getErrorMessage(error, 'Unable to add the category.')
      setCategoryError(message)
      showToast(message, 'error')
    } finally {
      setCategorySaving(false)
    }
  }

  const deleteCategory = async (id: string, label: string) => {
    if (!window.confirm(`Delete category "${label}"? Existing suggestions keep their category.`)) return

    setCategoryError('')
    setCategorySuccess('')
    setCategorySaving(true)
    try {
      const { error } = await supabase.from('categories').delete().eq('id', id)
      if (error) throw error

      await refreshCategories()
      if (editingCategory?.id === id) {
        setEditingCategory(null)
        setCategoryEditLabel('')
      }
      setCategorySuccess(`Deleted "${label}".`)
      showToast('Category deleted.', 'success')
    } catch (error) {
      const message = getErrorMessage(error, 'Unable to delete the category.')
      setCategoryError(message)
      showToast(message, 'error')
    } finally {
      setCategorySaving(false)
    }
  }

  const startEditCategory = (category: CategoryOption) => {
    setCategoryError('')
    setCategorySuccess('')
    setEditingCategory(category)
    setCategoryEditLabel(category.label)
  }

  const saveCategoryChanges = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editingCategory) return

    const label = categoryEditLabel.trim()
    setCategoryError('')
    setCategorySuccess('')

    if (label.length < 2) {
      setCategoryError('Enter a category name with at least 2 characters.')
      return
    }
    if (
      categoryOptions.some(
        (category) =>
          category.id !== editingCategory.id &&
          category.label.toLowerCase() === label.toLowerCase()
      )
    ) {
      setCategoryError('That category already exists.')
      return
    }

    setCategorySaving(true)
    try {
      const { error } = await supabase
        .from('categories')
        .update({ label })
        .eq('id', editingCategory.id)
      if (error) throw error

      await refreshCategories()
      setCategorySuccess(`Updated "${label}".`)
      showToast('Category updated.', 'success')
      setEditingCategory(null)
      setCategoryEditLabel('')
    } catch (error) {
      const message = getErrorMessage(error, 'Unable to update the category.')
      setCategoryError(message)
      showToast(message, 'error')
    } finally {
      setCategorySaving(false)
    }
  }

  const fetchSuggestions = async (overrides?: Partial<typeof filters>): Promise<Suggestion[]> => {
    const activeFilters = { ...filters, ...overrides }
    setLoading(true)
    try {
      let query = supabase
        .from('management_suggestions')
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
      if (activeFilters.assignedTo === 'unassigned') {
        filteredData = filteredData.filter(s => !s.assigned_to)
      } else if (activeFilters.assignedTo) {
        filteredData = filteredData.filter(s => s.assigned_to === activeFilters.assignedTo)
      }

      const next = filteredData as Suggestion[]
      setSuggestions(next)
      if (!selectedSuggestion && next.length > 0) {
        setSelectedSuggestion(next[0])
      }
      return next
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to load suggestions.'), 'error')
      return []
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
      assignedTo: '',
      ...next
    }
    setFilters(updated)
    fetchSuggestions(updated)
  }

  const activeStat = {
    total: !filters.status && !filters.priority && !filters.search && !filters.category && !filters.assignedTo,
    pending: filters.status === 'pending' && !filters.priority,
    progress: filters.status === 'active' && !filters.priority,
    priority: filters.priority === 'true' && !filters.status
  }

  const statCardClass = (variant: string, selected: boolean) =>
    `ql-kpi ql-kpi--${variant} group relative flex min-w-0 items-center text-left ${selected ? 'is-active' : ''} ${FOCUS_RING}`

  const fetchStats = async () => {
    try {
      const { data: all } = await supabase.from('management_suggestions').select('status, priority')
      if (all) {
        setStats({
          total: all.length,
          pending: all.filter(s => s.status === 'submitted' || s.status === 'under_review').length,
          accepted: all.filter(s => s.status === 'accepted' || s.status === 'in_progress').length,
          priority: all.filter(s => s.priority).length
        })
      }
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to load dashboard statistics.'), 'error')
    }
  }

  const refreshSelectedSuggestion = async (suggestionId: string) => {
    const { data, error } = await supabase
      .from('management_suggestions')
      .select('*')
      .eq('id', suggestionId)
      .maybeSingle()

    if (!error && data) setSelectedSuggestion(data as Suggestion)
  }

  const updateSuggestion = async (
    suggestionId: string,
    updates: Partial<Suggestion>,
    successMessage?: string
  ) => {
    setUpdating(true)
    try {
      const hasPriority = Object.prototype.hasOwnProperty.call(updates, 'priority')
      const hasAssignment = Object.prototype.hasOwnProperty.call(updates, 'assigned_to')
      const { error } = await supabase.rpc('management_update_suggestion', {
        p_suggestion_id: suggestionId,
        p_priority: hasPriority ? updates.priority ?? null : null,
        p_assigned_to: hasAssignment ? updates.assigned_to ?? null : null,
        p_clear_assignment: hasAssignment && !updates.assigned_to
      })

      if (error) throw error

      if (selectedSuggestion?.id === suggestionId) {
        await refreshSelectedSuggestion(suggestionId)
      }

      if (successMessage) showToast(successMessage, 'success')
      fetchSuggestions()
      fetchStats()
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to update the suggestion.'), 'error')
    } finally {
      setUpdating(false)
    }
  }

  const assignSuggestion = async (assignedTo: string | null) => {
    if (!selectedSuggestion || !canChangeAssignee) return
    const message = assignedTo
      ? `Assigned to ${getAssigneeName(assignedTo)}.`
      : 'Assignment removed.'
    await updateSuggestion(selectedSuggestion.id, {
      assigned_to: assignedTo
    }, message)
  }

  const fetchResponses = async (suggestionId: string) => {
    setResponsesLoading(true)
    try {
      const { data, error } = await supabase
        .from('responses')
        .select('id, suggestion_id, admin_id, author_role, response_text, decision, needs_staff_reply, requires_reason, created_at')
        .eq('suggestion_id', suggestionId)
        .order('created_at', { ascending: true })

      if (error) throw error
      setResponses((data || []) as Response[])
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to load the conversation.'), 'error')
      setResponses([])
    } finally {
      setResponsesLoading(false)
    }
  }

  const submitResponse = async (statusOverride?: SuggestionStatus | '') => {
    const status = statusOverride === undefined ? pendingStatus : statusOverride
    const text = responseText.trim()
    if (!selectedSuggestion || (!text && !status)) return

    if (selectedSuggestion.closed_at) {
      showToast('This conversation is closed.', 'error')
      return
    }

    const isDecision = status === 'accepted' || status === 'rejected'
    if (isDecision && !text) {
      showToast('Add an explanation before accepting or rejecting.', 'error')
      return
    }

    const targetStatus: SuggestionStatus = status || selectedSuggestion.status

    setUpdating(true)
    try {
      if (!text) {
        const { error } = await supabase.rpc('management_set_status', {
          p_suggestion_id: selectedSuggestion.id,
          p_status: targetStatus
        })
        if (error) throw error
      } else {
        const { error } = await supabase.rpc('management_respond', {
          p_suggestion_id: selectedSuggestion.id,
          p_response_text: text,
          p_status: targetStatus,
          p_needs_clarification: false,
          p_resolution_summary: isDecision ? text : null
        })
        if (error) throw error
      }

      await refreshSelectedSuggestion(selectedSuggestion.id)
      setResponseText('')
      setPendingStatus('')
      await fetchResponses(selectedSuggestion.id)
      fetchSuggestions()
      fetchStats()
      showToast(
        isDecision
          ? 'Decision sent.'
          : text && status
            ? 'Reply sent and status updated.'
            : text
              ? 'Reply sent.'
              : 'Status updated.',
        'success'
      )
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to send response.'), 'error')
    } finally {
      setUpdating(false)
    }
  }

  useEffect(() => {
    if (!user || authError) return
    let active = true

    const refreshWorkspace = () => {
      if (!active) return
      void fetchSuggestions()
      void fetchStats()
      if (selectedSuggestion?.id) {
        void fetchResponses(selectedSuggestion.id)
        void refreshSelectedSuggestion(selectedSuggestion.id)
      }
    }

    const loadManagementNotifications = async () => {
      const { data, error: notificationError } = await supabase
        .from('notifications')
        .select('id, message, reference_number')
        .eq('recipient_role', 'management')
        .eq('read', false)
        .order('created_at', { ascending: true })
        .limit(10)

      if (!active || notificationError || !data?.length) return
      data.forEach((notification) => {
        if (seenManagementNotificationsRef.current.has(notification.id)) return
        seenManagementNotificationsRef.current.add(notification.id)
        showToast(
          notification.message,
          'info',
          `/admin/dashboard?ref=${encodeURIComponent(notification.reference_number)}`
        )
      })
      await supabase.rpc('mark_management_notifications_read')
    }

    const channel = supabase
      .channel('management-workspace-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'responses' },
        refreshWorkspace
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'suggestions' },
        refreshWorkspace
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'recipient_role=eq.management' },
        (payload) => {
          const notification = payload.new as {
            id?: string
            message?: string
            reference_number?: string
          }
          if (notification.id) seenManagementNotificationsRef.current.add(notification.id)
          if (notification.message) {
            showToast(
              notification.message,
              'info',
              notification.reference_number
                ? `/admin/dashboard?ref=${encodeURIComponent(notification.reference_number)}`
                : undefined
            )
          }
        }
      )
      .subscribe()

    void loadManagementNotifications()
    const interval = window.setInterval(() => {
      refreshWorkspace()
      void loadManagementNotifications()
    }, 12000)
    return () => {
      active = false
      window.clearInterval(interval)
      void supabase.removeChannel(channel)
    }
  }, [user, authError, selectedSuggestion?.id, filters, showToast])

  const exportToCSV = () => {
    const headers = ['Reference', 'Title', 'Category', 'Status', 'Assigned To', 'Priority', 'Anonymous', 'Created']
    const rows = suggestions.map(s => [
      s.reference_number,
      s.title,
        categoryLabels[s.category] || 'Other',
      STATUS_LABELS[s.status],
      getAssigneeName(s.assigned_to),
      s.priority ? 'Yes' : 'No',
      s.anonymous ? 'Yes' : 'No',
      formatDate(s.created_at)
    ])

    const csvContent = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `suggestions-${nowIso().split('T')[0]}.csv`
    a.click()
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    navigate('/admin/login')
  }

  const getStatusIcon = (status: SuggestionStatus) => {
    switch (status) {
      case 'submitted': return <Clock className="h-4 w-4" aria-hidden="true" />
      case 'under_review': return <AlertCircle className="h-4 w-4" aria-hidden="true" />
      case 'accepted':
      case 'in_progress': return <CheckCircle className="h-4 w-4" aria-hidden="true" />
      case 'rejected': return <XCircle className="h-4 w-4" aria-hidden="true" />
      default: return <Clock className="h-4 w-4" aria-hidden="true" />
    }
  }

  const openSuggestion = (suggestion: Suggestion) => {
    setSelectedSuggestion(suggestion)
    setActiveTab('details')
  }

  const closeSuggestion = () => {
    setSelectedSuggestion(null)
    setResponseText('')
    setPendingStatus('')
  }

  const requestedReference = (searchParams.get('ref') || '').trim()

  useEffect(() => {
    if (!requestedReference || !user) return

    let active = true
    const openFromLink = async () => {
      const { data, error } = await supabase
        .from('management_suggestions')
        .select('*')
        .ilike('reference_number', requestedReference)
        .maybeSingle()

      if (!active) return
      setSearchParams({}, { replace: true })
      if (error || !data) {
        showToast('Could not find the suggested conversation.', 'error')
        return
      }

      setSelectedSuggestion(data as Suggestion)
      setActiveTab('respond')
    }

    void openFromLink()
    return () => {
      active = false
    }
  }, [requestedReference, user, setSearchParams, showToast])

  const applyWorkspaceFilters = async () => {
    const data = await fetchSuggestions()
    const current = selectedSuggestion && data.find(item => item.id === selectedSuggestion.id)
    if (current) {
      setSelectedSuggestion(current)
      return
    }
    if (data.length > 0) {
      openSuggestion(data[0])
    } else {
      setSelectedSuggestion(null)
    }
  }

  const closeAdmins = useCallback(() => {
    setShowAdmins(false)
    setAdminError('')
    setAdminSuccess('')
  }, [])

  useEffect(() => {
    if (!showAdmins) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const bodyOverflow = document.body.style.overflow
    const htmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    const getFocusable = () =>
      Array.from(
        adminsDialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        ) || []
      )

    requestAnimationFrame(() => getFocusable()[0]?.focus())

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeAdmins()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = getFocusable()
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = bodyOverflow
      document.documentElement.style.overflow = htmlOverflow
      previouslyFocused?.focus()
    }
  }, [showAdmins, closeAdmins])

  const reopenSuggestion = async () => {
    if (!selectedSuggestion) return

    setUpdating(true)
    try {
      const { error } = await supabase.rpc('management_reopen_suggestion', {
        p_suggestion_id: selectedSuggestion.id
      })
      if (error) throw error

      await refreshSelectedSuggestion(selectedSuggestion.id)
      fetchSuggestions()
      fetchStats()
      showToast('Suggestion reopened.', 'success')
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to reopen the suggestion.'), 'error')
    } finally {
      setUpdating(false)
    }
  }

  const renderStatusControls = () => {
    if (selectedSuggestion?.closed_at) {
      return (
        <div className="space-y-2">
          <p className="rounded-lg border border-[var(--border-light)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
            This suggestion is closed. Status and replies are read-only.
          </p>
          <button
            type="button"
            onClick={() => void reopenSuggestion()}
            disabled={updating}
            className={`btn btn-ghost w-full px-3 py-1.5 text-[11px] ${FOCUS_RING}`}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            {updating ? 'Reopening...' : 'Reopen Suggestion'}
          </button>
        </div>
      )
    }
    const selectedTone = pendingStatus
      ? STATUS_BUTTON_TONES[pendingStatus as (typeof RESPOND_STATUSES)[number]]
      : null
    const confirmLabel = pendingStatus
      ? CONFIRM_LABELS[pendingStatus as (typeof RESPOND_STATUSES)[number]]
      : 'Confirm Status'
    const isDecision = pendingStatus === 'accepted' || pendingStatus === 'rejected'
    return (
      <>
        <div className="flex flex-wrap justify-center gap-2">
          {RESPOND_STATUSES.map((key) => {
            const label = STATUS_LABELS[key]
            const tone = STATUS_BUTTON_TONES[key]
            return (
              <button
                key={key}
                type="button"
                onClick={() => setPendingStatus(pendingStatus === key ? '' : key)}
                disabled={updating}
                aria-pressed={pendingStatus === key}
                aria-label={`Set status to ${label}`}
                title={`Set status to ${label}`}
                className={`flex h-8 w-24 shrink-0 items-center justify-center whitespace-nowrap rounded-[6px] border px-1 text-[11px] font-medium transition-[background-color,border-color,color] duration-150 disabled:opacity-50 ${FOCUS_RING} ${
                  pendingStatus === key ? tone.solid : tone.soft
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => submitResponse()}
            disabled={updating || !pendingStatus || (isDecision && !responseText.trim())}
            className={`${ACTION_BUTTON_CLASS} border-transparent text-[var(--solid-ink)] ${
              selectedTone ? selectedTone.send : 'border-[var(--border-light)] bg-[var(--surface-muted)] text-[var(--text-secondary)]'
            }`}
          >
            <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
            {updating ? 'Saving...' : confirmLabel}
          </button>
        </div>
      </>
    )
  }

  const renderComposer = (idPrefix: string, includeStatus = true) => (
    <div className="mt-auto shrink-0 space-y-1">
      <div className="ql-inset flex items-end gap-1.5 p-1.5">
        <label htmlFor={`management-reply-${idPrefix}`} className="sr-only">Write a reply</label>
        <textarea
          id={`management-reply-${idPrefix}`}
          value={responseText}
          onChange={(e) => setResponseText(e.target.value)}
          rows={2}
          className="form-input h-12 min-h-[48px] flex-1 resize-none py-1.5 text-xs leading-snug"
          placeholder="Write a reply..."
          aria-label="Write a reply"
        />
        <button
          type="button"
          onClick={() => submitResponse('')}
          disabled={updating || !responseText.trim()}
          aria-busy={updating}
          className={`btn btn-primary h-8 shrink-0 px-2 text-xs ${FOCUS_RING}`}
        >
          {updating ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Send
        </button>
      </div>
      {includeStatus && (
        <div className="ql-inset p-2">
          {renderStatusControls()}
        </div>
      )}
    </div>
  )

  const renderConversation = (suggestion: Suggestion, idPrefix: string, includeStatus = true) => (
    <div className="ql-card ql-card--base flex min-h-0 min-w-0 flex-col gap-1 sm:gap-1.5">
      <div className="ql-thread__header px-3 py-2.5">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Active request</p>
            <h2 className="mt-1 break-words text-sm font-semibold leading-snug text-[var(--text-primary)] [overflow-wrap:anywhere]">
              {suggestion.title}
            </h2>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--text-secondary)]">
              Ref: {suggestion.reference_number}
            </p>
          </div>
          <span className={`inline-flex shrink-0 items-center ${STATUS_COLORS[suggestion.status]}`}>
            {getStatusIcon(suggestion.status)}
            <span className="ml-1">{STATUS_LABELS[suggestion.status]}</span>
          </span>
        </div>
      </div>
      <div className="chat-scroll neu-inset min-h-0 flex-1 space-y-2 overflow-y-auto p-2 sm:p-2.5">
        <div className={`relative pl-9 ${responses.length > 0 ? 'pb-2' : ''}`}>
          <span className="absolute left-0 top-0.5 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--info-soft)] text-[var(--info-ink)]">
            <UserRound className="h-4 w-4" aria-hidden="true" />
          </span>
          {responses.length > 0 && (
            <span className="absolute bottom-0 left-[13px] top-8 w-px bg-[var(--border-strong)]" aria-hidden="true" />
          )}
          <div className="rounded-[6px] border border-l-4 border-l-[var(--border-strong)] border-[var(--border-light)] bg-[var(--surface)] p-2.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Submitted by staff</p>
              <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(suggestion.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap break-words text-[12px] leading-snug text-[var(--text-primary)]">
              {suggestion.description}
            </p>
          </div>
        </div>

        {responsesLoading ? (
          <p className="flex items-center justify-center gap-2 py-2 text-xs text-[var(--text-secondary)]">
            <span className="spinner" aria-hidden="true" />
            Loading conversation...
          </p>
        ) : responses.length === 0 ? (
          <p className="mx-auto w-fit rounded-full border border-[var(--border-light)] bg-[var(--surface)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
            No replies yet. Management will review this soon.
          </p>
        ) : (
          responses.map((response, index) => {
            const isStaff = response.author_role === 'staff' || (!response.author_role && !response.admin_id)
            const isAccepted = response.decision === 'accepted'
            const isRejected = response.decision === 'rejected'
            const isStatusUpdate = response.response_text.startsWith('Status changed to ')
            const isClarification = response.needs_staff_reply
            const title = isClarification
              ? 'Clarification requested'
              : isStatusUpdate
                ? 'Status update'
                : isStaff
                  ? 'Staff follow-up'
                  : isAccepted || isRejected
                    ? 'Management decision'
                    : 'Management reply'
            const RoleIcon = isStaff ? UserRound : BriefcaseBusiness
            const StatusIcon = isClarification || isStatusUpdate ? AlertCircle : RoleIcon
            const tone = isAccepted
              ? 'border-[var(--status-accepted-border)] border-l-4 border-l-[var(--status-accepted-ink)] bg-[var(--status-accepted-bg)]'
              : isRejected
                ? 'border-[var(--status-rejected-border)] border-l-4 border-l-[var(--status-rejected-ink)] bg-[var(--status-rejected-bg)]'
                : isClarification
                  ? 'border-[var(--warning)] border-l-4 border-l-[var(--warning)] bg-[var(--warning-soft)]'
                  : isStatusUpdate
                    ? 'border-[var(--border-strong)] border-l-4 border-l-[var(--warning)] bg-[var(--surface-muted)]'
                    : isStaff
                      ? 'border-[var(--border-light)] border-l-4 border-l-[var(--border-strong)] bg-[var(--surface)]'
                      : 'border-[var(--violet)] border-l-4 border-l-[var(--violet)] bg-[var(--violet-soft)]'
            return (
              <div key={response.id} className={`relative pl-9 ${index < responses.length - 1 ? 'pb-2' : ''}`}>
                <span className={`absolute left-0 top-0.5 flex h-7 w-7 items-center justify-center rounded-full border bg-[var(--surface)] ${isStaff ? 'border-[var(--border-strong)] bg-[var(--info-soft)] text-[var(--info-ink)]' : 'border-[var(--violet)] bg-[var(--violet-soft)] text-[var(--violet-ink)]'}`}>
                  <RoleIcon className="h-4 w-4" aria-hidden="true" />
                </span>
                {index < responses.length - 1 && (
                  <span className="absolute bottom-0 left-[13px] top-8 w-px bg-[var(--border-strong)]" aria-hidden="true" />
                )}
                <div className={`rounded-[6px] border p-2.5 ${tone}`}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{title}</span>
                    </p>
                    <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{formatDate(response.created_at)}</span>
                  </div>
                  {(isAccepted || isRejected) && (
                    <span className={`neu-badge ${isAccepted ? 'neu-badge--success' : 'neu-badge--danger'}`}>
                      {isAccepted ? 'Accepted' : 'Rejected'}
                    </span>
                  )}
                  {isClarification && (
                    <span className="neu-badge neu-badge--warning">Action needed from staff</span>
                  )}
                  {(isAccepted || isRejected) && (
                    <p className="mt-1 text-[10px] font-semibold text-[var(--text-secondary)]">Reason</p>
                  )}
                  <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-snug text-[var(--text-primary)]">
                    {response.response_text}
                  </p>
                </div>
              </div>
            )
          })
        )}
      </div>
      {suggestion.closed_at ? (
        <p className="shrink-0 rounded-lg border border-[var(--border-light)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
          This conversation is closed and read-only.
        </p>
      ) : (
        renderComposer(idPrefix, includeStatus)
      )}
    </div>
  )

  const renderWorkspaceList = (className = '') => {
    const items = suggestions

    return (
      <div className={`ql-card ql-card--low neu-panel-sm workspace-side-panel flex min-h-0 min-w-0 flex-col overflow-hidden p-2.5 sm:p-3 ${className}`}>
        <div className="mb-2 flex items-center gap-2.5 px-0.5">
          <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--info-soft)] text-[var(--info-ink)]">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="section-title">Suggestions</p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{suggestions.length} in queue</p>
          </div>
          <span className="neu-badge neu-badge--accent shrink-0">{suggestions.length}</span>
        </div>
        <div className="chat-scroll -mx-1 min-h-0 flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto px-1">
          {authError ? (
            <p className="py-6 text-xs text-[var(--danger-ink)]" role="alert">{authError}</p>
          ) : loading ? (
            <p className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-secondary)]">
              <span className="spinner" aria-hidden="true" />
              Loading conversations...
            </p>
          ) : items.length === 0 ? (
            <p className="empty-state">No conversations found</p>
          ) : (
            items.map((suggestion) => {
              const active = selectedSuggestion?.id === suggestion.id
              const avatar = suggestion.anonymous
                ? '?'
                : (suggestion.submitter_name?.charAt(0)?.toUpperCase() || suggestion.title.charAt(0).toUpperCase())
              const pendingReplies = suggestion.pending_management_messages || (suggestion.needs_management_reply ? 1 : 0)
              return (
                <button
                  key={suggestion.id}
                  type="button"
                  onClick={() => openSuggestion(suggestion)}
                  aria-current={active ? 'true' : undefined}
                  className={`workspace-row group mx-auto flex w-full min-w-0 items-start gap-2.5 px-2.5 py-2.5 text-left workspace-row--${suggestion.status} ${active ? 'is-selected' : ''} ${FOCUS_RING}`}
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${active ? 'bg-[var(--primary)] text-[var(--solid-ink)]' : 'bg-[var(--info-soft)] text-[var(--info-ink)]'}`}>
                    {avatar}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {suggestion.title}
                      </span>
                      <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                        {formatWorkspaceTime(suggestion.updated_at || suggestion.created_at)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--text-secondary)]">
                        {suggestion.description}
                      </span>
                      {suggestion.priority && (
                        <Star className="h-3 w-3 shrink-0 fill-current text-[var(--warning)]" aria-hidden="true" />
                      )}
                    </span>
                    <span className="mt-1 flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center ${STATUS_COLORS[suggestion.status]}`}>
                        {getStatusIcon(suggestion.status)}
                        <span className="ml-1">{STATUS_LABELS[suggestion.status]}</span>
                      </span>
                      <span className="max-w-full truncate font-mono text-[10px] text-[var(--text-muted)] [overflow-wrap:anywhere]">
                        {suggestion.reference_number}
                      </span>
                      {pendingReplies > 0 && (
                        <span className="neu-badge neu-badge--warning shrink-0">
                          {pendingReplies} new {pendingReplies === 1 ? 'reply' : 'replies'}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>
    )
  }

  const renderWorkspacePlaceholder = (title: string, description: string, icon: React.ReactNode, tinted = false) => (
    <div className={`ql-card ql-card--base neu-panel-sm flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 p-4 text-center ${tinted ? 'workspace-side-panel' : ''}`}>
      <span className="neu-icon flex h-10 w-10 items-center justify-center rounded-xl text-[var(--accent-ink)]">{icon}</span>
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      <p className="page-subtitle">{description}</p>
    </div>
  )

  const renderWorkspaceFilters = () => (
    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-strong)] pt-3 sm:grid-cols-3 xl:grid-cols-7">
      <div className="relative col-span-2 sm:col-span-3 xl:col-span-2">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          id="workspace-filter-search"
          type="text"
          value={filters.search}
          onChange={(event) => setFilters({ ...filters, search: event.target.value })}
          onKeyDown={(event) => event.key === 'Enter' && applyWorkspaceFilters()}
          placeholder="Search title, description or ref..."
          aria-label="Search suggestions"
          className="form-input py-1.5 pl-8 text-xs"
        />
      </div>
      <select
        id="workspace-filter-category"
        value={filters.category}
        onChange={(event) => setFilters({ ...filters, category: event.target.value })}
        aria-label="Filter by category"
        className="form-input py-1.5 text-xs"
      >
        <option value="">All Categories</option>
        {categoryOptions.map((category) => (
          <option key={category.key} value={category.key}>{category.label}</option>
        ))}
      </select>
      <select
        id="workspace-filter-status"
        value={filters.status}
        onChange={(event) => setFilters({ ...filters, status: event.target.value })}
        aria-label="Filter by status"
        className="form-input py-1.5 text-xs"
      >
        <option value="">All Status</option>
        <option value="pending">Pending</option>
        <option value="active">Accepted / In Progress</option>
        {Object.entries(STATUS_LABELS).map(([key, label]) => (
          <option key={key} value={key}>{label}</option>
        ))}
      </select>
      <select
        id="workspace-filter-priority"
        value={filters.priority}
        onChange={(event) => setFilters({ ...filters, priority: event.target.value })}
        aria-label="Filter by priority"
        className="form-input py-1.5 text-xs"
      >
        <option value="">All Priorities</option>
        <option value="true">High Priority</option>
        <option value="false">Normal</option>
      </select>
      <select
        id="workspace-filter-assignee"
        value={filters.assignedTo}
        onChange={(event) => setFilters({ ...filters, assignedTo: event.target.value })}
        aria-label="Filter by assignee"
        className="form-input py-1.5 text-xs"
      >
        <option value="">All Assignees</option>
        <option value="unassigned">Unassigned</option>
        {admins.map(admin => (
          <option key={admin.user_id} value={admin.user_id}>
            {admin.display_name || 'Unnamed admin'}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={applyWorkspaceFilters}
        className="btn btn-primary px-2 py-1.5 text-xs"
      >
        <Filter className="h-3.5 w-3.5" aria-hidden="true" />
        Apply
      </button>
    </div>
  )

  const renderManagement = (suggestion: Suggestion, idPrefix: string, className = '') => (
    <div className={`ql-card ql-card--high neu-panel-sm workspace-side-panel min-h-0 min-w-0 space-y-3 p-2.5 sm:p-3 ${className}`}>
      <div className="border-b border-[var(--border-light)] pb-3">
        <label htmlFor={`assignee-${idPrefix}`} className="form-label">Assigned manager</label>
        <select
          id={`assignee-${idPrefix}`}
          value={suggestion.assigned_to || ''}
          onChange={(e) => assignSuggestion(e.target.value || null)}
          disabled={updating || !canChangeAssignee}
          className="form-input disabled:bg-[var(--surface-muted)]"
        >
          <option value="">Unassigned</option>
          {admins.map(admin => (
            <option key={admin.user_id} value={admin.user_id}>
              {admin.display_name || 'Unnamed admin'}{admin.role === 'superadmin' ? ' (Superadmin)' : ''}
            </option>
          ))}
        </select>
        {!canChangeAssignee && (
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Only a superadmin can assign tasks.</p>
        )}
      </div>
      <div className="border-b border-[var(--border-light)] pb-3">
        <p className="form-label">Priority</p>
        <button
          type="button"
          onClick={() => {
            const nextPriority = !suggestion.priority
            updateSuggestion(
              suggestion.id,
              { priority: nextPriority },
              nextPriority ? 'Marked as high priority.' : 'Priority flag removed.'
            )
          }}
          disabled={updating}
          aria-pressed={suggestion.priority}
          aria-label={suggestion.priority ? 'Remove high priority flag' : 'Mark as high priority'}
          title={suggestion.priority ? 'Remove high priority flag' : 'Mark as high priority'}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs transition-[background-color,border-color,color] duration-150 disabled:opacity-50 ${FOCUS_RING} ${
            suggestion.priority
              ? 'border-[var(--status-review-border)] bg-[var(--warning-soft)] text-[var(--warning-ink)]'
              : 'border-[var(--border-light)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--surface-muted)]'
          }`}
        >
          <Star className={`h-4 w-4 ${suggestion.priority ? 'fill-current text-[var(--warning)]' : ''}`} aria-hidden="true" />
          {suggestion.priority ? 'High Priority' : 'Mark as High Priority'}
        </button>
      </div>
      <div>
        <p className="form-label mb-1.5">Decision</p>
        {renderStatusControls()}
      </div>
    </div>
  )

  return (
    <div className="app-shell min-h-screen">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className={`fixed inset-0 z-30 bg-[rgba(20,28,26,0.45)] lg:hidden ${FOCUS_RING}`}
        />
      )}

      <aside className={`neu-nav fixed inset-y-0 left-0 z-40 flex w-[248px] flex-col border-r border-[var(--border-light)] transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-[var(--border-strong)] px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--solid-ink)]">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
              Smart Suggestion Box
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Management
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false)
              setSidebarCollapsed(true)
            }}
            aria-label="Hide navigation"
            className={`btn btn-ghost ml-auto p-2 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Workspace
          </p>
          <div className="relative flex items-center gap-2.5 rounded-xl bg-[var(--primary-soft)] px-3 py-2.5 text-[13px] font-semibold text-[var(--primary)]">
            <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[var(--primary)]" aria-hidden="true" />
            <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
            Request Workspace
          </div>
          <div className="mt-1 space-y-1">
            {role === 'superadmin' && (
              <button
                type="button"
                onClick={() => {
                  setShowAdmins(true)
                  setSidebarOpen(false)
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                Manage Admins
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCategoryError('')
                setCategorySuccess('')
                setEditingCategory(null)
                setCategoryEditLabel('')
                setShowCategories(true)
                setSidebarOpen(false)
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
              Manage Categories
            </button>
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              Back to Site
            </Link>
          </div>

          <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Actions
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setShowFilters(!showFilters)
                setSidebarOpen(false)
              }}
              aria-pressed={showFilters}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${FOCUS_RING} ${
                showFilters
                  ? 'bg-[var(--primary)] text-[var(--solid-ink)]'
                  : 'text-[var(--text-primary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Filter className="h-4 w-4 shrink-0" aria-hidden="true" />
              Filters
              {showFilters && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--solid-ink)]" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setDarkMode(!darkMode)
                setSidebarOpen(false)
              }}
              aria-pressed={darkMode}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              {darkMode ? (
                <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {darkMode ? 'Light Mode' : 'Dark Mode'}
            </button>
            <button
              type="button"
              onClick={() => {
                exportToCSV()
                setSidebarOpen(false)
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              Export CSV
            </button>
            {selectedSuggestion && (
              <button
                type="button"
                onClick={() => {
                  closeSuggestion()
                  setSidebarOpen(false)
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
              >
                <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                Clear Selection
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--border-strong)] p-3">
          {user?.email && (
            <div className="mb-2 flex items-center gap-2.5 neu-inset-sm px-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-bold text-[var(--accent-ink)]">
                {(user.email as string).charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-[var(--text-primary)]">{user.email}</span>
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-ink)]">{role || 'admin'}</span>
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className={`btn btn-ghost w-full justify-start text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] ${FOCUS_RING}`}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </aside>

      <div className={`min-w-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden ${sidebarCollapsed ? 'lg:pl-0' : 'lg:pl-[248px]'}`}>
        {sidebarCollapsed && (
          <div className="fixed left-3 top-3 z-30 hidden items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Show navigation"
              aria-expanded={false}
              className={`flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-light)] bg-[var(--surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="fixed right-3 top-3 z-30 hidden lg:block">
          <NotificationBell />
        </div>
        <div className="neu-nav flex h-16 items-center gap-3 px-3 sm:px-5 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            className={`btn btn-ghost p-2 ${FOCUS_RING}`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Request Workspace
          </span>
          <div className="ml-auto">
            <NotificationBell />
          </div>
        </div>

        <main id="main-content" className={`page page--dashboard mx-auto flex w-full min-w-0 flex-col px-3 py-4 sm:px-4 sm:py-5 lg:min-h-0 lg:flex-1 ${sidebarCollapsed ? 'lg:pl-14' : ''}`}>
          <div className="ql-workspace lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
            <header className="ql-header shrink-0">
              <p className="ql-kicker">Management workspace</p>
              <h1 className="ql-title">Request Workspace</h1>
              <p className="ql-support">Review and respond to suggestions with the full context in one place.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="ql-chip">{suggestions.length} in queue</span>
                <span className="ql-chip">{stats.pending} pending review</span>
              </div>
            </header>

            <div className="ql-kpis mb-3 grid shrink-0 grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => applyQuickFilter({})}
                aria-pressed={activeStat.total}
                className={statCardClass('total', activeStat.total)}
              >
                <span className="ql-icon">
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="ql-kpi__label">Total</span>
                  <span className="ql-kpi__value">{stats.total}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => applyQuickFilter({ status: 'pending' })}
                aria-pressed={activeStat.pending}
                className={statCardClass('pending', activeStat.pending)}
              >
                <span className="ql-icon">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="ql-kpi__label">Pending Review</span>
                  <span className="ql-kpi__value">{stats.pending}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => applyQuickFilter({ status: 'active' })}
                aria-pressed={activeStat.progress}
                className={statCardClass('progress', activeStat.progress)}
              >
                <span className="ql-icon">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="ql-kpi__label">Accepted / In Progress</span>
                  <span className="ql-kpi__value">{stats.accepted}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => applyQuickFilter({ priority: 'true' })}
                aria-pressed={activeStat.priority}
                className={statCardClass('priority', activeStat.priority)}
              >
                <span className="ql-icon">
                  <Star className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="ql-kpi__label">High Priority</span>
                  <span className="ql-kpi__value">{stats.priority}</span>
                </span>
              </button>
            </div>

          {showFilters && (
            <div className="ql-panel mb-3 min-w-0 shrink-0 overflow-hidden">
              <div className="p-3 sm:p-4">
                <div className="flex items-center gap-2.5">
                  <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--accent-ink)]">
                    <Filter className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">Filters</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Refine the workspace queue</p>
                  </div>
                </div>
                {renderWorkspaceFilters()}
              </div>
            </div>
          )}

          <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">
            <div className="workspace-header flex shrink-0 items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
              <div className="min-w-0">
                <p className="section-title">Request Workspace</p>
                <p className="truncate text-[11px] text-[var(--text-secondary)]">
                  {selectedSuggestion ? 'Review the selected request and respond in the thread.' : 'Select a suggestion from the queue to open its thread.'}
                </p>
              </div>
            </div>

            <div className="ql-segments flex lg:hidden">
              {([
                { key: 'details', label: 'Details' },
                { key: 'respond', label: 'Respond' }
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  aria-pressed={activeTab === tab.key}
                  className={`min-w-fit whitespace-nowrap border-b-2 px-1 py-2.5 text-xs font-medium transition-colors duration-150 sm:text-sm ${FOCUS_RING} ${
                    activeTab === tab.key
                      ? 'border-[var(--primary)] text-[var(--primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="workspace-panels-area mt-3 hidden min-w-0 lg:grid lg:min-h-0 lg:flex-1 lg:overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,0.78fr)]">
              {renderWorkspaceList('min-h-0')}
              {selectedSuggestion
                ? renderConversation(selectedSuggestion, 'wide', false)
                : renderWorkspacePlaceholder('No conversation selected', 'Choose a suggestion from the list to view the chat.', <MessageSquare className="h-5 w-5" aria-hidden="true" />)}
              {selectedSuggestion
                ? renderManagement(selectedSuggestion, 'wide', 'chat-scroll min-h-0 overflow-y-auto')
                : renderWorkspacePlaceholder('Filters are ready', 'Refine the queue from the header above.', <Filter className="h-5 w-5" aria-hidden="true" />, true)}
            </div>

            <div className="workspace-panels-area mt-3 flex min-w-0 flex-col lg:hidden">
              {activeTab === 'details' ? (
                <div className="space-y-1 sm:space-y-1.5">
                  {renderWorkspaceList()}
                  {selectedSuggestion
                    ? renderManagement(selectedSuggestion, 'details')
                    : renderWorkspacePlaceholder('Filters are ready', 'Refine the queue from the header above.', <Filter className="h-5 w-5" aria-hidden="true" />, true)}
                </div>
              ) : selectedSuggestion ? (
                renderConversation(selectedSuggestion, 'respond')
              ) : (
                renderWorkspacePlaceholder('No conversation selected', 'Choose a suggestion from the list to view the chat.', <MessageSquare className="h-5 w-5" aria-hidden="true" />)
              )}
            </div>
          </div>
          </div>

          {showCategories && (
            <div
              className="modal-backdrop"
              onClick={(event) => {
                if (event.target === event.currentTarget) closeCategories()
              }}
            >
              <div
                className="modal-panel w-full max-w-lg"
                role="dialog"
                aria-modal="true"
                aria-labelledby="categories-dialog-title"
              >
                <div className="neu-nav flex shrink-0 items-center justify-between gap-2 p-4 sm:p-5">
                  <div className="min-w-0">
                    <span className="portal-pill">Suggestion setup</span>
                    <h2 id="categories-dialog-title" className="mt-2 text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
                      Manage Categories
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)]">Add or remove categories available on the submit form.</p>
                  </div>
                  <button
                    type="button"
                    onClick={closeCategories}
                    aria-label="Close manage categories"
                    title="Close manage categories"
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="chat-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
                  {categoryError && (
                    <div className="alert alert--error" role="alert" aria-live="assertive">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{categoryError}</span>
                    </div>
                  )}
                  {categorySuccess && (
                    <div className="alert alert--success" role="status" aria-live="polite">
                      <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{categorySuccess}</span>
                    </div>
                  )}

                  <form onSubmit={createCategory} className="space-y-3 border-b border-[var(--border-light)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--accent-ink)]">
                        <Tag className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="section-title">Add category</h3>
                        <p className="page-subtitle">The new category appears immediately on the submit form.</p>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="category-label" className="form-label">Category name</label>
                      <input
                        id="category-label"
                        type="text"
                        placeholder="e.g. Work environment"
                        value={newCategoryLabel}
                        onChange={(event) => setNewCategoryLabel(event.target.value)}
                        className="form-input"
                      />
                    </div>
                    <button type="submit" disabled={categorySaving} className="btn btn-primary">
                      <Tag className="h-4 w-4" aria-hidden="true" />
                      {categorySaving ? 'Saving...' : 'Add Category'}
                    </button>
                  </form>

                  <div className="border-t border-[var(--border-light)] pt-4">
                    <h3 className="section-title">Available categories</h3>
                      <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
                        {categoryOptions.map((category) => (
                          <li key={category.id} className="py-2">
                            {editingCategory?.id === category.id ? (
                              <form onSubmit={saveCategoryChanges} className="flex items-center gap-2">
                                <label htmlFor={`edit-category-${category.id}`} className="sr-only">Category name</label>
                                <input
                                  id={`edit-category-${category.id}`}
                                  type="text"
                                  value={categoryEditLabel}
                                  onChange={(event) => setCategoryEditLabel(event.target.value)}
                                  className="form-input min-w-0 flex-1 py-1.5 text-sm"
                                  autoFocus
                                />
                                <button
                                  type="submit"
                                  disabled={categorySaving}
                                  className={`btn btn-primary shrink-0 px-2 py-1 text-xs ${FOCUS_RING}`}
                                >
                                  <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCategory(null)
                                    setCategoryEditLabel('')
                                  }}
                                  className={`btn btn-ghost shrink-0 px-2 py-1 text-xs ${FOCUS_RING}`}
                                >
                                  Cancel
                                </button>
                              </form>
                            ) : (
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="truncate text-sm text-[var(--text-primary)]">{category.label}</p>
                                  <p className="truncate text-[10px] text-[var(--text-muted)]">{category.key}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditCategory(category)}
                                    disabled={categorySaving}
                                    className={`btn btn-ghost px-2 py-1 text-xs ${FOCUS_RING}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void deleteCategory(category.id, category.label)}
                                    disabled={categorySaving}
                                    className={`btn btn-ghost px-2 py-1 text-xs text-[var(--danger)] ${FOCUS_RING}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Delete
                                  </button>
                                </div>
                              </div>
                            )}
                          </li>
                        ))}
                        {categoryOptions.length === 0 && (
                          <li className="py-3 text-center text-xs text-[var(--text-secondary)]">
                            No categories yet. Add one above.
                          </li>
                        )}
                      </ul>
                  </div>
                </div>
              </div>
            </div>
          )}

          {showAdmins && (
            <div
              className="modal-backdrop"
              onClick={(event) => {
                if (event.target === event.currentTarget) closeAdmins()
              }}
            >
              <div
                ref={adminsDialogRef}
                className="modal-panel w-full max-w-2xl"
                role="dialog"
                aria-modal="true"
                aria-labelledby="admins-dialog-title"
              >
                <div className="neu-nav flex shrink-0 items-center justify-between gap-2 p-4 sm:p-5">
                  <div className="min-w-0">
                    <span className="portal-pill">Access control</span>
                    <h2 id="admins-dialog-title" className="mt-2 text-lg font-semibold tracking-tight text-[var(--text-primary)] sm:text-xl">
                      Manage Admins
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)]">Create an account and grant it admin access.</p>
                  </div>
                  <button
                    type="button"
                    onClick={closeAdmins}
                    aria-label="Close manage admins"
                    title="Close manage admins"
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="chat-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
                  {adminError && (
                    <div className="alert alert--error" role="alert" aria-live="assertive">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{adminError}</span>
                    </div>
                  )}
                  {adminSuccess && (
                    <div className="alert alert--success" role="status" aria-live="polite">
                      <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{adminSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={createAdmin} className="space-y-3 border-b border-[var(--border-light)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="neu-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--accent-ink)]">
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="section-title">Create admin</h3>
                        <p className="page-subtitle">Invite a new manager to the workspace.</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="admin-name" className="form-label">Full name</label>
                        <input
                          id="admin-name"
                          type="text"
                          placeholder="Full name"
                          value={adminForm.displayName}
                          onChange={(e) => setAdminForm({ ...adminForm, displayName: e.target.value })}
                          className="form-input"
                        />
                      </div>
                      <div>
                        <label htmlFor="admin-email" className="form-label">Email address</label>
                        <input
                          id="admin-email"
                          type="email"
                          placeholder="Email address"
                          value={adminForm.email}
                          onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })}
                          className="form-input"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="admin-password" className="form-label">Temporary password</label>
                      <input
                        id="admin-password"
                        type="password"
                        placeholder="Temporary password (min 6 characters)"
                        value={adminForm.password}
                        onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
                        className="form-input"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={adminSaving}
                      className="btn btn-primary"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      {adminSaving ? 'Creating...' : 'Create Admin'}
                    </button>
                  </form>

                  {editingAdmin && (
                    <form onSubmit={saveAdminChanges} className="neu-inset-sm p-3 sm:p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="section-title text-[var(--accent-ink)]">
                          Edit {editingAdmin.display_name || 'admin'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingAdmin(null)}
                          className={`btn btn-ghost text-xs ${FOCUS_RING}`}
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="edit-admin-name" className="form-label">Full name</label>
                          <input
                            id="edit-admin-name"
                            type="text"
                            placeholder="Full name"
                            value={adminEditForm.displayName}
                            onChange={(e) => setAdminEditForm({ ...adminEditForm, displayName: e.target.value })}
                            className="form-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="edit-admin-role" className="form-label">Role</label>
                          <select
                            id="edit-admin-role"
                            value={adminEditForm.role}
                            onChange={(e) => setAdminEditForm({ ...adminEditForm, role: e.target.value })}
                            disabled={editingAdmin.user_id === user?.id}
          className="form-input py-1.5 text-xs disabled:bg-[var(--surface-muted)]"

                          >
                            <option value="admin">Admin</option>
                            <option value="superadmin">Superadmin</option>
                          </select>
                          {editingAdmin.user_id === user?.id && (
                            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">You cannot change your own role.</p>
                          )}
                        </div>
                      </div>
                      <div>
                        <label htmlFor="edit-admin-password" className="form-label">New password</label>
                        <input
                          id="edit-admin-password"
                          type="password"
                          placeholder="New password (leave blank to keep current)"
                          value={adminEditForm.password}
                          onChange={(e) => setAdminEditForm({ ...adminEditForm, password: e.target.value })}
                          className="form-input"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={adminSaving}
                        className="btn btn-primary"
                      >
                        {adminSaving ? 'Saving...' : 'Save Changes'}
                      </button>
                    </form>
                  )}

                  <div className="min-w-0">
                    <div className="mb-2 flex items-center gap-2.5">
                      <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--accent-ink)]">
                        <Users className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="section-title">Existing Admins</h3>
                    </div>
                    <div className="neu-panel min-w-0 overflow-hidden rounded-lg divide-y divide-[var(--border-light)]">
                      {admins.length === 0 ? (
                        <p className="p-3 text-sm text-[var(--text-secondary)]">No admins found.</p>
                      ) : (
                        admins.map((admin) => (
                          <div key={admin.user_id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[var(--text-primary)]">{admin.display_name || 'Unnamed admin'}</p>
                              <p className="truncate font-mono text-xs text-[var(--text-muted)]">{admin.user_id}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className={`${admin.role === 'superadmin' ? 'neu-badge neu-badge--accent' : 'neu-badge'}`}>
                                {admin.role}
                              </span>
                              <button
                                type="button"
                                onClick={() => startEditAdmin(admin)}
                                aria-label={`Edit ${admin.display_name || 'admin'}`}
                                title={`Edit ${admin.display_name || 'admin'}`}
                                className={`rounded-lg p-2 text-[var(--accent-ink)] transition hover:bg-[var(--primary-soft)] ${FOCUS_RING}`}
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </button>
                              {admin.user_id !== user?.id && (
                                <button
                                  type="button"
                                  onClick={() => deleteAdmin(admin)}
                                  disabled={adminSaving}
                                  aria-label={`Delete ${admin.display_name || 'admin'}`}
                                  title={`Delete ${admin.display_name || 'admin'}`}
                                  className={`rounded-lg p-2 text-[var(--danger-ink)] transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] disabled:opacity-50 ${FOCUS_RING}`}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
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
