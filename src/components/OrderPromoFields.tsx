import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  availablePromosForOrder,
  buildOrderPriceSnapshot,
} from '../lib/domain/order-pricing';
import {
  discountTypeLabel,
  formatPromoDiscount,
  type Promo,
} from '../lib/domain/promo';
import { formatRupiah, type Service } from '../lib/domain/service';

interface OrderPromoFieldsProps {
  idPrefix: string;
  settings: BrandSettings;
  services: Service[];
  serviceId: string;
  promos: Promo[];
  selectedPromoId: string;
  onPromoChange: (promoId: string) => void;
  error?: string | null;
  disabled?: boolean;
}

export function OrderPromoFields({
  idPrefix,
  settings,
  services,
  serviceId,
  promos,
  selectedPromoId,
  onPromoChange,
  error = null,
  disabled = false,
}: OrderPromoFieldsProps) {
  const now = new Date();
  const service = services.find((item) => item.id === serviceId) ?? null;
  const isPackage = service?.kind === 'package';
  const availablePromos = isPackage
    ? []
    : availablePromosForOrder({
        promos,
        serviceKind: service?.kind,
        now,
        timezone: settings.timezone,
      });
  const selectedPromo =
    availablePromos.find((promo) => promo.id === selectedPromoId) ?? null;
  const snapshot = buildOrderPriceSnapshot({
    servicePrice: service?.price ?? 0,
    serviceKind: service?.kind,
    promo: selectedPromo,
    now,
    timezone: settings.timezone,
  }).snapshot;

  return (
    <>
      <div className="field">
        <Label.Root className="field__label" htmlFor={`${idPrefix}-promo`}>
          Promo
        </Label.Root>
        {isPackage ? (
          <select
            id={`${idPrefix}-promo`}
            className="field__input"
            value=""
            disabled
          >
            <option value="">Tanpa promo (tidak berlaku untuk Paket)</option>
          </select>
        ) : (
          <select
            id={`${idPrefix}-promo`}
            className="field__input"
            value={selectedPromo?.id ?? ''}
            onChange={(event) => onPromoChange(event.target.value)}
            disabled={disabled || !service}
          >
            <option value="">Tanpa promo</option>
            {availablePromos.map((promo) => (
              <option key={promo.id ?? promo.name} value={promo.id ?? ''}>
                {promo.name} — {discountTypeLabel(promo.discountType)}{' '}
                {formatPromoDiscount(promo)}
              </option>
            ))}
          </select>
        )}
        {error ? (
          <p className="field__error" role="alert">
            {error}
          </p>
        ) : null}
        <p className="form-hint">
          {isPackage
            ? 'Layanan Paket tidak dapat memakai Promo.'
            : service
              ? 'Pilih satu Promo aktif yang berlaku hari ini, atau biarkan Tanpa promo.'
              : 'Pilih Layanan terlebih dahulu untuk memilih Promo.'}
        </p>
      </div>

      <div className="pickup-summary" aria-live="polite">
        <p className="pickup-summary__title">Ringkasan harga Order</p>
        {service ? (
          <>
            <dl className="pickup-summary__grid">
              <div>
                <dt>Harga Layanan</dt>
                <dd>{formatRupiah(service.price)}</dd>
              </div>
              <div>
                <dt>Diskon</dt>
                <dd>{formatRupiah(snapshot.discountAmount)}</dd>
              </div>
              <div>
                <dt>Harga akhir</dt>
                <dd>{formatRupiah(snapshot.finalPrice)}</dd>
              </div>
            </dl>
            <p className="form-hint">
              {formatRupiah(service.price)} −{' '}
              {formatRupiah(snapshot.discountAmount)} ={' '}
              {formatRupiah(snapshot.finalPrice)}
            </p>
            {selectedPromo ? (
              <p className="form-hint">
                Promo dipilih: {selectedPromo.name} ·{' '}
                {discountTypeLabel(selectedPromo.discountType)}{' '}
                {formatPromoDiscount(selectedPromo)}.
              </p>
            ) : (
              <p className="form-hint">
                Tanpa promo: harga akhir sama dengan harga Layanan.
              </p>
            )}
          </>
        ) : (
          <p className="form-hint">
            Pilih Layanan untuk melihat harga Layanan, Diskon, dan harga akhir.
          </p>
        )}
      </div>
    </>
  );
}
