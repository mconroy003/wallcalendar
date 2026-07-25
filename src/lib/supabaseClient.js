import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const HOUSEHOLD_ID = import.meta.env.VITE_HOUSEHOLD_ID
export const SUPABASE_CONFIGURED = Boolean(url && anonKey && HOUSEHOLD_ID)

export const supabase = SUPABASE_CONFIGURED
  ? createClient(url, anonKey)
  : null
