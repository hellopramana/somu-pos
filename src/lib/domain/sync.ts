export interface LoadErrorState {
  message: string;
  lastSyncedAt: string | null;
}

const NETWORK_ERROR_PATTERN =
  /failed to fetch|networkerror|network error|fetch failed|timeout|econnrefused|offline|load failed/i;

export function describeLoadError(cause: unknown): string {
  const raw =
    cause instanceof Error
      ? cause.message
      : typeof cause === 'string'
        ? cause
        : '';

  if (/konfigurasi supabase/i.test(raw)) {
    return raw;
  }

  if (NETWORK_ERROR_PATTERN.test(raw)) {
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
