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
  created_at: string
  updated_at: string
}

export interface TrackedResponse {
  id: string
  admin_id: string | null
  response_text: string
  decision: 'accepted' | 'rejected' | null
  created_at: string
}

const SUGGESTION_COLUMNS =
  'id, reference_number, title, description, category, anonymous, status, priority, created_at, updated_at'
const RESPONSE_COLUMNS =
  'id, suggestion_id, admin_id, response_text, decision, created_at'

function getErrorMessage(error: unknown, fallback: string) {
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

  const loadResponses = useCallback(async (suggestionId: string) => {
    setResponsesLoading(true)
    const { data, error: loadError } = await supabase
      .from('responses')
      .select(RESPONSE_COLUMNS)
      .eq('suggestion_id', suggestionId)
      .order('created_at', { ascending: true })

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

    if (!reference) {
      const message = 'Please enter a reference number'
      setError(message)
      showToast(message, 'error')
      setLoading(false)
      return null
    }

    try {
      const { data, error: lookupError } = await supabase
        .from('suggestions')
        .select(SUGGESTION_COLUMNS)
        .eq('reference_number', reference)
        .single()

      if (lookupError) {
        if (lookupError.code === 'PGRST116') {
          const message = 'Suggestion not found. Please check your reference number.'
          setError(message)
          showToast(message, 'error')
        } else {
          throw lookupError
        }
        return null
      }

      const nextSuggestion = data as TrackedSuggestion
      setSuggestion(nextSuggestion)
      setReferenceNumber(nextSuggestion.reference_number)
      await loadResponses(nextSuggestion.id)
      return nextSuggestion
    } catch (caught) {
      const message = getErrorMessage(caught, 'An error occurred while searching')
      setError(message)
      showToast(message, 'error')
      return null
    } finally {
      setLoading(false)
    }
  }, [referenceNumber, loadResponses, showToast])

  const sendReply = useCallback(async () => {
    if (!suggestion || !replyText.trim()) return false

    setReplyLoading(true)
    setReplyError('')
    try {
      const { error: replyErrorResponse } = await supabase.rpc('reply_to_suggestion', {
        p_reference_number: suggestion.reference_number,
        p_response_text: replyText.trim()
      })
      if (replyErrorResponse) throw replyErrorResponse
      setReplyText('')
      await loadResponses(suggestion.id)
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
  }, [suggestion, replyText, loadResponses, showToast])

  const clear = useCallback(() => {
    setReferenceNumber('')
    setError('')
    setSuggestion(null)
    setResponses([])
    setResponsesError('')
    setReplyText('')
    setReplyError('')
  }, [])

  useEffect(() => {
    const conversation = conversationRef.current
    if (conversation) conversation.scrollTop = conversation.scrollHeight
  }, [responses, suggestion?.id])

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
    clear
  }
}
