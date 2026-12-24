import { useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  MAX_ORDER_BRAND_MODEL_LENGTH,
  MAX_ORDER_CONDITION_LENGTH,
  MAX_ORDER_MATERIAL_LENGTH,
  MAX_ORDER_NOTES_LENGTH,
  defaultEstimatedCompletionDate,
  validateOrderIntake,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import { formatRupiah, serviceEstimateLabel, type Service } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';

const SNAPSHOT_SERVICE_ID = '__snapshot__';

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
  const [estimatedEdited, setEstimatedEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function clearFieldError(field: OrderField) {
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateField<K extends OrderField>(
    field: K,
    value: OrderIntakeDraft[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
    setFormError(null);
  }

  function selectedServiceMaxDays(serviceId: string): number | null {
    if (serviceId === SNAPSHOT_SERVICE_ID) {
      return null;
    }

    return services.find((service) => service.id === serviceId)?.maxDays ?? null;
  }

  function handleServiceChange(serviceId: string) {
    const maxDays = selectedServiceMaxDays(serviceId);

    setValues((current) => {
      const next: OrderIntakeDraft = { ...current, serviceId };

      if (!estimatedEdited && maxDays !== null) {
        next.estimatedCompletionDate = defaultEstimatedCompletionDate({
          now: new Date(),
          timezone: settings.timezone,
          maxDays,
          rainSeasonEnabled: settings.rainSeasonEnabled,
        });
      }

      return next;
    });
    clearFieldError('serviceId');
    clearFieldError('estimatedCompletionDate');
    setFormError(null);
  }

  function handleDateChange(value: string) {
    setEstimatedEdited(true);
    updateField('estimatedCompletionDate', value);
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

  const seemsUnlimited = settings.maxShoeValue <= 0;

  return (
    <form className="manager-form order-form" onSubmit={handleSubmit} noValidate>
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}

      <div className="field">
        <Label.Root className="field__label" htmlFor="order-service">
          Layanan
        </Label.Root>
        <select
          id="order-service"
          className="field__input"
          value={values.serviceId}
          onChange={(event) => handleServiceChange(event.target.value)}
          disabled={saving || Boolean(snapshotOption)}
        >
          <option value="">Pilih Layanan</option>
          {snapshotOption ? (
            <option value={SNAPSHOT_SERVICE_ID}>
              {snapshotOption.name} — {formatRupiah(snapshotOption.price)} (snapshot saat ini)
            </option>
          ) : null}
          {snapshotOption
            ? null
            : services.map((service) => (
                <option key={service.id ?? service.name} value={service.id ?? ''}>
                  {service.name} — {formatRupiah(service.price)} — estimasi{' '}
                  {serviceEstimateLabel(service)}
                </option>
              ))}
        </select>
        {errors.serviceId ? (
          <p className="field__error" role="alert">
            {errors.serviceId}
          </p>
        ) : null}
        {!snapshotOption && services.length === 0 ? (
          <p className="form-hint">
            Belum ada Layanan. Tambahkan Layanan di halaman Pengaturan.
          </p>
        ) : null}
        <p className="form-hint">
          Nama dan harga Layanan disimpan saat Order dibuat, jadi perubahan
          Layanan di Pengaturan tidak mengubah Order ini.
        </p>
      </div>

      <div className="form-grid">
        <div className="field">
          <Label.Root className="field__label" htmlFor="order-material">
            Bahan
          </Label.Root>
          <input
            id="order-material"
            className="field__input"
            type="text"
            maxLength={MAX_ORDER_MATERIAL_LENGTH}
            value={values.material}
            placeholder="Misalnya kanvas, mesh, kulit"
            onChange={(event) => updateField('material', event.target.value)}
            disabled={saving}
          />
          {errors.material ? (
            <p className="field__error" role="alert">
              {errors.material}
            </p>
          ) : null}
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="order-brand-model">
            Merek/model (opsional)
          </Label.Root>
          <input
            id="order-brand-model"
            className="field__input"
            type="text"
            maxLength={MAX_ORDER_BRAND_MODEL_LENGTH}
            value={values.brandModel}
            placeholder="Misalnya Nike Air Force 1"
            onChange={(event) => updateField('brandModel', event.target.value)}
            disabled={saving}
          />
          {errors.brandModel ? (
            <p className="field__error" role="alert">
              {errors.brandModel}
            </p>
          ) : null}
        </div>
      </div>

      <label className="checkbox-field" htmlFor="order-loose-sole">
        <input
          id="order-loose-sole"
          type="checkbox"
          checked={values.looseSole}
          onChange={(event) => updateField('looseSole', event.target.checked)}
          disabled={saving}
        />
        <span>
          <span className="checkbox-field__title">Sol lepas</span>
          <span className="checkbox-field__hint">
            {settings.noLooseSole
              ? 'Brand belum menerima sepatu dengan sol lepas.'
              : 'Tandai bila sepatu memiliki sol lepas.'}
          </span>
        </span>
      </label>
      {errors.looseSole ? (
        <p className="field__error" role="alert">
          {errors.looseSole}
        </p>
      ) : null}

      <div className="field">
        <Label.Root className="field__label" htmlFor="order-condition">
          Kondisi/kerusakan awal
        </Label.Root>
        <textarea
          id="order-condition"
          className="field__textarea"
          rows={3}
          maxLength={MAX_ORDER_CONDITION_LENGTH}
          value={values.initialCondition}
          placeholder="Catat noda, robekan, perubahan warna, atau kerusakan lain."
          onChange={(event) => updateField('initialCondition', event.target.value)}
          disabled={saving}
        />
        {errors.initialCondition ? (
          <p className="field__error" role="alert">
            {errors.initialCondition}
          </p>
        ) : null}
      </div>

      <div className="form-grid">
        <div className="field">
          <Label.Root className="field__label" htmlFor="order-shoe-value">
            Nilai sepatu (Rp)
          </Label.Root>
          <input
            id="order-shoe-value"
            className="field__input"
            type="number"
            min="0"
            step="1"
            value={Number.isFinite(values.shoeValue) ? String(values.shoeValue) : ''}
            placeholder="Misalnya 500000"
            onChange={(event) =>
              updateField(
                'shoeValue',
                event.target.value === '' ? Number.NaN : Number(event.target.value),
              )
            }
            disabled={saving}
          />
          {errors.shoeValue ? (
            <p className="field__error" role="alert">
              {errors.shoeValue}
            </p>
          ) : null}
          <p className="form-hint">
            {seemsUnlimited
              ? 'Brand tidak menetapkan batas nilai sepatu.'
              : `Batas Brand: ${formatRupiah(settings.maxShoeValue)}.`}
          </p>
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="order-estimate">
            Estimasi selesai
          </Label.Root>
          <input
            id="order-estimate"
            className="field__input"
            type="date"
            value={values.estimatedCompletionDate}
            onChange={(event) => handleDateChange(event.target.value)}
            disabled={saving}
          />
          {errors.estimatedCompletionDate ? (
            <p className="field__error" role="alert">
              {errors.estimatedCompletionDate}
            </p>
          ) : null}
          <p className="form-hint">
            Terisi otomatis dari tanggal hari ini (zona waktu Brand) ditambah
            batas maksimum hari Layanan
            {settings.rainSeasonEnabled ? ' dan 1 hari musim hujan' : ''}. Bisa
            diedit manual.
          </p>
        </div>
      </div>

      <label className="checkbox-field" htmlFor="order-risk-approved">
        <input
          id="order-risk-approved"
          type="checkbox"
          checked={values.riskApproved}
          onChange={(event) => updateField('riskApproved', event.target.checked)}
          disabled={saving}
        />
        <span>
          <span className="checkbox-field__title">Persetujuan risiko</span>
          <span className="checkbox-field__hint">
            Pelanggan menyetujui risiko pengerjaan dan kondisi awal sepatu sudah
            dicatat.
          </span>
        </span>
      </label>
      {errors.riskApproved ? (
        <p className="field__error" role="alert">
          {errors.riskApproved}
        </p>
      ) : null}

      <div className="field">
        <Label.Root className="field__label" htmlFor="order-notes">
          Catatan (opsional)
        </Label.Root>
        <textarea
          id="order-notes"
          className="field__textarea"
          rows={2}
          maxLength={MAX_ORDER_NOTES_LENGTH}
          value={values.notes}
          placeholder="Catatan tambahan untuk pengerjaan Order ini."
          onChange={(event) => updateField('notes', event.target.value)}
          disabled={saving}
        />
        {errors.notes ? (
          <p className="field__error" role="alert">
            {errors.notes}
          </p>
        ) : null}
      </div>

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
