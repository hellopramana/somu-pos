import { useState } from 'react';
import type { BrandSettings } from '../lib/domain/brand';
import {
  availablePromosForOrder,
  buildOrderPriceSnapshot,
} from '../lib/domain/order-pricing';
import {
  validateOrderIntake,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import type { Promo } from '../lib/domain/promo';
import type { Service, ServiceKind } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { OrderIntakeFields } from './OrderIntakeFields';
import { OrderPromoFields } from './OrderPromoFields';

interface OrderFormProps {
  settings: BrandSettings;
  services: Service[];
  initialValues?: OrderIntakeDraft;
  snapshotOption?: { name: string; price: number; kind?: ServiceKind } | null;
  promos?: Promo[];
  submitLabel: string;
  onSubmit: (values: OrderIntakeDraft, promo: Promo | null) => Promise<void> | void;
  onCancel?: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function EmptyOrderIntake(): OrderIntakeDraft {
  return {
    serviceId: '',
    material: '',
    brandModel: '',
    looseSole: false,
    initialCondition: '',
    riskApproved: false,
    notes: '',
    estimatedCompletionDate: '',
  };
}

export function OrderForm({
  settings,
  services,
  initialValues,
  snapshotOption = null,
  promos,
  submitLabel,
  onSubmit,
  onCancel,
}: OrderFormProps) {
  const [values, setValues] = useState<OrderIntakeDraft>(() =>
    initialValues ? { ...initialValues } : EmptyOrderIntake(),
  );
  const [promoId, setPromoId] = useState('');
  const [errors, setErrors] = useState<Partial<Record<OrderField, string>>>({});
  const [promoError, setPromoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const promoEnabled = promos !== undefined && !snapshotOption;

  function handleIntakeChange(
    next: OrderIntakeDraft,
    changedFields: OrderField[],
  ) {
    setValues(next);
    setErrors((current) => {
      if (changedFields.every((field) => !current[field])) {
        return current;
      }

      const updated = { ...current };

      for (const field of changedFields) {
        delete updated[field];
      }

      return updated;
    });

    if (changedFields.includes('serviceId')) {
      const nextService = services.find((item) => item.id === next.serviceId);
      if (nextService?.kind === 'package') {
        setPromoId('');
      }
    }

    setPromoError(null);
    setFormError(null);
  }

  function handlePromoChange(nextPromoId: string) {
    setPromoId(nextPromoId);
    setPromoError(null);
    setFormError(null);
  }

  function resolveSelectedPromo(
    service: Service | null,
    now: Date,
  ): Promo | null {
    if (!promoEnabled || !promos || !promoId) {
      return null;
    }

    return (
      availablePromosForOrder({
        promos,
        serviceKind: service?.kind,
        now,
        timezone: settings.timezone,
      }).find((promo) => promo.id === promoId) ?? null
    );
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: OrderIntakeDraft = {
      ...values,
      serviceId: values.serviceId.trim(),
      material: values.material.trim(),
      brandModel: values.brandModel.trim(),
      initialCondition: values.initialCondition.trim(),
      notes: values.notes.trim(),
    };

    const validation = validateOrderIntake(normalized, {
      rejectedMaterials: settings.rejectedMaterials,
      noLooseSole: settings.noLooseSole,
    });
    setErrors(validation.errors);

    if (!validation.valid) {
      setFormError('Periksa kembali isian yang ditandai.');
      return;
    }

    const selectedService =
      services.find((item) => item.id === normalized.serviceId) ?? null;
    const now = new Date();
    const selectedPromo = resolveSelectedPromo(selectedService, now);

    if (promoEnabled && promos && promoId && !selectedPromo) {
      const message =
        selectedService?.kind === 'package'
          ? 'Promo tidak dapat dipakai untuk Layanan Paket.'
          : 'Promo yang dipilih tidak lagi berlaku hari ini.';
      setPromoError(message);
      setFormError(message);
      return;
    }

    if (selectedService && selectedPromo) {
      const pricing = buildOrderPriceSnapshot({
        servicePrice: selectedService.price,
        serviceKind: selectedService.kind,
        promo: selectedPromo,
        now,
        timezone: settings.timezone,
      });

      if (!pricing.valid) {
        const message = pricing.error ?? 'Promo tidak valid.';
        setPromoError(message);
        setFormError(message);
        return;
      }
    }

    setSaving(true);
    setFormError(null);

    try {
      setValues(normalized);
      await onSubmit(normalized, selectedPromo);
    } catch (error) {
      setFormError(errorMessage(error, 'Gagal menyimpan Order. Coba lagi.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="manager-form order-form" onSubmit={handleSubmit} noValidate>
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}

      <OrderIntakeFields
        settings={settings}
        services={services}
        values={values}
        errors={errors}
        snapshotOption={snapshotOption}
        disabled={saving}
        onChange={handleIntakeChange}
      />

      {promoEnabled ? (
        <OrderPromoFields
          idPrefix="order"
          settings={settings}
          services={services}
          serviceId={values.serviceId}
          promos={promos ?? []}
          selectedPromoId={promoId}
          onPromoChange={handlePromoChange}
          error={promoError}
          disabled={saving}
        />
      ) : null}

      <div className="manager-form__actions">
        {onCancel ? (
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={onCancel}
            disabled={saving}
          >
            Batal
          </button>
        ) : null}
        <button
          type="submit"
          className="button button--primary button--small"
          disabled={saving}
        >
          {saving ? 'Menyimpan...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
