import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogOut, Filter, Search, Download, MessageSquare,
  Clock, CheckCircle, AlertCircle, XCircle, Star,
  UserPlus, Users, Pencil, Trash2, ShieldCheck, Eye, EyeOff,
  ArrowLeft, Menu, X, UserRound, Send,
  Activity, Moon, Sun, Tag, CalendarDays, FileText,
  ChevronDown, ChevronUp, LayoutGrid,
  Monitor, Building2, BarChart3,
  Lightbulb, ListFilter, Settings
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDate, isAdminRole, isManagementRole, isRecipientRole } from '../utils/helpers'
import {
  STATUS_LABELS,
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
  directed_to?: string[] | null
  directed_at?: string | null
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
  can_assign_assistant?: boolean | null
  recipient_id?: string | null
  created_at?: string
}

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

const STATUS_PILL_TONES: Record<string, string> = {
  submitted: 'bg-[var(--primary-soft)] text-[var(--accent-ink)]',
  under_review: 'bg-[var(--status-progress-bg)] text-[var(--status-progress-ink)]',
  in_progress: 'bg-[var(--status-review-bg)] text-[var(--status-review-ink)]',
  accepted: 'bg-[var(--status-accepted-bg)] text-[var(--status-accepted-ink)]',
  rejected: 'bg-[var(--status-rejected-bg)] text-[var(--status-rejected-ink)]'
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

export default function AdminDashboard() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const recipientPortal = location.pathname.startsWith('/recipient')
  const loginPath = recipientPortal ? '/recipient/login' : '/admin/login'
  const dashboardPath = recipientPortal ? '/recipient/dashboard' : '/admin/dashboard'
  const { showToast } = useToast()
  const { categories: categoryOptions, categoryLabels, refreshCategories } = useCategories()
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [user, setUser] = useState<any>(null)
  const [canAssignAssistants, setCanAssignAssistants] = useState(false)
  const [filters, setFilters] = useState({
    category: '',
    status: '',
    search: '',
    priority: '',
    assignedTo: ''
  })
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [responseText, setResponseText] = useState('')
  const [pendingStatus, setPendingStatus] = useState<SuggestionStatus | ''>('')
  const [hoveredStatus, setHoveredStatus] = useState<SuggestionStatus | ''>('')
  const [pendingAssignee, setPendingAssignee] = useState('')
  const [responses, setResponses] = useState<Response[]>([])
  const [responsesLoading, setResponsesLoading] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [descExpanded, setDescExpanded] = useState(false)
  const [conversationExpanded, setConversationExpanded] = useState(false)
  const descToggleRef = useRef<HTMLButtonElement>(null)
  const descCloseRef = useRef<HTMLButtonElement>(null)
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    review: 0,
    responded: 0
  })
  const [role, setRole] = useState('')
  const [showAdmins, setShowAdmins] = useState(false)
  const [expandedRecipientId, setExpandedRecipientId] = useState('')
  const [admins, setAdmins] = useState<AdminProfile[]>([])
  const [adminForm, setAdminForm] = useState({ displayName: '', email: '', password: '', role: 'assistant', canAssign: false, recipientId: '' })
  const [adminSaving, setAdminSaving] = useState(false)
  const [showAdminPassword, setShowAdminPassword] = useState(false)
  const [showAdminEditPassword, setShowAdminEditPassword] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [adminSuccess, setAdminSuccess] = useState('')
  const [editingAdmin, setEditingAdmin] = useState<AdminProfile | null>(null)
  const [adminEditForm, setAdminEditForm] = useState({ displayName: '', role: 'recipient', password: '', canAssign: false, recipientId: '' })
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
      if (event === 'SIGNED_OUT') navigate(loginPath)
    })
    return () => subscription.unsubscribe()
  }, [navigate, loginPath])

  useEffect(() => {
    if (user && !authError) {
      fetchAdmins()
      if (role === 'recipient') {
        fetchSuggestions()
        fetchStats()
      } else {
        setSuggestions([])
      }
    }
  }, [user, authError, role])

  useEffect(() => {
    if (selectedSuggestion) {
      fetchResponses(selectedSuggestion.id)
    } else {
      setResponses([])
    }
  }, [selectedSuggestion?.id])

  useEffect(() => {
    if (!selectedSuggestion || selectedSuggestion.closed_at) return
    const shouldClear = (selectedSuggestion.pending_management_messages || 0) > 0
    if (!shouldClear) return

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
          void fetchStats()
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
        navigate(loginPath)
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, can_assign_assistant')
        .eq('user_id', session.user.id)
        .single()

      if (profileError) throw profileError

      const normalizedRole = (profile?.role || '').toLowerCase()
      if (!profile || !isManagementRole(normalizedRole)) {
        await supabase.auth.signOut()
        navigate(loginPath)
        return
      }
      if (recipientPortal ? !isRecipientRole(normalizedRole) : !isAdminRole(normalizedRole)) {
        await supabase.auth.signOut()
        navigate(normalizedRole === 'recipient' ? '/recipient/login' : '/admin/login')
        return
      }

      setAuthError('')
      setRole(normalizedRole)
      setCanAssignAssistants(Boolean((profile as any).can_assign_assistant))
      setUser(session.user)
    } catch (error) {
      const message = getErrorMessage(error, recipientPortal ? 'Unable to verify recipient access.' : 'Unable to verify admin access.')
      setAuthError(message)
      setLoading(false)
      showToast(message, 'error')
    }
  }

  const fetchAdmins = async () => {
    let query = supabase
      .from('profiles')
      .select('user_id, display_name, role, can_assign_assistant, recipient_id, created_at')
      .order('created_at', { ascending: true })

    if (isRecipientRole(role)) {
      if (!user?.id) return
      query = query.or(`user_id.eq.${user.id},and(role.eq.assistant,recipient_id.eq.${user.id})`)
    } else {
      query = query.in('role', ['recipient', 'admin', 'superadmin', 'assistant'])
    }

    const { data, error } = await query
    if (error) { showToast('Unable to load team accounts.', 'error'); return }
    if (data) setAdmins(data as AdminProfile[])
  }

  const recipients = admins.filter(a => a.role === 'recipient')
  const hasAdminAccess = isAdminRole(role)
  const visibleAccounts = hasAdminAccess
    ? admins.filter(a => a.role !== 'assistant')
    : admins.filter(a => a.role === 'assistant' && a.recipient_id === user?.id)
  const canSeeSuggestions = isRecipientRole(role)
  const canAssignAssistantsRole = role === 'recipient' && canAssignAssistants
  const canChangeAssignee = canAssignAssistantsRole
  const canCreateAdmins = role === 'superadmin'

  const getDirectedNames = (userIds?: string[] | null) => {
    if (!userIds || userIds.length === 0) return 'Whole management team'
    return userIds.map(id => {
      const a = admins.find(x => x.user_id === id)
      return a?.display_name || a?.user_id?.slice(0, 8) || id
    }).join(', ')
  }

  const assigneeOptionsFor = (assignedTo?: string | null) => {
    const options = hasAdminAccess
      ? admins.filter(a => a.role === 'assistant')
      : (role === 'recipient' && canAssignAssistants ? admins.filter(a => a.role === 'assistant' && a.recipient_id === user?.id) : [])
    if (assignedTo && !options.some(o => o.user_id === assignedTo)) {
      const cur = admins.find(o => o.user_id === assignedTo)
      if (cur) options.push(cur)
    }
    return options
  }
  const canEditTeamMember = (member: AdminProfile) => role === 'superadmin' || (role === 'admin' && (member.role === 'recipient' || member.role === 'assistant')) || (role === 'recipient' && member.role === 'assistant' && member.recipient_id === user?.id)
  const canDeleteTeamMember = (member: AdminProfile) => member.user_id !== user?.id && (role === 'superadmin' || (role === 'admin' && (member.role === 'recipient' || member.role === 'assistant')) || (role === 'recipient' && member.role === 'assistant' && member.recipient_id === user?.id))

  const getAssigneeName = (userId?: string | null) => {
    if (!userId) return 'Unassigned'
    const admin = admins.find(a => a.user_id === userId)
    return admin?.display_name || admin?.user_id || userId
  }

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault()
    setAdminError('')
    setAdminSuccess('')

    if (!adminForm.displayName.trim() || !adminForm.email.trim()) { setAdminError('Name and email are required.'); showToast('Name and email are required.', 'error'); return }
    if (adminForm.password.length < 6) { setAdminError('Password must be at least 6 characters.'); showToast('Password must be at least 6 characters.', 'error'); return }
    const accountRole = isRecipientRole(role) ? 'assistant' : adminForm.role
    const targetRecipientId = isRecipientRole(role) ? (user?.id || '') : adminForm.recipientId
    if (accountRole === 'assistant' && !targetRecipientId) { setAdminError('Select the recipient this assistant belongs to.'); showToast('Select a recipient for this assistant.', 'error'); return }

    setAdminSaving(true)
    try {
      let message = ''
      if (accountRole === 'assistant') {
        const { error } = await supabase.rpc('create_assistant_account', { p_email: adminForm.email.trim(), p_password: adminForm.password, p_display_name: adminForm.displayName.trim(), p_recipient_id: targetRecipientId })
        if (error) throw error
        message = `Assistant account created for ${adminForm.email.trim()}.`
      } else if (accountRole === 'admin') {
        if (!canCreateAdmins) throw new Error('Only a superadmin can create admins.')
        const { error } = await supabase.rpc('create_admin_account', { p_email: adminForm.email.trim(), p_password: adminForm.password, p_display_name: adminForm.displayName.trim() })
        if (error) throw error
        message = `Admin account created for ${adminForm.email.trim()}.`
      } else {
        const { data: newUserId, error } = await supabase.rpc('create_recipient_account', { p_email: adminForm.email.trim(), p_password: adminForm.password, p_display_name: adminForm.displayName.trim() })
        if (error) throw error
        if (adminForm.canAssign && newUserId) {
          const { error: pErr } = await supabase.rpc('set_recipient_assignment_permission', { p_user_id: newUserId as string, p_can_assign: true })
          if (pErr) throw pErr
        }
        message = `Recipient account created for ${adminForm.email.trim()}.`
      }
      setAdminSuccess(message); showToast(message, 'success')
      setAdminForm({ displayName: '', email: '', password: '', role: isRecipientRole(role) ? 'assistant' : 'recipient', canAssign: false, recipientId: isRecipientRole(role) ? (user?.id || '') : '' })
      fetchAdmins()
    } catch (err: any) {
      const message = getErrorMessage(err, 'Failed to create account.')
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
      role: admin.role || 'recipient',
      password: '',
      canAssign: Boolean(admin.can_assign_assistant),
      recipientId: admin.recipient_id || ''
    })
  }

  const saveAdminChanges = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingAdmin) return

    setAdminError('')
    setAdminSuccess('')
    setAdminSaving(true)
    try {
      if (editingAdmin.role === 'assistant') {
        const { error } = await supabase.rpc('update_assistant_account', {
          p_user_id: editingAdmin.user_id,
          p_display_name: adminEditForm.displayName.trim(),
          p_password: adminEditForm.password ? adminEditForm.password : null,
          p_recipient_id: adminEditForm.recipientId || null
        })
        if (error) throw error
        showToast('Assistant account updated.', 'success')
        setAdminSuccess('Assistant account updated.')
      } else {
        const { error } = await supabase.rpc('update_admin_account', {
          p_user_id: editingAdmin.user_id,
          p_display_name: adminEditForm.displayName.trim(),
          p_role: adminEditForm.role,
          p_password: adminEditForm.password ? adminEditForm.password : null
        })
        if (error) throw error
        if (adminEditForm.role === 'recipient' && hasAdminAccess) {
          const { error: permError } = await supabase.rpc('set_recipient_assignment_permission', {
            p_user_id: editingAdmin.user_id,
            p_can_assign: adminEditForm.canAssign
          })
          if (permError) throw permError
        }
        showToast('Account updated.', 'success')
        setAdminSuccess('Account updated.')
      }
      setEditingAdmin(null)
      fetchAdmins()
    } catch (err: any) {
      const message = getErrorMessage(err, 'Failed to update account.')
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
      } else if (activeFilters.status === 'responded') {
        query = query.in('status', ['accepted', 'in_progress', 'rejected'])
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

  const hasSecondaryFilters = Boolean(filters.priority || filters.search || filters.category || filters.assignedTo)
  const activeStat = {
    total: !filters.status && !hasSecondaryFilters,
    pending: filters.status === 'submitted' && !hasSecondaryFilters,
    review: filters.status === 'under_review' && !hasSecondaryFilters,
    responded: filters.status === 'responded' && !hasSecondaryFilters
  }

  const fetchStats = async () => {
    try {
      const { data: all } = await supabase.from('management_suggestions').select('status, priority')
      if (all) {
        setStats({
          total: all.length,
          pending: all.filter(s => s.status === 'submitted').length,
          review: all.filter(s => s.status === 'under_review').length,
          responded: all.filter(
            s => s.status === 'accepted' || s.status === 'in_progress' || s.status === 'rejected'
          ).length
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
      return true
    } catch (error) {
      showToast(getErrorMessage(error, 'Unable to update the suggestion.'), 'error')
      return false
    } finally {
      setUpdating(false)
    }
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
          `${dashboardPath}?ref=${encodeURIComponent(notification.reference_number)}`
        )
      })
      await supabase.rpc('mark_management_notifications_read')
    }

    void loadManagementNotifications()
    return () => {
      active = false
    }
  }, [user, authError, showToast, dashboardPath])

  useEffect(() => {
    if (!descExpanded) return
    requestAnimationFrame(() => descCloseRef.current?.focus())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setDescExpanded(false)
        requestAnimationFrame(() => descToggleRef.current?.focus())
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [descExpanded])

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
    navigate(loginPath)
  }

  const getStatusIcon = (status: SuggestionStatus, className = 'h-4 w-4') => {
    switch (status) {
      case 'submitted': return <Clock className={className} aria-hidden="true" />
      case 'under_review': return <AlertCircle className={className} aria-hidden="true" />
      case 'accepted':
      case 'in_progress': return <CheckCircle className={className} aria-hidden="true" />
      case 'rejected': return <XCircle className={className} aria-hidden="true" />
      default: return <Clock className={className} aria-hidden="true" />
    }
  }

  const getCategoryIcon = (category: string, className = 'h-3.5 w-3.5') => {
    const label = (categoryLabels[category] || category || '').toLowerCase()
    if (label.includes('tech') || label.includes('system') || label === 'it') {
      return <Monitor className={className} aria-hidden="true" />
    }
    if (label.includes('workplace') || label.includes('office') || label.includes('staff')) {
      return <Building2 className={className} aria-hidden="true" />
    }
    if (label.includes('security') || label.includes('safety')) {
      return <ShieldCheck className={className} aria-hidden="true" />
    }
    if (label.includes('cost') || label.includes('budget') || label.includes('finance') || label.includes('print')) {
      return <BarChart3 className={className} aria-hidden="true" />
    }
    return <Tag className={className} aria-hidden="true" />
  }

  const openSuggestion = (suggestion: Suggestion) => {
    setSelectedSuggestion(suggestion)
    setShowDetailModal(true)
    setDescExpanded(false)
    setConversationExpanded(false)
  }

  const closeSuggestion = () => {
    setSelectedSuggestion(null)
    setResponseText('')
    setPendingStatus('')
    setHoveredStatus('')
    setPendingAssignee('')
    setShowDetailModal(false)
    setDescExpanded(false)
    setConversationExpanded(false)
  }

  useEffect(() => {
    if (!showDetailModal || !selectedSuggestion) return
    setPendingAssignee(selectedSuggestion.assigned_to || '')
    setHoveredStatus('')
  }, [showDetailModal, selectedSuggestion])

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
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void reopenSuggestion()}
            disabled={updating}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-light)] bg-[var(--surface)] px-3 py-2 text-[12px] font-semibold text-[var(--text-secondary)] zoom-hover hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] disabled:opacity-50 ${FOCUS_RING}`}
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            {updating ? 'Reopening...' : 'Reopen Suggestion'}
          </button>
        </div>
      )
    }
    const isDecision = pendingStatus === 'accepted' || pendingStatus === 'rejected'
    const needsReason = isDecision && !responseText.trim()
    const confirmTone = needsReason || !pendingStatus
      ? 'border border-[var(--border-light)] bg-[var(--surface-muted)] text-[var(--text-muted)]'
      : pendingStatus === 'under_review'
        ? 'bg-[#E2A33C] text-white hover:brightness-95'
        : pendingStatus === 'in_progress'
          ? 'bg-[#2B5A8C] text-white hover:brightness-95'
          : pendingStatus === 'accepted'
            ? 'bg-[var(--success)] text-white hover:brightness-95'
            : 'bg-[var(--danger)] text-white hover:brightness-95'

    return (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPendingStatus('under_review')}
            disabled={updating}
            aria-pressed={pendingStatus === 'under_review'}
            className={`inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#E2A33C] px-2.5 py-2 text-[12px] font-semibold text-white shadow-[var(--shadow-soft)] zoom-hover hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${pendingStatus === 'under_review' ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]' : ''} ${FOCUS_RING}`}
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            Under Review
          </button>
          <button
            type="button"
            onClick={() => setPendingStatus('in_progress')}
            disabled={updating}
            aria-pressed={pendingStatus === 'in_progress'}
            className={`inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2B5A8C] px-2.5 py-2 text-[12px] font-semibold text-white shadow-[var(--shadow-soft)] zoom-hover hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${pendingStatus === 'in_progress' ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]' : ''} ${FOCUS_RING}`}
          >
            <Activity className="h-4 w-4" aria-hidden="true" />
            In Progress
          </button>
          <button
            type="button"
            onClick={() => setPendingStatus('accepted')}
            disabled={updating}
            aria-pressed={pendingStatus === 'accepted'}
            className={`inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--success)] px-2.5 py-2 text-[12px] font-semibold text-white shadow-[var(--shadow-soft)] zoom-hover hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${pendingStatus === 'accepted' ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]' : ''} ${FOCUS_RING}`}
          >
            <CheckCircle className="h-4 w-4" aria-hidden="true" />
            Accept Suggestion
          </button>
          <button
            type="button"
            onClick={() => setPendingStatus('rejected')}
            disabled={updating}
            aria-pressed={pendingStatus === 'rejected'}
            className={`inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--danger)] px-2.5 py-2 text-[12px] font-semibold text-white shadow-[var(--shadow-soft)] zoom-hover hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${pendingStatus === 'rejected' ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]' : ''} ${FOCUS_RING}`}
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            Reject
          </button>
        </div>
        <button
          type="button"
          onClick={() => void submitResponse(pendingStatus)}
          disabled={updating || !pendingStatus || needsReason}
          className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[12px] font-semibold shadow-[var(--shadow-soft)] zoom-hover disabled:cursor-not-allowed ${updating ? 'opacity-60' : ''} ${confirmTone} ${FOCUS_RING}`}
        >
          <CheckCircle className="h-4 w-4" aria-hidden="true" />
          {updating ? 'Confirming...' : 'Confirm'}
        </button>
        {needsReason && (
          <p className="text-[11px] leading-snug text-[var(--text-muted)]">
            Add an explanation in the response box before confirming this decision.
          </p>
        )}
      </div>
    )
  }

  const renderComposer = (idPrefix: string) => (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
      <textarea
        id={`management-reply-${idPrefix}`}
        value={responseText}
        onChange={(e) => setResponseText(e.target.value)}
        rows={3}
        className="min-h-[78px] flex-1 resize-none rounded-xl border border-[var(--border-light)] bg-[var(--surface)] px-3.5 py-3 text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)] focus:outline-none"
        placeholder="Write your response to the staff member..."
        aria-label="Write a response to the staff member"
      />
      <button
        type="button"
        onClick={() => submitResponse('')}
        disabled={updating || !responseText.trim()}
        aria-busy={updating}
        className={`inline-flex shrink-0 items-center justify-center gap-2 self-end rounded-xl bg-[var(--primary)] px-5 py-2.5 text-[13px] font-semibold text-white shadow-[var(--shadow-soft)] zoom-hover hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
      >
        {updating ? (
          <span className="spinner" aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" aria-hidden="true" />
        )}
        Send
      </button>
    </div>
  )

  const renderConversationList = (suggestion: Suggestion) => {
    const visibleResponses = conversationExpanded || responses.length <= 3 ? responses : responses.slice(-3)
    const formatStamp = (value: string) =>
      new Date(value).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      })
    if (responsesLoading) {
      return (
        <p className="flex items-center justify-center gap-2 py-6 text-[11px] text-[var(--text-secondary)]">
          <span className="spinner" aria-hidden="true" />
          Loading conversation...
        </p>
      )
    }
    if (responses.length === 0) {
      return (
        <p className="py-6 text-center text-[11.5px] text-[var(--text-muted)]">
          No replies yet. Management will review this soon.
        </p>
      )
    }
    return (
      <div className="chat-scroll min-h-[180px] max-h-[58vh] overflow-y-auto pr-1">
        <div className="relative space-y-3">
          <span className="absolute bottom-3 left-3 top-3 w-px bg-[var(--border-light)]" aria-hidden="true" />
          {visibleResponses.map((response) => {
            const isStaff = response.author_role === 'staff' || (!response.author_role && !response.admin_id)
            const name = isStaff
              ? (suggestion.anonymous ? 'Anonymous' : (suggestion.submitter_name || 'Staff'))
              : 'Management'
            return (
              <div key={response.id} className="relative pl-7">
                <span
                  className={`absolute left-[6px] top-3 h-3 w-3 rounded-full border-2 bg-[var(--surface)] ${isStaff ? 'border-[#E2A33C]' : 'border-[var(--success)]'}`}
                  aria-hidden="true"
                />
                <div className="flex items-start gap-2.5">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${isStaff ? 'bg-[#E2A33C]' : 'bg-[var(--success)]'}`}>
                    <UserRound className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className={`min-w-0 flex-1 rounded-2xl px-4 py-2.5 ${isStaff ? 'bg-[#FBF0DE]' : 'bg-[#E9F1E6]'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[11.5px] leading-snug">
                        <span className={`font-bold ${isStaff ? 'text-[var(--gold-ink)]' : 'text-[var(--success-ink)]'}`}>{name}</span>
                        <span className="font-normal text-[var(--text-muted)]"> · {formatStamp(response.created_at)}</span>
                      </p>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                      {response.response_text}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderWorkspaceList = (className = '') => {
    const statusSubtext: Record<string, string> = {
      submitted: 'Awaiting review',
      under_review: 'In review',
      in_progress: 'In progress',
      accepted: 'Approved',
      rejected: 'Closed'
    }
    const statusDot: Record<string, string> = {
      submitted: 'bg-[var(--primary)]',
      under_review: 'bg-[#2B5A98]',
      in_progress: 'bg-[#F2B705]',
      accepted: 'bg-[#18B76A]',
      rejected: 'bg-[#D9534F]'
    }
    return (
      <div className={`mx-auto flex min-h-0 w-full min-w-0 max-w-[1240px] flex-col rounded-xl border border-[#E6E9E7] bg-[#F0F0F0] p-4 shadow-[0_2px_10px_rgba(20,24,24,0.04)] ${className}`}>
        <div className="mb-2.5 flex shrink-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold tracking-tight text-[var(--text-primary)]">Recent Suggestions</h2>
            <p className="truncate text-[11.5px] text-[var(--text-secondary)]">
              {suggestions.length} {suggestions.length === 1 ? 'suggestion' : 'suggestions'} in view — review and respond
            </p>
          </div>
          <button
            type="button"
            onClick={() => applyQuickFilter({})}
              className={`shrink-0 rounded-md bg-[var(--gold)] px-3.5 py-1.5 text-[11.5px] font-semibold text-[#2E2500] zoom-hover hover:brightness-95 ${FOCUS_RING}`}
          >
            See All
          </button>
        </div>

        <div className="chat-scroll zoom-scroll-safe min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-2">
          {authError ? (
            <p className="py-6 text-xs text-[var(--danger-ink)]" role="alert">{authError}</p>
          ) : loading ? (
            <p className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--text-secondary)]">
              <span className="spinner" aria-hidden="true" />
              Loading suggestions...
            </p>
          ) : suggestions.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] py-14 text-center">
              <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--gold-soft)] text-[var(--gold-ink)]">
                <MessageSquare className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold text-[var(--text-primary)]">No suggestions match</p>
              <p className="mt-1 text-[12px] text-[var(--text-secondary)]">Try clearing the filters or adjusting your search.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {suggestions.map((suggestion, index) => {
                const isCurrent = showDetailModal && selectedSuggestion?.id === suggestion.id
                const statusTone = STATUS_PILL_TONES[suggestion.status] || 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'
                const titleWords = (suggestion.title || '').trim().split(/\s+/).filter(Boolean)
                const refChars = (suggestion.reference_number || '').replace(/[^A-Za-z0-9]/g, '')
                const initials = (titleWords.length >= 2
                  ? titleWords[0][0] + titleWords[1][0]
                  : (refChars.slice(-2) || titleWords[0]?.slice(0, 2) || 'SS')).toUpperCase()
                const badgeTone = index % 2 === 0
                  ? 'bg-[#0B6E6A] text-white'
                  : 'bg-[#FFCB44] text-[#2E2500]'
                return (
                  <div
                    key={suggestion.id}
                    onClick={() => openSuggestion(suggestion)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openSuggestion(suggestion)
                      }
                    }}
                    className={`suggestion-card group relative flex min-w-0 max-w-full cursor-pointer flex-col gap-2 rounded-[10px] border border-white bg-white px-3 py-2 sm:flex-row sm:items-center ${isCurrent ? 'is-current z-10 border-white ring-1 ring-white' : ''} ${FOCUS_RING}`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${badgeTone}`}>
                        {initials}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-[12.5px] font-semibold leading-snug text-[var(--text-primary)]">
                          {suggestion.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 overflow-hidden text-[10.5px] text-[var(--text-secondary)]">
                          <span className="inline-flex shrink-0 items-center gap-1">
                            {getCategoryIcon(suggestion.category, 'h-3 w-3 text-[var(--text-muted)]')}
                            {categoryLabels[suggestion.category] || 'Other'}
                          </span>
                          <span className="text-[var(--text-muted)]" aria-hidden="true">•</span>
                          <span className="truncate font-mono text-[var(--text-muted)]">{suggestion.reference_number}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-[var(--text-secondary)]">
                      <span className="hidden items-center gap-1.5 md:flex">
                        <Clock className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-hidden="true" />
                        {new Date(suggestion.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="hidden items-center gap-1.5 border-l border-[#ECECEC] pl-3 md:flex">
                        <Star className={`h-3.5 w-3.5 ${suggestion.priority ? 'fill-[#F2B705] text-[#F2B705]' : 'text-[var(--text-muted)]'}`} aria-hidden="true" />
                        {suggestion.priority ? 'High' : 'Normal'}
                      </span>
                      <span className="hidden items-center gap-1.5 border-l border-[#ECECEC] pl-3 lg:flex">
                        <UserRound className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-hidden="true" />
                        {suggestion.anonymous ? 'Anonymous' : (suggestion.submitter_name || 'Named staff')}
                      </span>
                    </div>

                    <div className="flex shrink-0 flex-col items-start gap-1 border-t border-[#ECECEC] pt-1.5 sm:w-[138px] sm:items-end sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                      <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[9.5px] font-semibold ${statusTone}`}>
                        {getStatusIcon(suggestion.status, 'h-3 w-3')}
                        <span className="truncate">{STATUS_LABELS[suggestion.status]}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[9.5px] text-[var(--text-secondary)]">
                        <span className={`h-1.5 w-1.5 rounded-full ${statusDot[suggestion.status] || 'bg-[var(--text-muted)]'}`} aria-hidden="true" />
                        {statusSubtext[suggestion.status] || 'Open'}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }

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

  return (
    <div className="app-shell dashboard-shell min-h-screen">
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className={`fixed inset-0 z-30 bg-[rgba(20,28,26,0.45)] lg:hidden ${FOCUS_RING}`}
        />
      )}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-[var(--border-light)] bg-[var(--surface)] transition-transform duration-200 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'} ${sidebarCollapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B6E6A] text-white">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
              Smart<span className="text-[var(--gold)]">Box</span>
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)]">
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
            className={`rounded-lg p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
          <p className="px-3 pb-2 pt-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Workspace
          </p>
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => {
                applyQuickFilter({})
                setSidebarOpen(false)
              }}
              aria-pressed={!filters.status && !filters.priority && !filters.search}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${
                !filters.status && !filters.priority && !filters.search
                  ? 'bg-[var(--gold)] font-semibold text-[#2E2500] shadow-none'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
              } ${FOCUS_RING}`}
            >
              <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                applyQuickFilter({ status: 'submitted' })
                setSidebarOpen(false)
              }}
              aria-pressed={filters.status === 'submitted'}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${
                filters.status === 'submitted'
                  ? 'bg-[var(--gold)] font-semibold text-[#2E2500] shadow-none'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
              } ${FOCUS_RING}`}
            >
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              Suggestions
              {stats.pending > 0 && (
                <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-bold ${filters.status === 'submitted' ? 'bg-[#3a2a08]/15 text-[#2E2500]' : 'bg-[var(--gold-soft)] text-[var(--gold-ink)]'}`}>
                  {stats.pending}
                </span>
              )}
            </button>
          </nav>

          <p className="px-3 pb-2 pt-5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
            Settings
          </p>
          <nav className="space-y-1">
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
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <Tag className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              Categories
            </button>
            {isManagementRole(role) && (
              <button
                type="button"
                onClick={() => {
                  setAdminForm(f => ({ ...f, role: role === 'recipient' ? 'assistant' : 'recipient', recipientId: role === 'recipient' ? (user?.id || '') : '' }))
                  setShowAdmins(true)
                  setSidebarOpen(false)
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
              >
                <Users className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                Team
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setShowFilters(!showFilters)
                setSidebarOpen(false)
              }}
              aria-pressed={showFilters}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${
                showFilters
                  ? 'bg-[var(--surface-muted)] font-semibold text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]'
              } ${FOCUS_RING}`}
            >
              <Filter className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              Filters
            </button>
            <button
              type="button"
              onClick={() => {
                exportToCSV()
                setSidebarOpen(false)
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <Download className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setDarkMode(!darkMode)
                setSidebarOpen(false)
              }}
              aria-pressed={darkMode}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              {darkMode ? <Sun className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : <Moon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
              {darkMode ? 'Light mode' : 'Dark mode'}
            </button>
            <Link
              to="/"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
            >
              <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              Back to site
            </Link>
          </nav>
        </div>

        <div className="border-t border-[var(--border-light)] p-3">
          {user?.email && (
            <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-[var(--surface-muted)] px-3 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[11px] font-bold text-[var(--accent-ink)]">
                {(user.email as string).charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-[var(--text-primary)]">{user.email}</span>
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--gold-ink)]">{role || 'admin'}</span>
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] ${FOCUS_RING}`}
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      <div className={`min-w-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden ${sidebarCollapsed ? 'lg:pl-0' : 'lg:pl-[260px]'}`}>
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b border-transparent bg-[var(--page-bg)] px-3 sm:gap-3 sm:px-5">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            className={`rounded-lg p-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] lg:hidden ${FOCUS_RING}`}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              aria-label="Show navigation"
              className={`hidden rounded-lg p-2 text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] lg:flex ${FOCUS_RING}`}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <div className="relative w-full max-w-[520px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
            <input
              type="search"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value })}
              onKeyDown={(event) => event.key === 'Enter' && applyWorkspaceFilters()}
              placeholder="Search"
              aria-label="Search suggestions"
              className="h-10 w-full rounded-[10px] border border-transparent bg-[#ECECEC] pl-10 pr-4 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <NotificationBell />
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#0B6E6A,#FFCB44)] text-[12px] font-bold text-white">
                {user?.email ? (user.email as string).charAt(0).toUpperCase() : 'A'}
              </span>
              <span className="min-w-0">
                <span className="block max-w-[160px] truncate text-[12.5px] font-semibold leading-tight text-[var(--text-primary)]">
                  {user?.email ? (user.email as string).split('@')[0] : 'Admin'}
                </span>
                <span className="block max-w-[160px] truncate text-[10.5px] leading-tight text-[var(--text-muted)]">{user?.email || ''}</span>
              </span>
            </div>
          </div>
        </header>

        <main id="main-content" className="page mx-auto flex w-full min-w-0 max-w-none flex-col px-3 py-4 sm:px-5 sm:py-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {!canSeeSuggestions && (
            <section className="mb-4 rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] px-5 py-5">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">Team management</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">Admins and superadmins can create/manage recipients and assistants here. Suggestions are only visible to the recipient they are routed to.</p>
              <button type="button" onClick={() => { setAdminForm(f => ({ ...f, role: 'recipient', recipientId: '' })); setShowAdmins(true); fetchAdmins(); }} className="btn btn-primary mt-4">Manage Team</button>
            </section>
          )}
          {canSeeSuggestions && (<>
          <div className="lg:flex lg:min-h-0 lg:flex-col">

            <div className="mb-4 grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <button
                type="button"
                onClick={() => applyQuickFilter({})}
                aria-pressed={activeStat.total}
                className={`group relative overflow-hidden rounded-xl bg-[var(--primary)] p-4 text-left text-white shadow-[0_6px_18px_rgba(11,110,106,0.16)] zoom-hover hover:shadow-[var(--shadow-card)] sm:p-5 ${activeStat.total ? 'ring-2 ring-[var(--gold)] ring-offset-2 ring-offset-[var(--page-bg)]' : ''} ${FOCUS_RING}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12px] font-medium text-white/85">Total Suggestions</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white">
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-center text-[34px] font-bold leading-none tracking-tight tabular-nums">{stats.total}</p>
                <div className="mt-4">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
                    <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${stats.total ? Math.round((stats.responded / stats.total) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium text-white/65">
                    <span>0%</span>
                    <span>{stats.total ? Math.round((stats.responded / stats.total) * 100) : 0}%</span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyQuickFilter(activeStat.pending ? {} : { status: 'submitted' })}
                aria-pressed={activeStat.pending}
                className={`group relative overflow-hidden rounded-xl border border-transparent bg-white p-4 text-left text-[var(--text-primary)] shadow-[0_2px_8px_rgba(30,34,34,0.04)] zoom-hover hover:shadow-[var(--shadow-card)] sm:p-5 ${activeStat.pending ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--page-bg)]' : ''} ${FOCUS_RING}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">New / Submitted</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--primary)]">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-center text-[34px] font-bold leading-none tracking-tight tabular-nums">{stats.pending}</p>
                <div className="mt-4">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#F1F1F1]">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${stats.total ? Math.round((stats.pending / stats.total) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium text-[var(--text-muted)]">
                    <span>0%</span>
                    <span>{stats.total ? Math.round((stats.pending / stats.total) * 100) : 0}%</span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyQuickFilter(activeStat.review ? {} : { status: 'under_review' })}
                aria-pressed={activeStat.review}
                className={`group relative overflow-hidden rounded-xl border border-transparent bg-white p-4 text-left text-[var(--text-primary)] shadow-[0_2px_8px_rgba(30,34,34,0.04)] zoom-hover hover:shadow-[var(--shadow-card)] sm:p-5 ${activeStat.review ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--page-bg)]' : ''} ${FOCUS_RING}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">Under Review</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--primary)]">
                    <Activity className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-center text-[34px] font-bold leading-none tracking-tight tabular-nums">{stats.review}</p>
                <div className="mt-4">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#F1F1F1]">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${stats.total ? Math.round((stats.review / stats.total) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium text-[var(--text-muted)]">
                    <span>0%</span>
                    <span>{stats.total ? Math.round((stats.review / stats.total) * 100) : 0}%</span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => applyQuickFilter(activeStat.responded ? {} : { status: 'responded' })}
                aria-pressed={activeStat.responded}
                className={`group relative overflow-hidden rounded-xl border border-transparent bg-white p-4 text-left text-[var(--text-primary)] shadow-[0_2px_8px_rgba(30,34,34,0.04)] zoom-hover hover:shadow-[var(--shadow-card)] sm:p-5 ${activeStat.responded ? 'ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-[var(--page-bg)]' : ''} ${FOCUS_RING}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">Responded / Closed</span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--primary)]">
                    <CheckCircle className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-center text-[34px] font-bold leading-none tracking-tight tabular-nums">{stats.responded}</p>
                <div className="mt-4">
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#F1F1F1]">
                    <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${stats.total ? Math.round((stats.responded / stats.total) * 100) : 0}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] font-medium text-[var(--text-muted)]">
                    <span>0%</span>
                    <span>{stats.total ? Math.round((stats.responded / stats.total) * 100) : 0}%</span>
                  </div>
                </div>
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
            {renderWorkspaceList('min-h-0 lg:flex-1')}
          </div>
          </div>

          {showDetailModal && selectedSuggestion && (() => {
            const s = selectedSuggestion
            const desc = s.description || ''
            const paragraphs = desc.split(/\n\s*\n+/).map((p) => p.trim()).filter(Boolean)
            const paraCount = Math.max(1, paragraphs.length)
            const isLongDesc = paraCount >= 2 || desc.length > 220 || (desc.match(/\n/g) || []).length >= 3
            const isHugeDesc = desc.length > 1000 || paraCount >= 5
            const isClosed = Boolean(s.closed_at)
            const statusPillTone =
              s.status === 'rejected'
                ? 'border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-ink)]'
                : s.status === 'submitted'
                  ? 'border-[var(--status-review-border)] bg-[var(--status-review-bg)] text-[var(--status-review-ink)]'
                  : 'border-[var(--status-accepted-border)] bg-[var(--status-accepted-bg)] text-[var(--status-accepted-ink)]'
            const closeDesc = () => {
              setDescExpanded(false)
              requestAnimationFrame(() => descToggleRef.current?.focus())
            }
            if (isManagementRole(role)) {
              const isDecision = pendingStatus === 'accepted' || pendingStatus === 'rejected'
              const needsReason = isDecision && !responseText.trim()
              const assignmentChanged = canChangeAssignee && pendingAssignee !== (s.assigned_to || '')
              const canConfirm = (Boolean(pendingStatus) || assignmentChanged) && !needsReason
              const visibleResponses = conversationExpanded || responses.length <= 3 ? responses : responses.slice(-3)
              const handleConfirm = async () => {
                if (updating || !canConfirm) return
                if (assignmentChanged) {
                  const updated = await updateSuggestion(s.id, { assigned_to: pendingAssignee || null })
                  if (!updated) return
                }
                if (pendingStatus) {
                  await submitResponse(pendingStatus)
                } else if (assignmentChanged) {
                  showToast('Assignment updated.', 'success')
                }
              }
              const formatStamp = (value: string) =>
                new Date(value).toLocaleString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true
                })
              const recipientStatusOptions: { value: SuggestionStatus; label: string; tone: string }[] = [
                { value: 'under_review', label: 'Under review', tone: 'bg-[#F29122]' },
                { value: 'in_progress', label: 'In progress', tone: 'bg-[#2196D2]' },
                { value: 'accepted', label: 'Accepted', tone: 'bg-[#18D98A]' },
                { value: 'rejected', label: 'Rejected', tone: 'bg-[#D9272E]' }
              ]
              const confirmHoverTone =
                pendingStatus === 'under_review' ? 'hover:bg-[#F29122]' :
                pendingStatus === 'in_progress' ? 'hover:bg-[#2196D2]' :
                pendingStatus === 'accepted' ? 'hover:bg-[#18D98A]' :
                pendingStatus === 'rejected' ? 'hover:bg-[#D9272E]' : 'hover:brightness-95'
              const hoveredStatusTone = hoveredStatus
                ? (recipientStatusOptions.find(option => option.value === hoveredStatus)?.tone || '')
                : ''
              return (
                <div
                  className="modal-backdrop bg-[rgba(18,25,25,0.62)]"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) closeSuggestion()
                  }}
                >
                  <div
                    className="relative flex h-[min(94vh,980px)] w-full max-w-[1180px] flex-col overflow-hidden rounded-[22px] bg-[#478F8C] p-2 shadow-[0_28px_80px_rgba(0,0,0,0.38)] sm:rounded-[26px] sm:p-2.5"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="suggestion-detail-title"
                  >
                    <header className="relative flex h-auto min-h-[108px] shrink-0 items-start justify-between gap-3 rounded-[18px] bg-white px-4 py-4 text-left sm:gap-5 sm:px-6 sm:py-5 lg:h-[17%]">
                      <div className="flex min-w-0 flex-1 flex-col self-stretch">
                        <h2
                          id="suggestion-detail-title"
                          className="line-clamp-2 break-words text-left text-[20px] font-bold leading-tight tracking-[-0.01em] text-[#252525] [overflow-wrap:anywhere] sm:text-[24px]"
                        >
                          {s.title || 'Suggestion Title and Details'}
                        </h2>
                        <p className="mt-1 text-[11px] font-normal tracking-[0.02em] text-[#596464] sm:text-[12px]">
                          {s.reference_number}
                        </p>
                        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-1 pt-3 text-[10.5px] leading-snug text-[#596464] sm:text-[11px]">
                          <span>
                            Submitted by
                            <strong className="ml-1 font-semibold text-[#252525]">{s.anonymous ? 'Anonymous' : (s.submitter_name || 'Named staff')}</strong>
                          </span>
                          <span>{formatDate(s.created_at)}</span>
                          <span>{categoryLabels[s.category] || 'Other'}</span>
                          <span>
                            Routed to
                            <strong className="ml-1 font-semibold text-[#252525]">{getDirectedNames(s.directed_to)}</strong>
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-start gap-2">
                        <span className="whitespace-nowrap pt-0.5 text-[11px] font-normal text-[#252525]">
                          {STATUS_LABELS[s.status]}
                        </span>
                        <button
                          type="button"
                          onClick={closeSuggestion}
                          aria-label="Close suggestion details"
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-[#A8A8A8] transition hover:bg-[#F1F1F1] hover:text-[#333333] ${FOCUS_RING}`}
                        >
                          <X className="h-[18px] w-[18px]" aria-hidden="true" />
                        </button>
                      </div>
                    </header>

                    <div className="chat-scroll mt-2.5 flex min-h-0 flex-1 flex-col overflow-y-auto lg:overflow-hidden">
                      <section className="relative flex h-[clamp(150px,34vh,240px)] shrink-0 flex-col overflow-hidden rounded-t-[18px] rounded-br-[18px] bg-white lg:h-[clamp(150px,48%,390px)]">
                        <div className="relative flex shrink-0 items-center justify-start px-5 pb-2 pt-5 sm:px-12 sm:pt-12">
                          <h3 className="text-left text-[20px] font-semibold leading-tight text-[#252525] sm:text-[24px]">
                            Full Suggestion Description
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              if (updating) return
                              const next = !s.priority
                              void updateSuggestion(s.id, { priority: next }, next ? 'Marked as high priority.' : 'Priority flag removed.')
                            }}
                            disabled={updating}
                            aria-pressed={s.priority}
                            aria-label={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                            title={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                            className={`absolute right-4 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-[#F4F4F4] disabled:opacity-60 ${FOCUS_RING}`}
                          >
                            <Star
                              className={`h-7 w-7 ${s.priority ? 'fill-[#478F8C] text-[#478F8C]' : 'fill-[#DADADA] text-[#DADADA]'}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                        <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-4 sm:px-12">
                          <p className="max-w-[920px] whitespace-pre-wrap break-words text-left text-[13px] leading-relaxed text-[#252525] [overflow-wrap:anywhere] sm:text-[14px]">
                            {desc || 'No description provided.'}
                          </p>
                          {s.resolution_summary && (
                            <p className="mt-4 max-w-[820px] rounded-xl border border-[#DDE6E6] bg-[#F4F8F8] px-4 py-2 text-[11.5px] leading-relaxed text-[#4E5D5D]">
                              <span className="font-semibold text-[#478F8C]">Resolution summary: </span>
                              {s.resolution_summary}
                            </p>
                          )}
                        </div>
                      </section>

                      <div className="grid min-h-0 flex-1 grid-cols-1 bg-[#478F8C] lg:grid-cols-[minmax(0,67fr)_minmax(290px,33fr)] lg:overflow-hidden">
                        <section className="flex min-h-0 flex-col overflow-hidden rounded-b-[18px] bg-white px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
                          <div className="flex shrink-0 items-center justify-between gap-3">
                            <h3 className="text-[18px] font-semibold text-[#252525] sm:text-[21px]">Conversation History</h3>
                            {responses.length > 3 && (
                              <button
                                type="button"
                                onClick={() => setConversationExpanded((value) => !value)}
                                aria-expanded={conversationExpanded}
                                className={`text-[11px] font-semibold text-[#478F8C] transition hover:underline ${FOCUS_RING}`}
                              >
                                {conversationExpanded ? 'Show recent' : `View all (${responses.length})`}
                              </button>
                            )}
                          </div>

                          <div className="chat-scroll mt-2.5 max-h-[270px] min-h-[130px] flex-1 space-y-2.5 overflow-y-auto pr-1 lg:max-h-none">
                              {responsesLoading ? (
                                <div className="flex items-center gap-3">
                                  <span className="h-5 w-5 shrink-0 rounded-full bg-[#478F8C]" aria-hidden="true" />
                                  <div className="flex h-11 flex-1 items-center gap-2 rounded-full bg-[#478F8C] px-5 text-[12px] font-medium text-white">
                                    <span className="spinner" aria-hidden="true" />
                                    Loading conversation...
                                  </div>
                                </div>
                              ) : visibleResponses.length === 0 ? (
                                <div className="flex items-center gap-3">
                                  <span className="h-5 w-5 shrink-0 rounded-full bg-[#478F8C]" aria-hidden="true" />
                                  <div className="flex min-h-[44px] flex-1 items-center rounded-full bg-[#478F8C] px-5 py-2.5 text-[12.5px] font-medium text-white">
                                    No conversation history yet.
                                  </div>
                                </div>
                              ) : (
                                visibleResponses.map((response) => {
                                  const isStaff = response.author_role === 'staff' || (!response.author_role && !response.admin_id)
                                  const name = isStaff
                                    ? (s.anonymous ? 'Anonymous' : (s.submitter_name || 'Staff'))
                                    : 'Management'
                                  const tone = isStaff ? 'bg-[#91A92A]' : 'bg-[#478F8C]'
                                  return (
                                    <div key={response.id} className="flex items-start gap-3">
                                      <span
                                        className={`mt-1.5 h-4 w-4 shrink-0 rounded-full ${tone}`}
                                        aria-hidden="true"
                                      />
                                      <div className={`min-w-0 flex-1 rounded-[20px] px-4 py-2 text-white sm:px-5 ${tone}`}>
                                        <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] font-semibold text-white/85">
                                          <span>{name}</span>
                                          <span className="font-normal text-white/75">{formatStamp(response.created_at)}</span>
                                        </p>
                                        <p className="mt-0.5 whitespace-pre-wrap break-words text-[12.5px] leading-snug [overflow-wrap:anywhere]">
                                          {response.response_text}
                                        </p>
                                      </div>
                                    </div>
                                  )
                                })
                              )}
                            </div>

                            {isClosed ? (
                              <p className="mt-3 flex h-[38px] shrink-0 items-center rounded-full bg-[#DADADA] px-5 text-[12px] font-medium text-[#666666]">
                                This conversation is closed and read-only.
                              </p>
                            ) : (
                              <div className="mt-3 flex shrink-0 items-stretch gap-3">
                                <textarea
                                  id="recipient-modal-response"
                                  value={responseText}
                                  onChange={(e) => setResponseText(e.target.value)}
                                  rows={1}
                                  placeholder="Write your response..."
                                  aria-label="Write a response to the staff member"
                                  className="chat-scroll h-[38px] min-h-[38px] flex-1 resize-none overflow-y-auto rounded-[19px] border-0 bg-[#DADADA] px-5 py-2.5 text-[12.5px] leading-snug text-[#1F1F1F] placeholder:text-[#777777] focus:outline-none focus:ring-2 focus:ring-[#59B5E9]"
                                />
                                <button
                                  type="button"
                                  onClick={() => void submitResponse('')}
                                  disabled={updating || !responseText.trim()}
                                  aria-busy={updating}
                                  className={`inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-[19px] bg-[#59B5E9] px-7 text-[13px] font-medium text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                                >
                                  {updating ? <span className="spinner" aria-hidden="true" /> : 'Send'}
                                </button>
                              </div>
                            )}
                        </section>

                        <div className="flex min-h-0 flex-col bg-[#478F8C] pl-1.5 pt-1.5 lg:pl-2 lg:pt-2">
                          <section className="flex min-h-0 w-full flex-col items-center overflow-y-auto rounded-[16px] bg-white px-4 py-4 sm:px-5 sm:py-5 lg:h-full">
                            <h3 className="shrink-0 text-center text-[20px] font-extrabold uppercase leading-none tracking-[0.02em] text-[#478F8C] sm:text-[23px]">
                              Action
                            </h3>

                            <div className="mt-4 w-full max-w-[200px] shrink-0 sm:mt-5">
                              <label htmlFor="recipient-modal-assignee" className="sr-only">Assign your assistant</label>
                              <div className="relative">
                                <select
                                  id="recipient-modal-assignee"
                                  value={pendingAssignee}
                                  onChange={(e) => setPendingAssignee(e.target.value)}
                                  disabled={updating || !canChangeAssignee}
                                  className="h-[32px] w-full appearance-none rounded-[10px] border border-[#478F8C] bg-[#478F8C] pl-3 pr-9 text-[12px] font-medium text-white outline-none transition focus:ring-2 focus:ring-[#59B5E9] disabled:cursor-not-allowed disabled:opacity-70"
                                >
                                  <option value="">Assign your assistant</option>
                                  {assigneeOptionsFor(s.assigned_to).map(admin => (
                                    <option key={admin.user_id} value={admin.user_id}>
                                      {admin.display_name || admin.user_id.slice(0, 8)}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-white" aria-hidden="true" />
                              </div>
                              {!canChangeAssignee && (
                                  <p className="mt-1 max-w-[200px] text-center text-[9.5px] leading-snug text-[#8A8A8A]">
                                  Assistant assignment requires permission from an admin.
                                </p>
                              )}
                            </div>

                            {isClosed ? (
                              <button
                                type="button"
                                onClick={() => void reopenSuggestion()}
                                disabled={updating}
                                className={`mt-5 inline-flex h-[34px] w-full max-w-[165px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-[#59B5E9] text-[13px] font-medium text-white transition hover:brightness-95 disabled:opacity-50 ${FOCUS_RING}`}
                              >
                                {updating ? 'Reopening...' : 'Reopen Suggestion'}
                              </button>
                            ) : (
                              <>
                                <p className="mt-4 shrink-0 text-center text-[14px] font-normal text-[#252525] sm:mt-5">Status</p>
                                <div className="mt-2 grid w-full max-w-[310px] shrink-0 grid-cols-2 gap-x-4 gap-y-2.5">
                                  {recipientStatusOptions.map(option => (
                                    <button
                                      key={option.value}
                                      type="button"
                                      onClick={() => setPendingStatus(option.value)}
                                      onMouseEnter={() => setHoveredStatus(option.value)}
                                      onMouseLeave={() => setHoveredStatus('')}
                                      onFocus={() => setHoveredStatus(option.value)}
                                      onBlur={() => setHoveredStatus('')}
                                      disabled={updating}
                                      aria-pressed={pendingStatus === option.value}
                                      className={`h-[30px] rounded-[8px] px-2 text-[11.5px] font-medium text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 sm:text-[12px] ${option.tone} ${pendingStatus === option.value ? 'ring-2 ring-[#478F8C] ring-offset-2 ring-offset-white' : ''} ${FOCUS_RING}`}
                                    >
                                      {option.label}
                                    </button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleConfirm()}
                                  disabled={updating || !canConfirm}
                                  className={`mt-3 inline-flex h-[32px] w-full max-w-[165px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] text-[13px] font-medium transition-colors disabled:cursor-not-allowed ${
                                    hoveredStatusTone
                                      ? `${hoveredStatusTone} text-white`
                                      : canConfirm
                                        ? `bg-[#59B5E9] text-white ${confirmHoverTone}`
                                        : pendingStatus
                                          ? `bg-[#E3E8EC] text-[#98A2A8] ${confirmHoverTone} hover:text-white`
                                          : 'bg-[#E3E8EC] text-[#98A2A8]'
                                  } ${FOCUS_RING}`}
                                >
                                  {updating ? 'Confirming...' : 'Confirm'}
                                </button>
                                {needsReason && (
                                  <p className="mt-2 max-w-[230px] text-center text-[10px] leading-snug text-[#8A8A8A]">
                                    Add an explanation in the response box before confirming this decision.
                                  </p>
                                )}
                              </>
                            )}
                          </section>
                        </div>
                        </div>
                      </div>
                    </div>
                  </div>
              )
            }
            return (
              <div
                className="modal-backdrop bg-[rgba(246,244,238,0.55)]"
                onClick={(event) => {
                  if (event.target === event.currentTarget) closeSuggestion()
                }}
              >
                <div
                  className="modal-panel detail-modal w-full max-w-[980px] !bg-[var(--surface)]"
                  style={{ height: 'min(94vh, 920px)', borderRadius: 28 }}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="suggestion-detail-title"
                >
                  <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-7">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#F1ECDF] text-[var(--primary)]">
                          <Lightbulb className="h-6 w-6" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 pt-0.5">
                          <p className="text-[12.5px] font-semibold text-[var(--primary)]">
                            Suggestion Review <span className="font-normal text-[var(--text-muted)]">• {s.reference_number}</span>
                          </p>
                          <h2 id="suggestion-detail-title" className="mt-0.5 break-words text-[22px] font-bold leading-tight tracking-tight text-[var(--text-primary)] [overflow-wrap:anywhere]">
                            {s.title}
                          </h2>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold ${statusPillTone}`}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                          {STATUS_LABELS[s.status]}
                        </span>
                        <button
                          type="button"
                          onClick={closeSuggestion}
                          aria-label="Close suggestion details"
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] zoom-hover hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
                        >
                          <X className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-1 py-4 sm:grid-cols-[1fr_1fr_1.45fr_1fr] sm:divide-x sm:divide-[var(--border-subtle)]">
                      <div className="flex items-start gap-2.5 px-4">
                        <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-[var(--text-muted)]">Submitted by</p>
                          <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                            {s.anonymous ? 'Anonymous' : (s.submitter_name || 'Named staff')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5 px-4">
                        <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-[var(--text-muted)]">Submitted on</p>
                          <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">{formatDate(s.created_at)}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5 px-4">
                        <LayoutGrid className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-[var(--text-muted)]">Category</p>
                          <p className="whitespace-nowrap text-[13px] font-semibold text-[var(--text-primary)]">{categoryLabels[s.category] || 'Other'}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2.5 px-4">
                        <Star className={`mt-0.5 h-4 w-4 shrink-0 ${s.priority ? 'fill-[var(--gold)] text-[var(--gold)]' : 'text-[var(--text-muted)]'}`} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] text-[var(--text-muted)]">Priority</p>
                          <span
                            className={`mt-0.5 inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${s.priority ? 'bg-[var(--gold-soft)] text-[var(--gold-ink)]' : 'bg-[var(--surface-muted)] text-[var(--text-secondary)]'}`}
                          >
                            {s.priority ? 'High' : 'Normal'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--text-primary)]">
                          <FileText className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                          Full Suggestion Description
                        </h3>
                      </div>
                      <div
                        id={`desc-content-${s.id}`}
                        className={`rounded-2xl bg-[var(--surface-muted)] px-4 py-3.5 ${descExpanded && isHugeDesc ? 'chat-scroll max-h-[40vh] overflow-y-auto' : ''}`}
                      >
                        <p
                          className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]"
                          style={isLongDesc && !descExpanded ? { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}
                        >
                          {desc || 'No description provided.'}
                        </p>
                        {isLongDesc && (
                          <div className="mt-2 flex justify-end">
                            <button
                              ref={descExpanded ? descCloseRef : descToggleRef}
                              type="button"
                              aria-expanded={descExpanded}
                              aria-controls={`desc-content-${s.id}`}
                              onClick={() => { if (descExpanded) closeDesc(); else setDescExpanded(true) }}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 text-[11.5px] font-semibold text-[var(--primary)] transition-colors hover:underline ${FOCUS_RING}`}
                            >
                              {descExpanded ? 'Show less' : 'Read more'}
                              {descExpanded ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                            </button>
                          </div>
                        )}
                      </div>
                      {s.resolution_summary && (
                        <div className="mt-2 rounded-2xl border border-[var(--border-subtle)] px-4 py-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Resolution summary</p>
                          <p className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">{s.resolution_summary}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
                      <div className="min-w-0 space-y-5">
                        <div>
                          <div className="mb-2 flex items-center justify-between gap-3">
                            <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--text-primary)]">
                              <MessageSquare className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                              Conversation History
                            </h3>
                            {responses.length > 3 && (
                              <button
                                type="button"
                                onClick={() => setConversationExpanded((value) => !value)}
                                aria-expanded={conversationExpanded}
                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-light)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold text-[var(--text-secondary)] zoom-hover hover:bg-[var(--surface-muted)] ${FOCUS_RING}`}
                              >
                                {conversationExpanded ? 'Show recent' : 'View all'}
                                <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          {renderConversationList(s)}
                        </div>

                        <div>
                          <h3 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--text-primary)]">
                            <Pencil className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                            Your Response
                          </h3>
                          {isClosed ? (
                            <p className="rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-[11.5px] text-[var(--text-secondary)]">
                              This conversation is closed and read-only.
                            </p>
                          ) : (
                            renderComposer('modal')
                          )}
                        </div>
                      </div>

                      <section className="min-w-0 self-start rounded-2xl border border-[var(--border-light)] bg-[var(--surface)] px-4 py-3.5 shadow-[var(--shadow-soft)]">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <h3 className="text-[12.5px] font-bold text-[var(--text-primary)]">Management Actions</h3>
                        </div>
                        <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">Changes are saved through the existing workflow.</p>

                        <div className="mt-3 space-y-2.5">
                          <div>
                            <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">Routed to</p>
                            <p className="mt-1 text-[12px] text-[var(--text-primary)]">{getDirectedNames(s.directed_to)}</p>
                          </div>
                          <div>
                            <label htmlFor="modal-assignee" className="text-[10.5px] font-semibold text-[var(--text-secondary)]">Assigned to</label>
                            <select
                              id="modal-assignee"
                              value={s.assigned_to || ''}
                              onChange={(e) => void updateSuggestion(s.id, { assigned_to: e.target.value || null }, e.target.value ? 'Suggestion reassigned.' : 'Assignment cleared.')}
                              disabled={updating || !canChangeAssignee}
                              className="mt-1 w-full rounded-lg border border-[var(--border-light)] bg-[var(--surface-muted)] px-2.5 py-2 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent-border)] focus:bg-[var(--surface)] focus:outline-none disabled:opacity-60"
                            >
                              <option value="">Unassigned</option>
                              {assigneeOptionsFor(s.assigned_to).map(admin => (
                                <option key={admin.user_id} value={admin.user_id}>
                                  {admin.display_name || admin.user_id.slice(0, 8)}{admin.role === 'assistant' ? ' (Assistant)' : admin.role === 'superadmin' ? ' ?' : ''}
                                </option>
                              ))}
                            </select>
                            {!canChangeAssignee && (
                              <p className="mt-1 text-[10px] text-[var(--text-muted)]">Ask an admin/superadmin to allow assistant assignment for your recipient account.</p>
                            )}
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">Mark this as a priority</p>
                              <button
                                type="button"
                                onClick={() => {
                                  if (updating) return
                                  const next = !s.priority
                                  void updateSuggestion(s.id, { priority: next }, next ? 'Marked as high priority.' : 'Priority flag removed.')
                                }}
                                disabled={updating}
                                aria-pressed={s.priority}
                                aria-label={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                                title={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border zoom-hover disabled:opacity-60 ${s.priority ? 'border-[var(--gold)] bg-[var(--gold-soft)] text-[var(--gold-ink)]' : 'border-[var(--border-light)] bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--gold-ink)]'} ${FOCUS_RING}`}
                              >
                                <Star className={`h-5 w-5 ${s.priority ? 'fill-current' : ''}`} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
                          <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Decision / Status</p>
                          {renderStatusControls()}
                        </div>
                      </section>
                    </div>
                  </div>
                </div>
              </div>
            )
          })()}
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
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] zoom-hover hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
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

          </>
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
                      {hasAdminAccess ? 'Manage Team' : 'My Assistants'}
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)]">
                      {hasAdminAccess
                        ? 'Create recipient and assistant accounts. Only superadmins can create admins.'
                        : 'Create and manage assistants assigned to your recipient account.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeAdmins}
                    aria-label="Close manage admins"
                    title="Close manage admins"
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] zoom-hover hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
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
                        <h3 className="section-title">{hasAdminAccess ? 'Create team account' : 'Create assistant'}</h3>
                        <p className="page-subtitle">
                          {hasAdminAccess
                            ? 'Admins can create recipients/assistants. Only superadmins can create admins.'
                            : 'The new assistant will be assigned to your recipient account.'}
                        </p>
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
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="admin-password" className="form-label">Temporary password</label>
                        <div className="relative">
                          <input id="admin-password" type={showAdminPassword ? 'text' : 'password'} placeholder="Temporary password (min 6 characters)" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} className="form-input pr-10" />
                          <button type="button" onClick={() => setShowAdminPassword(v => !v)} aria-label={showAdminPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[color:var(--text-secondary)] transition hover:text-[color:var(--text-primary)]">
                            {showAdminPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="admin-role-create" className="form-label">Role</label>
                        <select id="admin-role-create" value={adminForm.role} onChange={(e) => setAdminForm({ ...adminForm, role: e.target.value, recipientId: e.target.value === 'assistant' && role === 'recipient' ? (user?.id || '') : adminForm.recipientId })} className="form-input">
                          {hasAdminAccess && <option value="recipient">Recipient</option>}
                          {canCreateAdmins && <option value="admin">Admin</option>}
                          <option value="assistant">Assistant</option>
                        </select>
                      </div>
                    </div>
                    {adminForm.role === 'assistant' && role !== 'recipient' && (
                      <div>
                        <label htmlFor="admin-assistant-recipient" className="form-label">Belongs to recipient</label>
                        <select id="admin-assistant-recipient" value={adminForm.recipientId} onChange={(e) => setAdminForm({ ...adminForm, recipientId: e.target.value })} className="form-input">
                          <option value="">Select a recipient</option>
                          {recipients.map(recipient => (
                            <option key={recipient.user_id} value={recipient.user_id}>{recipient.display_name || 'Unnamed recipient'}{recipient.role === 'superadmin' ? ' (Superadmin)' : recipient.role === 'admin' ? ' (Admin)' : ''}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {adminForm.role === 'assistant' && role === 'recipient' && (
                      <p className="text-[12px] text-[var(--text-secondary)]">This assistant will be created under your recipient account.</p>
                    )}
                    {adminForm.role === 'recipient' && (
                      <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
                        <input type="checkbox" checked={adminForm.canAssign} onChange={(e) => setAdminForm({ ...adminForm, canAssign: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                        <span>Allow this recipient to assign their own assistants.</span>
                      </label>
                    )}
                    <button type="submit" disabled={adminSaving} className="btn btn-primary">
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      {adminSaving ? 'Creating...' : 'Create Account'}
                    </button>
                  </form>

                  {editingAdmin && (
                    <form onSubmit={saveAdminChanges} className="neu-inset-sm p-3 sm:p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="section-title text-[var(--accent-ink)]">
                          Edit {editingAdmin.display_name || 'team member'}
                        </h3>
                        <button type="button" onClick={() => setEditingAdmin(null)} className={`btn btn-ghost text-xs ${FOCUS_RING}`}>Cancel</button>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="edit-admin-name" className="form-label">Full name</label>
                          <input id="edit-admin-name" type="text" placeholder="Full name" value={adminEditForm.displayName} onChange={(e) => setAdminEditForm({ ...adminEditForm, displayName: e.target.value })} className="form-input" />
                        </div>
                        {editingAdmin.role !== 'assistant' ? (
                          <div>
                            <label htmlFor="edit-admin-role" className="form-label">Role</label>
                            <select id="edit-admin-role" value={adminEditForm.role} onChange={(e) => setAdminEditForm({ ...adminEditForm, role: e.target.value })} disabled={editingAdmin.user_id === user?.id || role !== 'superadmin'} className="form-input py-1.5 text-xs disabled:bg-[var(--surface-muted)]">
                              <option value="recipient">Recipient</option>
                              <option value="admin">Admin</option>
                              <option value="superadmin">Superadmin</option>
                            </select>
                            {editingAdmin.user_id === user?.id && <p className="mt-1 text-[11px] text-[var(--text-secondary)]">You cannot change your own role.</p>}
                          </div>
                        ) : (
                          <div>
                            <label className="form-label">Assigned recipient</label>
                            <p className="form-input flex items-center bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                              {recipients.find(recipient => recipient.user_id === adminEditForm.recipientId)?.display_name
                                || (adminEditForm.recipientId === user?.id ? 'Your account' : 'Assigned recipient')}
                            </p>
                            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">Assistant allocation cannot be changed here.</p>
                          </div>
                        )}
                      </div>
                      {editingAdmin.role !== 'assistant' && adminEditForm.role === 'recipient' && hasAdminAccess && (
                        <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-light)] bg-[var(--surface-muted)] px-3.5 py-2.5 text-[12px] text-[var(--text-secondary)]">
                          <input type="checkbox" checked={adminEditForm.canAssign} onChange={(e) => setAdminEditForm({ ...adminEditForm, canAssign: e.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]" />
                          <span>Allow this recipient to assign their own assistants.</span>
                        </label>
                      )}
                      <div>
                        <label htmlFor="edit-admin-password" className="form-label">New password</label>
                        <div className="relative">
                          <input id="edit-admin-password" type={showAdminEditPassword ? 'text' : 'password'} placeholder="New password (leave blank to keep current)" value={adminEditForm.password} onChange={(e) => setAdminEditForm({ ...adminEditForm, password: e.target.value })} className="form-input pr-10" />
                          <button type="button" onClick={() => setShowAdminEditPassword(v => !v)} aria-label={showAdminEditPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[color:var(--text-secondary)] transition hover:text-[color:var(--text-primary)]">
                            {showAdminEditPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          </button>
                        </div>
                      </div>
                      <button type="submit" disabled={adminSaving} className="btn btn-primary">{adminSaving ? 'Saving...' : 'Save Changes'}</button>
                    </form>
                  )}

                  <div className="min-w-0">
                    <div className="mb-2 flex items-center gap-2.5">
                      <span className="neu-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--accent-ink)]">
                        <Users className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <h3 className="section-title">{hasAdminAccess ? 'Existing Team Accounts' : 'My Assistants'}</h3>
                    </div>
                    <div className="neu-panel min-w-0 overflow-hidden rounded-lg divide-y divide-[var(--border-light)]">
                      {visibleAccounts.length === 0 ? (
                        <p className="p-3 text-sm text-[var(--text-secondary)]">{hasAdminAccess ? 'No team accounts found.' : 'No assistants yet. Create one above.'}</p>
                      ) : hasAdminAccess ? (
                        visibleAccounts.map((admin) => {
                          const ownedAssistants = admins.filter(a => a.role === 'assistant' && a.recipient_id === admin.user_id)
                          const isOpen = expandedRecipientId === admin.user_id
                          return (
                            <div key={admin.user_id} className="flex flex-col gap-1 p-3">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-[var(--text-primary)]">{admin.display_name || 'Unnamed account'}</p>
                                  <p className="truncate font-mono text-xs text-[var(--text-muted)]">{admin.user_id}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className={`${admin.role === 'superadmin' ? 'neu-badge neu-badge--accent' : 'neu-badge'}`}>{admin.role}</span>
                                  {ownedAssistants.length > 0 && (
                                    <span className="text-[11px] text-[var(--text-muted)]">{ownedAssistants.length} assistant{ownedAssistants.length === 1 ? '' : 's'}</span>
                                  )}
                                  {canEditTeamMember(admin) && (
                                    <button type="button" onClick={() => startEditAdmin(admin)} aria-label={`Edit ${admin.display_name || 'account'}`} title={`Edit ${admin.display_name || 'account'}`} className={`rounded-lg p-2 text-[var(--accent-ink)] transition hover:bg-[var(--primary-soft)] ${FOCUS_RING}`}>
                                      <Pencil className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  )}
                                  {canDeleteTeamMember(admin) && (
                                    <button type="button" onClick={() => deleteAdmin(admin)} disabled={adminSaving} aria-label={`Delete ${admin.display_name || 'admin'}`} title={`Delete ${admin.display_name || 'admin'}`} className={`rounded-lg p-2 text-[var(--danger-ink)] transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] disabled:opacity-50 ${FOCUS_RING}`}>
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>
                              {admin.role === 'recipient' && (
                                <button type="button" onClick={() => setExpandedRecipientId(isOpen ? '' : admin.user_id)} className={`self-start rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--primary)] hover:bg-[var(--primary-soft)] ${FOCUS_RING}`}>
                                  {isOpen ? 'Hide assistants' : `View assistants (${ownedAssistants.length})`}
                                </button>
                              )}
                              {isOpen && (
                                <div className="mt-1 space-y-1 rounded-lg bg-[var(--surface-muted)] p-2">
                                  {ownedAssistants.length === 0 ? (
                                    <p className="text-xs text-[var(--text-secondary)]">No assistants for this recipient.</p>
                                  ) : ownedAssistants.map(asst => (
                                    <div key={asst.user_id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-3 py-2">
                                      <div className="min-w-0">
                                        <p className="truncate text-sm text-[var(--text-primary)]">{asst.display_name || 'Unnamed assistant'}</p>
                                        <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">{asst.user_id}</p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="neu-badge">assistant</span>
                                        {canEditTeamMember(asst) && <button type="button" onClick={() => startEditAdmin(asst)} aria-label={`Edit ${asst.display_name || 'assistant'}`} className={`rounded-lg p-2 text-[var(--accent-ink)] hover:bg-[var(--primary-soft)] ${FOCUS_RING}`}><Pencil className="h-4 w-4" aria-hidden="true" /></button>}
                                        {canDeleteTeamMember(asst) && <button type="button" onClick={() => deleteAdmin(asst)} disabled={adminSaving} aria-label={`Delete ${asst.display_name || 'assistant'}`} className={`rounded-lg p-2 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] disabled:opacity-50 ${FOCUS_RING}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )
                        })
                      ) : (
                        visibleAccounts.map(asst => (
                          <div key={asst.user_id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[var(--text-primary)]">{asst.display_name || 'Unnamed assistant'}</p>
                              <p className="truncate font-mono text-xs text-[var(--text-muted)]">{asst.user_id}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="neu-badge">assistant</span>
                              {canEditTeamMember(asst) && (
                                <button type="button" onClick={() => startEditAdmin(asst)} aria-label={`Edit ${asst.display_name || 'assistant'}`} className={`rounded-lg p-2 text-[var(--accent-ink)] hover:bg-[var(--primary-soft)] ${FOCUS_RING}`}><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                              )}
                              {canDeleteTeamMember(asst) && (
                                <button type="button" onClick={() => deleteAdmin(asst)} disabled={adminSaving} aria-label={`Delete ${asst.display_name || 'assistant'}`} className={`rounded-lg p-2 text-[var(--danger-ink)] hover:bg-[var(--danger-soft)] disabled:opacity-50 ${FOCUS_RING}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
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


