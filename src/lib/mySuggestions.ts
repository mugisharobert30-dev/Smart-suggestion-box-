import { supabase } from './supabase'
import type { TrackedSuggestion } from '../hooks/useSuggestionTracker'

const STORAGE_KEY = 'ssb-my-suggestion-refs'
const MAX_REFS = 50

function normalize(ref: string): string {
  return ref.trim().toUpperCase()
}

export function readMyReferences(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((value): value is string => typeof value === 'string')
      .map(normalize)
      .filter(Boolean)
  } catch {
    return []
  }
}

function writeMyReferences(refs: string[]): void {
  try {
    const unique = Array.from(new Set(refs.map(normalize).filter(Boolean))).slice(0, MAX_REFS)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(unique))
  } catch {
    return
  }
}

export function rememberReference(ref: string): void {
  const normalized = normalize(ref)
  if (!normalized) return
  const refs = readMyReferences().filter((item) => item !== normalized)
  writeMyReferences([normalized, ...refs])
}

export function forgetReference(ref: string): void {
  const normalized = normalize(ref)
  writeMyReferences(readMyReferences().filter((item) => item !== normalized))
}

export type MySuggestion = TrackedSuggestion & {
  responseCount: number
  managementResponded: boolean
}

interface ConversationRow {
  author_role?: string | null
  decision?: string | null
}

export async function fetchMySuggestions(refs: string[]): Promise<MySuggestion[]> {
  const unique = Array.from(new Set(refs.map(normalize))).filter(Boolean)
  if (unique.length === 0) return []

  const results = await Promise.all(
    unique.map(async (ref) => {
      const [suggestionResult, conversationResult] = await Promise.all([
        supabase.rpc('get_staff_suggestion', { p_reference_number: ref }),
        supabase.rpc('get_staff_conversation', { p_reference_number: ref })
      ])

      if (suggestionResult.error) return null
      const rows = (suggestionResult.data || []) as TrackedSuggestion[]
      const suggestion = rows[0]
      if (!suggestion) return null

      const conversation = (conversationResult.data || []) as ConversationRow[]
      const managementResponded = conversation.some(
        (message) => message.author_role === 'management' || Boolean(message.decision)
      )

      return {
        ...suggestion,
        responseCount: conversation.length,
        managementResponded
      } satisfies MySuggestion
    })
  )

  return results
    .filter((item): item is MySuggestion => Boolean(item))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}
