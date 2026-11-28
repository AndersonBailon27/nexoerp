import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Si existen estas variables (archivo .env), el ERP usa Supabase.
// Si no, funciona en "modo demo" guardando todo en el navegador.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const isCloud = !!supabase;
