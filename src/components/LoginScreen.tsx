import { useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandIdentity } from '../lib/domain/brand';
import { BrandLogo } from './BrandLogo';

interface LoginScreenProps {
  identity: BrandIdentity | null;
  onSubmit: (email: string, password: string) => Promise<void> | void;
  error: string | null;
  submitting: boolean;
}

export function LoginScreen({
  identity,
  onSubmit,
  error,
  submitting,
}: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const brandName = identity?.brandName ?? 'Aplikasi Cuci Sepatu';

  return (
    <main className="centered-screen">
      <section className="login-card">
        <div className="login-card__brand-row">
          <BrandLogo
            logoUrl={identity?.logoUrl ?? null}
            name={brandName}
            className="brand-logo--login"
          />
          <p className="login-card__brand-name">{brandName}</p>
        </div>
        <h1>Masuk</h1>
        <p className="login-card__subtitle">
          Masuk dengan akun staf yang terdaftar untuk Brand Anda.
        </p>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <form
          className="login-form"
          onSubmit={(event) => {
            event.preventDefault();
            void onSubmit(email.trim(), password);
          }}
        >
          <div className="field">
            <Label.Root className="field__label" htmlFor="email">
              Email
            </Label.Root>
            <input
              id="email"
              className="field__input"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="password">
              Kata sandi
            </Label.Root>
            <input
              id="password"
              className="field__input"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={submitting}
            />
          </div>

          <button
            type="submit"
            className="button button--primary button--block"
            disabled={submitting}
          >
            {submitting ? 'Memeriksa akun...' : 'Masuk'}
          </button>
        </form>

        <p className="login-card__footnote">
          Belum punya akses? Hubungi pemilik Brand untuk dibuatkan akun staf.
        </p>
      </section>
    </main>
  );
}
