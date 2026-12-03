import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/toast-context'

export interface TrackedSuggestion {
  id: string
  reference_number: string
  title: string
  description: string
  category: string
  anonymous: boolean
  status: string
  priority: boolean
  needs_staff_reply: boolean
  pending_staff_messages: number
  closed_at: string | null
  resolution_summary: string | null
  created_at: string
  updated_at: string
}

export interface TrackedResponse {
  id: string
  suggestion_id: string
  author_role: 'staff' | 'management' | null
  response_text: string
  decision: 'accepted' | 'rejected' | null
  needs_staff_reply: boolean
  requires_reason: boolean
  created_at: string
}

type StaffNotification = {
  id: string
  notification_type: string
  message: string
  reference_number: string
  read: boolean
  created_at: string
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message.trim()) return message
  }
  return error instanceof Error && error.message ? error.message : fallback
}

export function useSuggestionTracker() {
  const { showToast } = useToast()
  const [referenceNumber, setReferenceNumber] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<TrackedSuggestion | null>(null)
  const [responses, setResponses] = useState<TrackedResponse[]>([])
  const [responsesLoading, setResponsesLoading] = useState(false)
  const [responsesError, setResponsesError] = useState('')
  const [replyText, setReplyText] = useState('')
  const [replyLoading, setReplyLoading] = useState(false)
  const [replyError, setReplyError] = useState('')
  const conversationRef = useRef<HTMLDivElement>(null)
  const seenNotificationsRef = useRef(new Set<string>())

  const fetchSuggestion = useCallback(async (reference: string) => {
    const { data, error: lookupError } = await supabase.rpc('get_staff_suggestion', {
      p_reference_number: reference
    })
    if (lookupError) throw lookupError
    const rows = (data || []) as TrackedSuggestion[]
    return rows[0] || null
  }, [])

  const loadResponses = useCallback(async (reference: string) => {
    setResponsesLoading(true)
    const { data, error: loadError } = await supabase.rpc('get_staff_conversation', {
      p_reference_number: reference
    })

    if (loadError) {
      setResponsesError('Could not load replies for this suggestion.')
      setResponses([])
    } else {
      setResponsesError('')
      setResponses((data || []) as TrackedResponse[])
    }
    setResponsesLoading(false)
  }, [])

  const lookup = useCallback(async (value?: string) => {
    const reference = (value ?? referenceNumber).trim().toUpperCase()
    setLoading(true)
    setError('')
    setSuggestion(null)
    setResponses([])
    setReplyText('')
    setReplyError('')
    setResponsesError('')
    seenNotificationsRef.current = new Set()

    if (!reference) {
      const message = 'Please enter a reference number'
      setError(message)
      showToast(message, 'error')
      setLoading(false)
      return null
    }

    try {
      const found = await fetchSuggestion(reference)
      if (!found) {
        const message = 'Suggestion not found. Please check your reference number.'
        setError(message)
        showToast(message, 'error')
        return null
      }

      setSuggestion(found)
      setReferenceNumber(found.reference_number)
      await loadResponses(found.reference_number)
      return found
    } catch (caught) {
      const message = getErrorMessage(caught, 'An error occurred while searching')
      setError(message)
      showToast(message, 'error')
      return null
    } finally {
      setLoading(false)
    }
  }, [referenceNumber, fetchSuggestion, loadResponses, showToast])

  const sendReply = useCallback(async () => {
    if (!suggestion || !replyText.trim()) return false
    if (suggestion.closed_at) {
      showToast('This conversation is closed.', 'error')
      return false
    }

    setReplyLoading(true)
    setReplyError('')
    try {
      const { error: replyErrorResponse } = await supabase.rpc('reply_to_suggestion', {
        p_reference_number: suggestion.reference_number,
        p_response_text: replyText.trim()
      })
      if (replyErrorResponse) throw replyErrorResponse
      setReplyText('')
      const [nextSuggestion] = await Promise.all([
        fetchSuggestion(suggestion.reference_number),
        loadResponses(suggestion.reference_number)
      ])
      if (nextSuggestion) setSuggestion(nextSuggestion)
      showToast('Reply sent successfully.', 'success')
      return true
    } catch (caught) {
      const message = getErrorMessage(caught, 'Could not send your reply.')
      setReplyError(message)
      showToast(message, 'error')
      return false
    } finally {
      setReplyLoading(false)
    }
  }, [suggestion, replyText, fetchSuggestion, loadResponses, showToast])

  const clear = useCallback(() => {
    setReferenceNumber('')
    setError('')
    setSuggestion(null)
    setResponses([])
    setResponsesError('')
    setReplyText('')
    setReplyError('')
    seenNotificationsRef.current = new Set()
  }, [])

  const markConversationRead = useCallback(async () => {
    if (!suggestion || !suggestion.pending_staff_messages) return
    const { error: readError } = await supabase.rpc('mark_staff_messages_read', {
      p_reference_number: suggestion.reference_number
    })
    if (readError) return
    setSuggestion((current) =>
      current ? { ...current, pending_staff_messages: 0 } : current
    )
  }, [suggestion])

  useEffect(() => {
    const conversation = conversationRef.current
    if (conversation) conversation.scrollTop = conversation.scrollHeight
  }, [responses, suggestion?.id])

  useEffect(() => {
    if (!suggestion) return
    let active = true
    const reference = suggestion.reference_number

    const refresh = async () => {
      try {
        const { data, error: notificationError } = await supabase.rpc('get_staff_notifications', {
          p_reference_number: reference
        })
        if (!active) return

        if (!notificationError && Array.isArray(data)) {
          const unseen = (data as StaffNotification[]).filter(
            (item) => !item.read && !seenNotificationsRef.current.has(item.id)
          )
          unseen.forEach((item) => {
            seenNotificationsRef.current.add(item.id)
            showToast(item.message, 'info', `/track?ref=${encodeURIComponent(reference)}&chat=1`)
          })
          if (unseen.length > 0) {
            await supabase.rpc('mark_staff_notifications_read', { p_reference_number: reference })
          }
        }

        const next = await fetchSuggestion(reference)
        if (!active || !next) return
        const changed = next.status !== suggestion.status || next.updated_at !== suggestion.updated_at
        setSuggestion(next)
        if (changed) await loadResponses(reference)
      } catch {
        return
      }
    }

    void refresh()
    const interval = window.setInterval(refresh, 10000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [suggestion?.id, suggestion?.reference_number, suggestion?.status, suggestion?.updated_at, fetchSuggestion, loadResponses, showToast])

  return {
    referenceNumber,
    setReferenceNumber,
    loading,
    error,
    suggestion,
    responses,
    responsesLoading,
    responsesError,
    replyText,
    setReplyText,
    replyLoading,
    replyError,
    conversationRef,
    lookup,
    sendReply,
    markConversationRead,
    clear
  }
}
