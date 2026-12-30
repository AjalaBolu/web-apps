import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

// Keep the scaffold usable before local credentials have been added.
export const supabase = url && anonKey ? createClient(url, anonKey) : null
