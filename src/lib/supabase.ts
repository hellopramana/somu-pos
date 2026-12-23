import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export class SupabaseConfigError extends Error {
  constructor() {
    super(
      'Konfigurasi Supabase belum diatur. Isi PUBLIC_SUPABASE_URL dan PUBLIC_SUPABASE_ANON_KEY.',
    );
    this.name = 'SupabaseConfigError';
  }
}

export interface SupabaseConfig {
  url: string;
  key: string;
}

export function readSupabaseConfig(
  env: Record<string, string | undefined> = import.meta.env,
): SupabaseConfig {
  const url = env.PUBLIC_SUPABASE_URL?.trim();
  const key = (
    env.PUBLIC_SUPABASE_ANON_KEY ?? env.PUBLIC_SUPABASE_PUBLISHABLE_KEY
  )?.trim();

  if (!url || !key) {
    throw new SupabaseConfigError();
  }

  return { url, key };
}

let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) {
    return cachedClient;
  }

  const { url, key } = readSupabaseConfig();
  cachedClient = createClient(url, key);
  return cachedClient;
}
