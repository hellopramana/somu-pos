import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BarChartIcon,
  ClipboardIcon,
  CubeIcon,
  DashboardIcon,
  ExitIcon,
  GearIcon,
  HamburgerMenuIcon,
  PersonIcon,
} from '@radix-ui/react-icons';
import type { BrandSettings } from '../lib/domain/brand';
import { roleLabel, type StaffRecord } from '../lib/domain/staff';
import { NAV_ITEMS, type NavItem, type PageId } from '../lib/navigation';
import { BrandLogo } from './BrandLogo';
import { BrandSettingsForm } from './BrandSettingsForm';
import { CustomerManager } from './CustomerManager';
import { FinanceManager } from './FinanceManager';
import { NewOrderManager } from './NewOrderManager';
import { OrderManager } from './OrderManager';
import { PickupGroupManager } from './PickupGroupManager';
import { PromoManager } from './PromoManager';
import { ServiceManager } from './ServiceManager';
import { SummaryManager } from './SummaryManager';
import { WaTemplateManager } from './WaTemplateManager';

interface AppShellProps {
  staff: StaffRecord;
  settings: BrandSettings;
  onSubmitSettings: (values: BrandSettings) => Promise<void> | void;
  onUploadLogo: (file: File) => Promise<string>;
  onSignOut: () => Promise<void> | void;
  signingOut?: boolean;
}

type StaffSummaryProps = Pick<
  AppShellProps,
  'staff' | 'onSignOut' | 'signingOut'
>;

const NAV_ICONS = {
  ringkasan: DashboardIcon,
  order: ClipboardIcon,
  'antar-jemput': CubeIcon,
  pelanggan: PersonIcon,
  keuangan: BarChartIcon,
  pengaturan: GearIcon,
} as const;

function StaffSummary({ staff, onSignOut, signingOut }: StaffSummaryProps) {
  return (
    <div className="staff-summary">
      <div className="staff-summary__info">
        <span className="staff-summary__name">{staff.name}</span>
        <span className="staff-summary__role">{roleLabel(staff.role)}</span>
      </div>
      <button
        type="button"
        className="button button--ghost button--small"
        onClick={() => void onSignOut()}
        disabled={signingOut}
      >
        <ExitIcon className="button__icon" aria-hidden="true" />
        {signingOut ? 'Keluar...' : 'Keluar'}
      </button>
    </div>
  );
}

interface NavListProps {
  items: NavItem[];
  activePage: PageId;
  onSelect: (page: PageId) => void;
}

function NavList({ items, activePage, onSelect }: NavListProps) {
  return (
    <nav className="nav-list" aria-label="Navigasi utama">
      {items.map((item) => {
        const Icon = NAV_ICONS[item.id];

        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item${activePage === item.id ? ' nav-item--active' : ''}`}
            aria-current={activePage === item.id ? 'page' : undefined}
            onClick={() => onSelect(item.id)}
          >
            <Icon className="nav-item__icon" aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export function AppShell({
  staff,
  settings,
  onSubmitSettings,
  onUploadLogo,
  onSignOut,
  signingOut = false,
}: AppShellProps) {
  const [activePage, setActivePage] = useState<PageId>('ringkasan');
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  function selectPage(page: PageId) {
    setActivePage(page);
    setFocusOrderId(null);
    setNewOrderOpen(false);
    setMobileOpen(false);
  }

  function openOrder(orderId: string) {
    setFocusOrderId(orderId);
    setActivePage('order');
    setNewOrderOpen(false);
    setMobileOpen(false);
  }

  function openNewOrder() {
    setNewOrderOpen(true);
    setMobileOpen(false);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar__brand">
          <BrandLogo
            logoUrl={settings.logoUrl}
            name={settings.brandName}
            className="brand-logo--sidebar"
          />
          <span className="sidebar__brand-name">{settings.brandName}</span>
        </div>

        <NavList items={NAV_ITEMS} activePage={activePage} onSelect={selectPage} />

        <div className="sidebar__footer">
          <StaffSummary staff={staff} onSignOut={onSignOut} signingOut={signingOut} />
        </div>
      </aside>

      <header className="mobile-topbar">
        <div className="mobile-topbar__row">
          <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
            <Dialog.Trigger asChild>
              <button
                type="button"
                className="button button--ghost button--small"
                aria-label="Buka navigasi"
              >
                <HamburgerMenuIcon className="button__icon" aria-hidden="true" />
                Menu
              </button>
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="dialog-overlay" />
              <Dialog.Content className="dialog-content" aria-describedby={undefined}>
                <div className="dialog-content__header">
                  <Dialog.Title className="dialog-content__title">Navigasi</Dialog.Title>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      aria-label="Tutup navigasi"
                    >
                      Tutup
                    </button>
                  </Dialog.Close>
                </div>
                <NavList items={NAV_ITEMS} activePage={activePage} onSelect={selectPage} />
                <div className="dialog-content__footer">
                  <StaffSummary
                    staff={staff}
                    onSignOut={onSignOut}
                    signingOut={signingOut}
                  />
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>

          <BrandLogo
            logoUrl={settings.logoUrl}
            name={settings.brandName}
            className="brand-logo--mobile"
          />
          <span className="mobile-topbar__brand">{settings.brandName}</span>
        </div>
        <div className="mobile-topbar__staff">
          <span className="mobile-topbar__staff-name">{staff.name}</span>
          <span className="mobile-topbar__staff-role">{roleLabel(staff.role)}</span>
        </div>
      </header>

      <div className="app-shell__content">
        <header className="content-header">
          <h1>{newOrderOpen ? 'Order Baru' : activeItem.label}</h1>
        </header>

        <main className="content-main">
          {newOrderOpen ? (
            <NewOrderManager
              settings={settings}
              onClose={() => setNewOrderOpen(false)}
              onOpenOrder={openOrder}
            />
          ) : activePage === 'pengaturan' ? (
            <div className="settings-stack">
              <section className="settings-card">
                <div className="settings-card__header">
                  <h2>Pengaturan Brand</h2>
                  <p>
                    Ubah identitas Brand, aturan Ongkir, Titik asal, dan aturan
                    intake. Perubahan berlaku untuk seluruh aplikasi Brand ini.
                  </p>
                </div>
                <BrandSettingsForm
                  initial={settings}
                  submitLabel="Simpan pengaturan"
                  onSubmit={onSubmitSettings}
                  onUploadLogo={onUploadLogo}
                />
              </section>
              <ServiceManager />
              <PromoManager />
              <WaTemplateManager />
            </div>
          ) : activePage === 'pelanggan' ? (
            <CustomerManager />
          ) : activePage === 'antar-jemput' ? (
            <PickupGroupManager settings={settings} />
          ) : activePage === 'order' ? (
            <OrderManager
              settings={settings}
              focusOrderId={focusOrderId}
              onFocusHandled={() => setFocusOrderId(null)}
              onNewOrder={openNewOrder}
            />
          ) : activePage === 'keuangan' ? (
            <FinanceManager settings={settings} />
          ) : activePage === 'ringkasan' ? (
            <SummaryManager
              settings={settings}
              onOpenOrder={openOrder}
              onNewOrder={openNewOrder}
            />
          ) : (
            <section className="placeholder-card">
              <h2>{activeItem.label}</h2>
              <p>{activeItem.description}</p>
              <p className="placeholder-card__note">
                Halaman ini masih placeholder dan akan tersedia pada tiket berikutnya.
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
