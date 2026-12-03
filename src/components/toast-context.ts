import { createContext, useContext } from 'react'

export type ToastTone = 'success' | 'error' | 'info'

export type NotificationItem = {
  id: number
  message: string
  tone: ToastTone
  createdAt: number
  read: boolean
  href?: string
}

export type ToastContextValue = {
  showToast: (message: string, tone?: ToastTone, href?: string) => void
  notifications: NotificationItem[]
  unreadCount: number
  markRead: (id: number) => void
  markAllRead: () => void
  clearNotifications: () => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used inside ToastProvider')
  }
  return context
}
