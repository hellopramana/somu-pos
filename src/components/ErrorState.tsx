import { formatLastSynced } from '../lib/domain/sync';

interface ErrorStateProps {
  message: string;
  lastSyncedAt: string | null;
  onRetry: () => void;
  retrying?: boolean;
}

export function ErrorState({
  message,
  lastSyncedAt,
  onRetry,
  retrying = false,
}: ErrorStateProps) {
  return (
    <main className="centered-screen">
      <section className="error-card" role="alert">
        <span className="error-card__icon" aria-hidden="true">
          !
        </span>
        <h1>Gagal memuat data</h1>
        <p className="error-card__message">{message}</p>
        <p className="error-card__sync">
          Terakhir tersinkron: {formatLastSynced(lastSyncedAt)}
        </p>
        <button
          type="button"
          className="button button--primary"
          onClick={onRetry}
          disabled={retrying}
        >
          {retrying ? 'Memuat...' : 'Coba lagi'}
        </button>
      </section>
    </main>
  );
}
