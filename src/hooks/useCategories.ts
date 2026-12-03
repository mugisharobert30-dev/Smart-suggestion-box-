import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

export interface CategoryOption {
  id: string
  key: string
  label: string
}

export function useCategories() {
  const [categories, setCategories] = useState<CategoryOption[]>([])

  const refreshCategories = useCallback(async () => {
    const { data, error } = await supabase
      .from('categories')
      .select('id, key, label')
      .order('label', { ascending: true })

    if (error || !data) return
    setCategories(
      data.map((category) => ({
        id: category.id,
        key: category.key,
        label: category.label
      }))
    )
  }, [])

  useEffect(() => {
    void refreshCategories()
  }, [refreshCategories])

  const categoryLabels = useMemo(
    () => Object.fromEntries(categories.map((category) => [category.key, category.label])),
    [categories]
  )

  return {
    categories,
    categoryLabels,
    refreshCategories
  }
}
