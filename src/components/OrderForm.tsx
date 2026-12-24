import { useState } from 'react';
import type { BrandSettings } from '../lib/domain/brand';
import {
  validateOrderIntake,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import type { Service } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { OrderIntakeFields } from './OrderIntakeFields';

interface OrderFormProps {
  settings: BrandSettings;
  services: Service[];
  initialValues?: OrderIntakeDraft;
  snapshotOption?: { name: string; price: number } | null;
  submitLabel: string;
  onSubmit: (values: OrderIntakeDraft) => Promise<void> | void;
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
    shoeValue: Number.NaN,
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
  submitLabel,
  onSubmit,
  onCancel,
}: OrderFormProps) {
  const [values, setValues] = useState<OrderIntakeDraft>(() =>
    initialValues ? { ...initialValues } : EmptyOrderIntake(),
  );
  const [errors, setErrors] = useState<Partial<Record<OrderField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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
    setFormError(null);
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
      maxShoeValue: settings.maxShoeValue,
    });
    setErrors(validation.errors);

    if (!validation.valid) {
      setFormError('Periksa kembali isian yang ditandai.');
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      setValues(normalized);
      await onSubmit(normalized);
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
