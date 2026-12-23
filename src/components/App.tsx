import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppShell } from './AppShell';
import { ErrorState } from './ErrorState';
import { LoginScreen } from './LoginScreen';
import {
  evaluateStaffAccess,
  staffAccessMessage,
  type StaffRecord,
} from '../lib/domain/staff';
import {
  createLoadErrorState,
  describeLoadError,
  isConfigError,
  isNetworkError,
  type LoadErrorState,
} from '../lib/domain/sync';
import { fetchStaffRecord } from '../lib/staff-data';
import { getSupabaseClient } from '../lib/supabase';

type Status = 'loading' | 'signed_out' | 'signed_in' | 'error';

interface PendingVerification {
  userId: string;
  email: string;
}

async function signOutClient(client: SupabaseClient): Promise<void> {
  try {
    const { error } = await client.auth.signOut();
    if (!error) {
      return;
    }
  } catch {
    // Jatuh ke pembersihan sesi lokal di bawah.
  }

  await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
}

function mapLoginError(message: string): string {
  const lower = message.toLowerCase();

  if (lower.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah.';
  }

  if (lower.includes('email not confirmed')) {
    return 'Email belum dikonfirmasi. Cek email Anda terlebih dahulu.';
  }

  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Terlalu banyak percobaan masuk. Coba lagi nanti.';
  }

  if (isNetworkError(message)) {
    return describeLoadError(message);
  }

  return 'Gagal masuk. Silakan coba lagi.';
}

export default function App() {
  const [status, setStatus] = useState<Status>('loading');
  const [staff, setStaff] = useState<StaffRecord | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
  const [pendingVerification, setPendingVerification] =
    useState<PendingVerification | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const syncedAtRef = useRef<string | null>(null);

  const resetToSignedOut = useCallback(() => {
    setStaff(null);
    setPendingVerification(null);
    setStatus('signed_out');
  }, []);

  const verifyStaff = useCallback(
    async (userId: string, email: string) => {
      setPendingVerification({ userId, email });

      try {
        const client = getSupabaseClient();
        const record = await fetchStaffRecord(client, userId);
        const syncedAt = new Date().toISOString();
        syncedAtRef.current = syncedAt;

        const access = evaluateStaffAccess(record);

        if (!access.allowed) {
          await signOutClient(client);
          resetToSignedOut();
          setLoginError(staffAccessMessage(access.reason));
          return;
        }

        setStaff(access.staff);
        setLoginError(null);
        setLoadError(null);
        setPendingVerification(null);
        setStatus('signed_in');
      } catch (error) {
        setLoadError(createLoadErrorState(error, syncedAtRef.current));
        setStatus('error');
      }
    },
    [resetToSignedOut],
  );

  const bootstrap = useCallback(async () => {
    setStatus('loading');
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const { data, error } = await client.auth.getSession();

      if (error) {
        throw error;
      }

      if (!data.session) {
        resetToSignedOut();
        return;
      }

      await verifyStaff(
        data.session.user.id,
        data.session.user.email ?? '',
      );
    } catch (error) {
      setLoadError(createLoadErrorState(error, syncedAtRef.current));
      setPendingVerification(null);
      setStatus('error');
    }
  }, [resetToSignedOut, verifyStaff]);

  useEffect(() => {
    void bootstrap();

    let unsubscribe: (() => void) | undefined;

    try {
      const client = getSupabaseClient();
      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          setLoadError(null);
          resetToSignedOut();
        }
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {
      // Konfigurasi Supabase yang belum diatur sudah ditangani oleh bootstrap.
    }

    return () => unsubscribe?.();
  }, [bootstrap, resetToSignedOut]);

  async function handleLogin(email: string, password: string) {
    setSubmitting(true);
    setLoginError(null);

    try {
      const client = getSupabaseClient();
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setLoginError(mapLoginError(error.message));
        return;
      }

      if (!data.user) {
        setLoginError('Gagal masuk. Silakan coba lagi.');
        return;
      }

      await verifyStaff(data.user.id, data.user.email ?? email);
    } catch (error) {
      setLoginError(
        isNetworkError(error) || isConfigError(error)
          ? describeLoadError(error)
          : 'Gagal masuk. Silakan coba lagi.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);

    try {
      await signOutClient(getSupabaseClient());
    } catch {
      // Konfigurasi Supabase gagal: state lokal tetap dibersihkan.
    } finally {
      syncedAtRef.current = null;
      setLoadError(null);
      setLoginError(null);
      resetToSignedOut();
      setSigningOut(false);
    }
  }

  async function handleRetry() {
    setRetrying(true);

    try {
      if (pendingVerification) {
        await verifyStaff(
          pendingVerification.userId,
          pendingVerification.email,
        );
      } else {
        await bootstrap();
      }
    } finally {
      setRetrying(false);
    }
  }

  if (status === 'loading') {
    return (
      <main className="centered-screen">
        <p className="loading-text" role="status">
          Memuat aplikasi...
        </p>
      </main>
    );
  }

  if (status === 'error' && loadError) {
    return (
      <ErrorState
        message={loadError.message}
        lastSyncedAt={loadError.lastSyncedAt}
        onRetry={() => void handleRetry()}
        retrying={retrying}
      />
    );
  }

  if (status === 'signed_in' && staff) {
    return (
      <AppShell
        staff={staff}
        onSignOut={handleSignOut}
        signingOut={signingOut}
      />
    );
  }

  return (
    <LoginScreen
      onSubmit={handleLogin}
      error={loginError}
      submitting={submitting}
    />
  );
}
