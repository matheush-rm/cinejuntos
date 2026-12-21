export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const TMDB_TOKEN = import.meta.env.VITE_TMDB_TOKEN || ''
// Sem Supabase configurado o app roda em "modo demo", salvando tudo no navegador.
export const DEMO = !SUPABASE_URL || !SUPABASE_KEY
