import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { isManagementRole } from '../utils/helpers'
import { ToastContext, type NotificationItem, type ToastTone } from './toast-context'

type Toast = {
  id: number
  message: string
  tone: ToastTone
}

const SEEN_SUGGESTIONS_KEY = 'ssb-seen-suggestion-ids'

function readSeenIds() {
  try {
    const stored = window.localStorage.getItem(SEEN_SUGGESTIONS_KEY)
    return new Set<string>(stored ? (JSON.parse(stored) as string[]) : [])
  } catch {
    return new Set<string>()
  }
}

function saveSeenIds(ids: string[]) {
  try {
    window.localStorage.setItem(SEEN_SUGGESTIONS_KEY, JSON.stringify(ids))
  } catch {
    return
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const seenIdsRef = useRef(readSeenIds())
  const initializedRef = useRef(false)
  const initializedUserRef = useRef<string | null>(null)
  const adminRoleRef = useRef<{ userId: string; allowed: boolean } | null>(null)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback((message: string, tone: ToastTone = 'success', href?: string) => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current.slice(-2), { id, message, tone }])
    setNotifications((current) => [
      { id, message, tone, createdAt: Date.now(), read: false, href },
      ...current,
    ].slice(0, 20))
    window.setTimeout(() => dismiss(id), 4200)
  }, [dismiss])

  const markRead = useCallback((id: number) => {
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification
      )
    )
  }, [])

  const markAllRead = useCallback(() => {
    setNotifications((current) => current.map((notification) => ({ ...notification, read: true })))
  }, [])

  const clearNotifications = useCallback(() => setNotifications([]), [])

  const canViewNotifications = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return false

    if (initializedUserRef.current !== user.id) {
      initializedUserRef.current = user.id
      initializedRef.current = false
      adminRoleRef.current = null
    }

    if (adminRoleRef.current?.userId === user.id) {
      return adminRoleRef.current.allowed
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()

    const allowed = isManagementRole(profile?.role)
    adminRoleRef.current = { userId: user.id, allowed }
    return allowed
  }, [])

  const handleNewSuggestion = useCallback((id: string) => {
    if (seenIdsRef.current.has(id)) return
    seenIdsRef.current.add(id)
    const notify = initializedRef.current
    initializedRef.current = true
    if (notify) showToast('New suggestion received.', 'info')

    const ids = [...seenIdsRef.current].slice(0, 200)
    seenIdsRef.current = new Set(ids)
    saveSeenIds(ids)
  }, [showToast])

  useEffect(() => {
    let active = true

    const checkForSuggestions = async () => {
      if (!(await canViewNotifications())) return

      const { data, error } = await supabase
        .from('management_suggestions')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(20)

      if (!active || error || !data) return
      data.forEach((suggestion) => handleNewSuggestion(suggestion.id))
    }

    void checkForSuggestions()
    const interval = window.setInterval(checkForSuggestions, 15000)

    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [canViewNotifications, handleNewSuggestion])

  useEffect(() => {
    let active = true
    let channel: ReturnType<typeof supabase.channel> | null = null

    const subscribe = async () => {
      if (!(await canViewNotifications())) return
      if (!active) return

      channel = supabase
        .channel('admin-new-suggestions')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'suggestions' },
          (payload) => {
            const id = (payload.new as { id?: string }).id
            if (id) handleNewSuggestion(id)
          }
        )
        .subscribe()
    }

    void subscribe()

    return () => {
      active = false
      if (channel) void supabase.removeChannel(channel)
    }
  }, [canViewNotifications, handleNewSuggestion])

  const unreadCount = notifications.filter((notification) => !notification.read).length

  const value = useMemo(
    () => ({ showToast, notifications, unreadCount, markRead, markAllRead, clearNotifications }),
    [showToast, notifications, unreadCount, markRead, markAllRead, clearNotifications]
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="region" aria-label="Notifications">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast toast--${toast.tone}`}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
          >
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-current opacity-70" aria-hidden="true" />
            <span className="toast__message">{toast.message}</span>
            <button
              type="button"
              className="toast__close"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
