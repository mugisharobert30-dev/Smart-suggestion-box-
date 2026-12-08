import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, Trash2 } from 'lucide-react'
import { useToast } from './toast-context'

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--page-bg)]'

const toneColor = {
  success: 'bg-[var(--success)]',
  error: 'bg-[var(--danger)]',
  info: 'bg-[var(--info)]',
} as const

export default function NotificationBell() {
  const { notifications, unreadCount, markRead, markAllRead, clearNotifications } = useToast()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, right: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  const closeMenu = useCallback(() => {
    setOpen(false)
    buttonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return

    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuHeight = menuRef.current?.offsetHeight || 320
      const menuWidth = menuRef.current?.offsetWidth || Math.min(320, window.innerWidth - 16)
      const spaceBelow = window.innerHeight - rect.bottom
      const preferredTop = spaceBelow < menuHeight + 16
        ? rect.top - menuHeight - 8
        : rect.bottom + 8
      const maxTop = Math.max(8, window.innerHeight - menuHeight - 8)
      const maxRight = Math.max(8, window.innerWidth - menuWidth - 8)
      setPosition({
        top: Math.min(Math.max(8, preferredTop), maxTop),
        right: Math.min(Math.max(8, window.innerWidth - rect.right), maxRight)
      })
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        closeMenu()
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    requestAnimationFrame(() => {
      const firstAction = menuRef.current?.querySelector<HTMLElement>('button, a')
      if (firstAction) firstAction.focus()
      else menuRef.current?.focus()
    })

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, closeMenu])

  const toggleMenu = () => {
    if (open) {
      closeMenu()
      return
    }

    const rect = buttonRef.current?.getBoundingClientRect()
    if (rect) {
      const menuWidth = Math.min(320, window.innerWidth - 16)
      const maxRight = Math.max(8, window.innerWidth - menuWidth - 8)
      setPosition({
        top: rect.bottom + 8,
        right: Math.min(Math.max(8, window.innerWidth - rect.right), maxRight)
      })
    }
    setOpen(true)
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleMenu}
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-controls={menuId}
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${focusRing}`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[9px] font-bold text-[var(--solid-ink)]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="dialog"
            aria-label="Notifications"
            tabIndex={-1}
            className="neu-panel-sm fixed z-[120] flex max-h-[calc(100vh-1rem)] w-[min(20rem,calc(100vw-1rem))] flex-col overflow-hidden"
            style={{ top: position.top, right: position.right }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-light)] px-3 py-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">Notifications</span>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    title="Mark all as read"
                    aria-label="Mark all as read"
                    className={`rounded-lg p-1.5 text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${focusRing}`}
                  >
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearNotifications}
                    title="Clear notifications"
                    aria-label="Clear notifications"
                    className={`rounded-lg p-1.5 text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] ${focusRing}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="chat-scroll min-h-0 max-h-[min(18rem,calc(100vh-9rem))] overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-[var(--text-secondary)]">No notifications yet</p>
              ) : (
                notifications.map((notification) => {
                  const content = (
                    <>
                      <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${toneColor[notification.tone]}`} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs leading-snug text-[var(--text-primary)]">{notification.message}</p>
                        <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                          {new Date(notification.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </>
                  )
                  const className = `flex gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 last:border-b-0 ${
                    notification.read ? '' : 'bg-[var(--primary-soft)]'
                  } ${notification.href ? 'transition hover:bg-[var(--surface-muted)]' : ''}`

                  return notification.href ? (
                    <Link
                      key={notification.id}
                      to={notification.href}
                      onClick={() => {
                        markRead(notification.id)
                        setOpen(false)
                      }}
                      className={className}
                    >
                      {content}
                    </Link>
                  ) : (
                    <div key={notification.id} className={className}>
                      {content}
                    </div>
                  )
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
