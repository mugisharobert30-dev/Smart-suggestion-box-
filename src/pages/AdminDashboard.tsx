import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  LogOut, Filter, Search, Download, MessageSquare,
  Clock, CheckCircle, AlertCircle, XCircle, Star,
  UserPlus, Users, Pencil, Trash2, ShieldCheck, Eye, EyeOff,
  ArrowLeft, Menu, X, UserRound,
  Activity, Moon, Sun, Tag,
  ChevronDown, LayoutGrid,
  Monitor, Building2, BarChart3, MessagesSquare, MoreHorizontal, List,
  Check, Send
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

const ACTION_STATUS_OPTIONS: Array<{ value: SuggestionStatus; label: string; color: string }> = [
  { value: 'under_review', label: 'Under review', color: '#ED8F24' },
  { value: 'in_progress', label: 'In progress', color: '#1A90DA' },
  { value: 'accepted', label: 'Accepted', color: '#17EE86' },
  { value: 'rejected', label: 'Rejected', color: '#DA2424' }
]

const REVIEW_STATUS_LABELS: Record<SuggestionStatus, string> = {
  submitted: 'Submitted',
  under_review: 'Under review',
  in_progress: 'In progress',
  accepted: 'Accepted',
  rejected: 'Rejected'
}

const RECENT_CHAT_COUNT = 2

function formatReviewTimestamp(value: string) {
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).replace(/\s(?=[AP]M$)/, '')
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
  const [showAllChat, setShowAllChat] = useState(false)
  const [assignMenuOpen, setAssignMenuOpen] = useState(false)
  const [assignActiveIndex, setAssignActiveIndex] = useState(-1)
  const assignDropdownRef = useRef<HTMLDivElement>(null)
  const assignTriggerRef = useRef<HTMLButtonElement>(null)
  const assignOptionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const assignMenuOpenRef = useRef(false)
  const [responseText, setResponseText] = useState('')
  const [pendingStatus, setPendingStatus] = useState<SuggestionStatus | ''>('')
  const [pendingAssignee, setPendingAssignee] = useState('')
  const [responses, setResponses] = useState<Response[]>([])
  const [responsesLoading, setResponsesLoading] = useState(false)
  const [updating, setUpdating] = useState(false)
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
  const detailDialogRef = useRef<HTMLDivElement>(null)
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

  const closeAssignMenu = useCallback((restoreFocus = false) => {
    assignMenuOpenRef.current = false
    setAssignMenuOpen(false)
    setAssignActiveIndex(-1)
    if (restoreFocus) requestAnimationFrame(() => assignTriggerRef.current?.focus())
  }, [])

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
    setPendingAssignee(selectedSuggestion?.assigned_to || '')
  }, [selectedSuggestion?.id, selectedSuggestion?.assigned_to])

  useEffect(() => {
    if (!assignMenuOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (assignDropdownRef.current && !assignDropdownRef.current.contains(event.target as Node)) {
        closeAssignMenu()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [assignMenuOpen, closeAssignMenu])

  useEffect(() => {
    if (!assignMenuOpen || assignActiveIndex < 0) return
    assignOptionRefs.current[assignActiveIndex]?.focus({ preventScroll: true })
  }, [assignMenuOpen, assignActiveIndex])

  useEffect(() => {
    if (!showDetailModal) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const bodyOverflow = document.body.style.overflow
    const htmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    const getFocusable = () =>
      Array.from(
        detailDialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        ) || []
      )

    requestAnimationFrame(() => getFocusable()[0]?.focus())

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (assignMenuOpenRef.current) {
          closeAssignMenu(true)
          return
        }
        setSelectedSuggestion(null)
        setResponseText('')
        setPendingStatus('')
        setPendingAssignee('')
        setShowDetailModal(false)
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

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = bodyOverflow
      document.documentElement.style.overflow = htmlOverflow
      previouslyFocused?.focus()
    }
  }, [showDetailModal, closeAssignMenu])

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
  ): Promise<boolean> => {
    setUpdating(true)
    try {
      const hasPriority = Object.prototype.hasOwnProperty.call(updates, 'priority')
      const hasAssignment = Object.prototype.hasOwnProperty.call(updates, 'assigned_to')
      const priority = hasPriority ? updates.priority ?? null : null
      const assignedTo = hasAssignment ? updates.assigned_to ?? null : null
      const clearingAssignment = hasAssignment && !assignedTo
      const { error: rpcError } = await supabase.rpc('management_update_suggestion', {
        p_suggestion_id: suggestionId,
        p_priority: priority,
        p_assigned_to: assignedTo,
        p_clear_assignment: clearingAssignment
      })

      let updateError = rpcError
      if (updateError && clearingAssignment) {
        const { error: clearError } = await supabase
          .from('suggestions')
          .update({ assigned_to: null, assigned_at: null, assigned_by: null })
          .eq('id', suggestionId)
        if (!clearError) updateError = null
      }
      if (updateError && !clearingAssignment) {
        const { error: legacyError } = await supabase.rpc('management_update_suggestion', {
          p_suggestion_id: suggestionId,
          p_status: null,
          p_priority: priority,
          p_assigned_to: assignedTo
        })
        if (!legacyError) updateError = null
        else if (hasPriority && !hasAssignment) {
          const { error: directError } = await supabase
            .from('suggestions')
            .update({ priority })
            .eq('id', suggestionId)
          if (!directError) updateError = null
          else updateError = directError
        }
      }

      if (updateError) throw updateError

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
    setPendingAssignee(suggestion.assigned_to || '')
    setPendingStatus('')
    setResponseText('')
    setShowAllChat(false)
    closeAssignMenu()
    setShowDetailModal(true)
  }

  const closeSuggestion = () => {
    setSelectedSuggestion(null)
    setResponseText('')
    setPendingStatus('')
    setPendingAssignee('')
    setShowAllChat(false)
    closeAssignMenu()
    setShowDetailModal(false)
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
      setPendingStatus('')
      setResponseText('')
      setShowAllChat(false)
      closeAssignMenu()
      setShowDetailModal(true)
    }

    void openFromLink()
    return () => {
      active = false
    }
  }, [requestedReference, user, setSearchParams, showToast, closeAssignMenu])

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

  const confirmActions = async () => {
    if (!selectedSuggestion || updating) return

    const assignmentChanged = pendingAssignee !== (selectedSuggestion.assigned_to || '')
    if (!assignmentChanged && !pendingStatus) return

    const isDecision = pendingStatus === 'accepted' || pendingStatus === 'rejected'
    if (isDecision && !responseText.trim()) {
      showToast('Add an explanation before accepting or rejecting.', 'error')
      return
    }

    if (assignmentChanged) {
      if (!canChangeAssignee) {
        showToast('Ask an admin/superadmin to allow assistant assignment for your recipient account.', 'error')
        return
      }
      const saved = await updateSuggestion(
        selectedSuggestion.id,
        { assigned_to: pendingAssignee || null },
        pendingAssignee ? 'Suggestion reassigned.' : 'Assignment cleared.'
      )
      if (!saved) return
    }

    if (pendingStatus) {
      await submitResponse(pendingStatus)
    }
  }

  const renderComposer = (idPrefix: string) => (
    <div className="rv-composer">
      <label htmlFor={`management-reply-${idPrefix}`} className="sr-only">
        Write a response to the staff member
      </label>
      <textarea
        id={`management-reply-${idPrefix}`}
        value={responseText}
        onChange={(e) => setResponseText(e.target.value)}
        rows={1}
        placeholder="Write a response..."
        className="rv-composer-input chat-scroll"
        aria-label="Write a response to the staff member"
      />
      <button
        type="button"
        onClick={() => submitResponse('')}
        disabled={updating || !responseText.trim()}
        aria-busy={updating}
        className={`rv-send-btn zoom-hover ${FOCUS_RING}`}
      >
        {updating ? (
          <span className="spinner" aria-hidden="true" />
        ) : (
          <>
            <Send className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden="true" />
            Send
          </>
        )}
      </button>
    </div>
  )

  const renderConversationList = (suggestion: Suggestion) => {
    const formatStamp = (value: string) =>
      new Date(value)
        .toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        })
        .replace(/\b(am|pm)\b/i, match => match.toUpperCase())
    if (responsesLoading) {
      return (
        <div className="rv-conversation-state">
          <span className="spinner" aria-hidden="true" />
          Loading conversation...
        </div>
      )
    }
    if (responses.length === 0) {
      return (
        <div className="rv-conversation-state">
          No replies yet. Management will review this soon.
        </div>
      )
    }
    const visibleResponses = showAllChat ? responses : responses.slice(-RECENT_CHAT_COUNT)
    return (
      <div className="rv-conversation-scroll chat-scroll">
        <div className="rv-chat-timeline" role="list" aria-label="Conversation messages">
          {visibleResponses.map((response) => {
            const isStaff = response.author_role === 'staff' || (!response.author_role && !response.admin_id)
            const name = isStaff
              ? (suggestion.anonymous ? 'Anonymous' : (suggestion.submitter_name || 'Staff'))
              : 'Management'
            const palette = isStaff
              ? { accent: '#F29C22', avatar: '#F29C22', card: '#FDEFDF', border: '#F4DFC8', name: '#242424' }
              : { accent: '#2A7B5E', avatar: '#226042', card: '#E8EEE5', border: '#D8E4D8', name: '#1D6A4B' }
            const stamp = formatStamp(response.created_at)
            const metaLabel = `${name}, ${stamp}`
            return (
              <div
                key={response.id}
                className={`rv-chat-item ${isStaff ? 'rv-chat-item--staff' : 'rv-chat-item--management'}`}
                role="listitem"
                aria-label={metaLabel}
              >
                <div className="rv-chat-rail" aria-hidden="true">
                  <span className="rv-chat-dot" style={{ borderColor: palette.accent }} />
                </div>
                <span className="rv-chat-avatar" style={{ backgroundColor: palette.avatar }} aria-hidden="true">
                  <UserRound className="h-6 w-6" strokeWidth={2.25} />
                </span>
                <div className="rv-chat-card" style={{ backgroundColor: palette.card, borderColor: palette.border }}>
                  <div className="rv-chat-card-head">
                    <p className="rv-chat-card-meta">
                      <strong className="rv-chat-card-name" style={{ color: palette.name }}>{name}</strong>
                      <span aria-hidden="true">·</span>
                      <time dateTime={response.created_at}>{stamp}</time>
                    </p>
                    <MoreHorizontal className="rv-chat-more" aria-hidden="true" />
                  </div>
                  <p className="rv-chat-card-text">{response.response_text}</p>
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
            const isClosed = Boolean(s.closed_at)
            const assignmentChanged = pendingAssignee !== (s.assigned_to || '')
            const isDecision = pendingStatus === 'accepted' || pendingStatus === 'rejected'
            const needsReason = isDecision && !responseText.trim()
            const canConfirm = !updating && (assignmentChanged || Boolean(pendingStatus)) && !needsReason
            const assigneeOptions = assigneeOptionsFor(s.assigned_to)
            const assignMenuOptions = [
              { id: '', name: 'Unassigned', detail: 'No assistant assigned' },
              ...assigneeOptions.map(admin => ({
                id: admin.user_id,
                name: admin.display_name || admin.user_id.slice(0, 8),
                detail: admin.role === 'assistant' ? 'Assistant' : admin.role === 'superadmin' ? 'Superadmin' : 'Team member'
              }))
            ]
            const selectedAssignee = assigneeOptions.find(admin => admin.user_id === pendingAssignee)
            const assignLabel = selectedAssignee
              ? selectedAssignee.display_name || selectedAssignee.user_id.slice(0, 8)
              : 'Assign your assistant'
            const getAssigneeInitials = (name: string, id: string) => {
              const parts = name.trim().split(/\s+/).filter(Boolean)
              if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
              return (parts[0]?.slice(0, 2) || id.slice(0, 2)).toUpperCase()
            }
            const openAssignMenu = (preferLast = false) => {
              const selectedIndex = assignMenuOptions.findIndex(option => option.id === pendingAssignee)
              const initialIndex = selectedIndex >= 0 ? selectedIndex : 0
              assignOptionRefs.current = []
              assignMenuOpenRef.current = true
              setAssignActiveIndex(preferLast ? assignMenuOptions.length - 1 : initialIndex)
              setAssignMenuOpen(true)
            }
            const selectAssignee = (id: string) => {
              setPendingAssignee(id)
              closeAssignMenu(true)
            }
            const handleAssignMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                closeAssignMenu(true)
                return
              }
              if (event.key === 'Tab') {
                event.preventDefault()
                closeAssignMenu(true)
                return
              }
              if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
              event.preventDefault()
              const lastIndex = assignMenuOptions.length - 1
              let nextIndex = assignActiveIndex
              if (event.key === 'ArrowDown') nextIndex = assignActiveIndex >= lastIndex ? 0 : assignActiveIndex + 1
              if (event.key === 'ArrowUp') nextIndex = assignActiveIndex <= 0 ? lastIndex : assignActiveIndex - 1
              if (event.key === 'Home') nextIndex = 0
              if (event.key === 'End') nextIndex = lastIndex
              setAssignActiveIndex(nextIndex)
            }
            const renderStatusButton = (option: (typeof ACTION_STATUS_OPTIONS)[number]) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setPendingStatus(option.value)}
                disabled={updating}
                aria-pressed={pendingStatus === option.value}
                className={`rv-status-btn rv-status-btn--${option.value} zoom-hover ${pendingStatus === option.value ? 'is-selected' : ''} ${FOCUS_RING}`}
                style={{ backgroundColor: option.color }}
              >
                {option.label}
              </button>
            )
            return (
              <div
                className="review-modal-backdrop"
                onClick={(event) => {
                  if (event.target === event.currentTarget) closeSuggestion()
                }}
              >
                <div
                  ref={detailDialogRef}
                  className="popup-wrapper"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="suggestion-detail-title"
                >
                  <button
                    type="button"
                    onClick={closeSuggestion}
                    aria-label="Close suggestion review"
                    title="Close suggestion review"
                    className={`rv-close-btn zoom-hover ${FOCUS_RING}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="main-panel">
                    <header className="review-header-card">
                      <h2 id="suggestion-detail-title" className="rv-title" title={s.title}>{s.title}</h2>
                      <span className="rv-status-text">{REVIEW_STATUS_LABELS[s.status]}</span>
                      <p className="rv-reference">{s.reference_number}</p>
                      <p className="rv-meta">
                        <span>Submitted by {s.anonymous ? 'Anonymous' : (s.submitter_name || 'Named staff')}</span>
                        <span>{formatReviewTimestamp(s.created_at)}</span>
                        <span>{categoryLabels[s.category] || 'Other'}</span>
                        <span>Routed to {getDirectedNames(s.directed_to)}</span>
                      </p>
                    </header>

                    <section className="review-content-panel">
                      <button
                        type="button"
                        onClick={() => {
                          if (updating) return
                          const previous = s.priority
                          const next = !previous
                          setSelectedSuggestion(current => current && current.id === s.id ? { ...current, priority: next } : current)
                          setSuggestions(current => current.map(item => item.id === s.id ? { ...item, priority: next } : item))
                          void updateSuggestion(s.id, { priority: next }, next ? 'Marked as high priority.' : 'Priority flag removed.').then(saved => {
                            if (saved) return
                            setSelectedSuggestion(current => current && current.id === s.id ? { ...current, priority: previous } : current)
                            setSuggestions(current => current.map(item => item.id === s.id ? { ...item, priority: previous } : item))
                          })
                        }}
                        disabled={updating}
                        aria-busy={updating}
                        aria-pressed={s.priority}
                        aria-label={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                        title={s.priority ? 'Remove high priority' : 'Mark as high priority'}
                        className={`rv-star-btn zoom-hover ${s.priority ? 'is-active' : ''} ${FOCUS_RING}`}
                      >
                        <Star className="h-[30px] w-[30px] fill-current" aria-hidden="true" />
                      </button>

                      <div className="rv-description-block">
                        <h3 id="suggestion-description-heading" className="rv-section-heading">
                          Full Suggestion Description
                        </h3>
                        <div className="rv-description-scroll chat-scroll">
                          <p className="rv-description-text">{desc || 'No description provided.'}</p>
                          {s.resolution_summary && (
                            <div className="rv-resolution">
                              <p className="rv-resolution-label">Resolution summary</p>
                              <p className="rv-resolution-text">{s.resolution_summary}</p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="rv-conversation-block">
                        <div className="rv-chat-header">
                          <h3 id="suggestion-conversation-heading" className="rv-chat-title">
                            <MessagesSquare className="rv-chat-title-icon" strokeWidth={2.2} aria-hidden="true" />
                            Conversation History
                          </h3>
                          {!responsesLoading && responses.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowAllChat(value => !value)}
                              aria-pressed={showAllChat}
                              aria-label={showAllChat ? 'Show only recent conversation messages' : 'View all conversation messages'}
                              title={showAllChat ? 'Show only recent messages' : 'View all messages'}
                              className={`rv-chat-view-btn ${FOCUS_RING}`}
                            >
                              {showAllChat ? 'Show recent' : 'View all'}
                              <List className="h-[17px] w-[17px]" strokeWidth={2.4} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {renderConversationList(s)}
                      </div>

                      <footer className="rv-composer-row">
                        {isClosed ? (
                          <p className="rv-closed-note">This conversation is closed and read-only.</p>
                        ) : (
                          renderComposer('modal')
                        )}
                      </footer>
                    </section>
                  </div>

                  <aside className="action-panel" aria-label="Suggestion actions">
                    <p className="rv-action-heading">ACTION</p>

                    <div className="rv-assign" ref={assignDropdownRef}>
                      <button
                        ref={assignTriggerRef}
                        type="button"
                        id="modal-assignee"
                        aria-haspopup="listbox"
                        aria-expanded={assignMenuOpen}
                        aria-controls={assignMenuOpen ? 'modal-assignee-menu' : undefined}
                        disabled={updating || !canChangeAssignee}
                        title={!canChangeAssignee ? 'Ask an admin/superadmin to allow assistant assignment for your recipient account.' : undefined}
                        onClick={() => {
                          if (assignMenuOpen) {
                            closeAssignMenu(true)
                          } else {
                            openAssignMenu()
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault()
                            if (!assignMenuOpen) openAssignMenu(event.key === 'ArrowUp')
                          }
                        }}
                        className={`rv-assign-trigger ${assignMenuOpen ? 'is-open' : ''} ${FOCUS_RING}`}
                      >
                        <span className="rv-assign-icon" aria-hidden="true">
                          <UserPlus className="h-[16px] w-[16px]" strokeWidth={2.2} />
                        </span>
                        <span className="rv-assign-copy">
                          <span className="rv-assign-caption">Assistant assignment</span>
                          <span className={`rv-assign-value ${selectedAssignee ? '' : 'is-placeholder'}`}>
                            {assignLabel}
                          </span>
                        </span>
                        <span className="rv-assign-chevron" aria-hidden="true">
                          <ChevronDown />
                        </span>
                      </button>

                      {assignMenuOpen && (
                        <div
                          id="modal-assignee-menu"
                          role="listbox"
                          aria-label="Assign your assistant"
                          className="rv-assign-menu"
                          onKeyDown={handleAssignMenuKeyDown}
                        >
                          {assignMenuOptions.map((option, index) => {
                            const isSelected = pendingAssignee === option.id
                            return (
                              <button
                                key={option.id || 'unassigned'}
                                ref={element => {
                                  assignOptionRefs.current[index] = element
                                }}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                tabIndex={assignActiveIndex === index ? 0 : -1}
                                onMouseEnter={() => setAssignActiveIndex(index)}
                                onClick={() => selectAssignee(option.id)}
                                className={`rv-assign-option ${isSelected ? 'is-selected' : ''} ${assignActiveIndex === index ? 'is-active' : ''}`}
                              >
                                <span className="rv-assign-option-avatar" aria-hidden="true">
                                  {option.id ? getAssigneeInitials(option.name, option.id) : <UserRound className="h-[13px] w-[13px]" />}
                                </span>
                                <span className="rv-assign-option-copy">
                                  <span className="rv-assign-option-label">{option.name}</span>
                                  <span className="rv-assign-option-desc">{option.detail}</span>
                                </span>
                                {isSelected && <Check className="rv-assign-option-check" aria-hidden="true" />}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {isClosed ? (
                      <div className="rv-action-closed">
                        <p>This suggestion has been closed. Reopen it to continue the conversation or change its status.</p>
                        <button
                          type="button"
                          onClick={() => void reopenSuggestion()}
                          disabled={updating}
                          className={`rv-reopen-btn zoom-hover ${FOCUS_RING}`}
                        >
                          {updating ? 'Reopening...' : 'Reopen Suggestion'}
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="rv-status-label">Status</p>
                        <div className="rv-status-rows">
                          <div className="rv-status-row rv-status-row--top">
                            {ACTION_STATUS_OPTIONS.slice(0, 2).map(renderStatusButton)}
                          </div>
                          <div className="rv-status-row rv-status-row--bottom">
                            {ACTION_STATUS_OPTIONS.slice(2).map(renderStatusButton)}
                          </div>
                        </div>
                        {needsReason && (
                          <p className="rv-helper-note">
                            Add an explanation in the response box before confirming this decision.
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => void confirmActions()}
                          disabled={!canConfirm}
                          aria-busy={updating}
                          title={needsReason ? 'Add an explanation in the response box first.' : undefined}
                          className={`rv-confirm-btn zoom-hover ${FOCUS_RING}`}
                        >
                          {updating ? 'Confirming...' : 'Confirm'}
                        </button>
                      </>
                    )}
                  </aside>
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


