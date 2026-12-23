export interface LoadErrorState {
  message: string;
  lastSyncedAt: string | null;
}

const NETWORK_ERROR_PATTERN =
  /failed to fetch|networkerror|network error|fetch failed|timeout|econnrefused|offline|load failed/i;
const CONFIG_ERROR_PATTERN = /konfigurasi supabase/i;

function rawMessage(cause: unknown): string {
  if (cause instanceof Error) {
    return cause.message;
  }

  return typeof cause === 'string' ? cause : '';
}

export function isConfigError(cause: unknown): boolean {
  return CONFIG_ERROR_PATTERN.test(rawMessage(cause));
}

export function isNetworkError(cause: unknown): boolean {
  return NETWORK_ERROR_PATTERN.test(rawMessage(cause));
}

export function describeLoadError(cause: unknown): string {
  if (isConfigError(cause)) {
    return rawMessage(cause);
  }

  if (isNetworkError(cause)) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }

  return 'Data gagal dimuat dari server. Coba lagi beberapa saat lagi.';
}

export function normalizeSyncedAt(
  lastSyncedAt: string | Date | null | undefined,
): string | null {
  if (!lastSyncedAt) {
    return null;
  }

  const date =
    lastSyncedAt instanceof Date ? lastSyncedAt : new Date(lastSyncedAt);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

export function createLoadErrorState(
  cause: unknown,
  lastSyncedAt: string | Date | null | undefined,
): LoadErrorState {
  return {
    message: describeLoadError(cause),
    lastSyncedAt: normalizeSyncedAt(lastSyncedAt),
  };
}

export function formatLastSynced(
  lastSyncedAt: string | Date | null | undefined,
): string {
  const normalized = normalizeSyncedAt(lastSyncedAt);

  if (!normalized) {
    return 'Belum pernah tersinkron';
  }

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(normalized));
}
