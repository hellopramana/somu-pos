import {
  DEFAULT_BRAND_SETTINGS,
  type BrandIdentity,
  type BrandSettings,
} from '../lib/domain/brand';
import type { StaffRecord } from '../lib/domain/staff';
import { roleLabel } from '../lib/domain/staff';
import { BrandLogo } from './BrandLogo';
import { BrandSettingsForm } from './BrandSettingsForm';

interface SetupBrandScreenProps {
  staff: StaffRecord;
  identity: BrandIdentity | null;
  onSubmit: (values: BrandSettings) => Promise<void> | void;
  onUploadLogo: (file: File) => Promise<string>;
  onSignOut: () => Promise<void> | void;
  signingOut?: boolean;
}

export function SetupBrandScreen({
  staff,
  identity,
  onSubmit,
  onUploadLogo,
  onSignOut,
  signingOut = false,
}: SetupBrandScreenProps) {
  const brandName = identity?.brandName ?? 'Aplikasi Cuci Sepatu';

  return (
    <div className="setup-screen">
      <header className="setup-screen__topbar">
        <div className="setup-screen__brand">
          <BrandLogo
            logoUrl={identity?.logoUrl ?? null}
            name={brandName}
            className="brand-logo--small"
          />
          <span className="setup-screen__brand-name">{brandName}</span>
        </div>
        <div className="setup-screen__staff">
          <span>
            {staff.name} · {roleLabel(staff.role)}
          </span>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => void onSignOut()}
            disabled={signingOut}
          >
            {signingOut ? 'Keluar...' : 'Keluar'}
          </button>
        </div>
      </header>

      <main className="setup-screen__main">
        <section className="settings-card">
          <div className="settings-card__header">
            <h1>Setup Brand</h1>
            <p>
              Pengaturan Brand belum tersedia. Lengkapi form berikut sebelum
              navigasi dan fitur lain bisa dipakai.
            </p>
          </div>

          <BrandSettingsForm
            initial={DEFAULT_BRAND_SETTINGS}
            submitLabel="Simpan dan mulai"
            onSubmit={onSubmit}
            onUploadLogo={onUploadLogo}
            successMessage="Setup Brand tersimpan."
          />
        </section>
      </main>
    </div>
  );
}

interface WaitingSetupScreenProps {
  staff: StaffRecord;
  identity: BrandIdentity | null;
  onSignOut: () => Promise<void> | void;
  onRefresh: () => void;
  refreshing?: boolean;
  signingOut?: boolean;
}

export function WaitingSetupScreen({
  staff,
  identity,
  onSignOut,
  onRefresh,
  refreshing = false,
  signingOut = false,
}: WaitingSetupScreenProps) {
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
          <div>
            <p className="login-card__brand-name">{brandName}</p>
            <p className="login-card__subtitle">Setup Brand belum selesai</p>
          </div>
        </div>

        <h1>Menunggu pemilik Brand</h1>
        <p className="login-card__subtitle">
          Pengaturan Brand belum diisi. Akun Anda ({staff.name} ·{' '}
          {roleLabel(staff.role)}) bisa memakai aplikasi setelah pemilik
          melengkapi Setup Brand.
        </p>

        <div className="waiting-actions">
          <button
            type="button"
            className="button button--primary button--block"
            onClick={onRefresh}
            disabled={refreshing}
          >
            {refreshing ? 'Memuat...' : 'Muat ulang'}
          </button>
          <button
            type="button"
            className="button button--ghost button--block"
            onClick={() => void onSignOut()}
            disabled={signingOut}
          >
            {signingOut ? 'Keluar...' : 'Keluar'}
          </button>
        </div>
      </section>
    </main>
  );
}
