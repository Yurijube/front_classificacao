import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no arquivo .env.local.',
  )
}

export const bucket = import.meta.env.VITE_SUPABASE_BUCKET?.trim() || 'picanhas'
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
