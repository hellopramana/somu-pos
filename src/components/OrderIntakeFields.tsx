import { useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  MAX_ORDER_BRAND_MODEL_LENGTH,
  MAX_ORDER_CONDITION_LENGTH,
  MAX_ORDER_MATERIAL_LENGTH,
  MAX_ORDER_NOTES_LENGTH,
  defaultEstimatedCompletionDate,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import {
  formatRupiah,
  serviceEstimateLabel,
  type Service,
  type ServiceKind,
} from '../lib/domain/service';

const SNAPSHOT_SERVICE_ID = '__snapshot__';

interface OrderIntakeFieldsProps {
  settings: BrandSettings;
  services: Service[];
  values: OrderIntakeDraft;
  errors: Partial<Record<OrderField, string>>;
  snapshotOption?: { name: string; price: number; kind?: ServiceKind } | null;
  allowSnapshotSelection?: boolean;
  idPrefix?: string;
  disabled?: boolean;
  onChange: (values: OrderIntakeDraft, changedFields: OrderField[]) => void;
}

export function OrderIntakeFields({
  settings,
  services,
  values,
  errors,
  snapshotOption = null,
  allowSnapshotSelection = false,
  idPrefix = 'order',
  disabled = false,
  onChange,
}: OrderIntakeFieldsProps) {
  const [estimatedEdited, setEstimatedEdited] = useState(false);
  const snapshotLocked = Boolean(snapshotOption) && !allowSnapshotSelection;

  function updateField<K extends OrderField>(
    field: K,
    value: OrderIntakeDraft[K],
  ) {
    onChange({ ...values, [field]: value }, [field]);
  }

  function selectedServiceMaxDays(serviceId: string): number | null {
    if (serviceId === SNAPSHOT_SERVICE_ID) {
      return null;
    }

    return (
      services.find((service) => service.id === serviceId)?.maxDays ?? null
    );
  }

  function handleServiceChange(serviceId: string) {
    const maxDays = selectedServiceMaxDays(serviceId);
    const next: OrderIntakeDraft = { ...values, serviceId };
    const changedFields: OrderField[] = [
      'serviceId',
      'estimatedCompletionDate',
    ];

    if (!estimatedEdited && maxDays !== null) {
      next.estimatedCompletionDate = defaultEstimatedCompletionDate({
        now: new Date(),
        timezone: settings.timezone,
        maxDays,
        rainSeasonEnabled: settings.rainSeasonEnabled,
      });
    }

    onChange(next, changedFields);
  }

  function handleDateChange(value: string) {
    setEstimatedEdited(true);
    onChange({ ...values, estimatedCompletionDate: value }, [
      'estimatedCompletionDate',
    ]);
  }

  return (
    <>
      <div className="field">
        <Label.Root className="field__label" htmlFor={`${idPrefix}-service`}>
          Layanan
        </Label.Root>
        <select
          id={`${idPrefix}-service`}
          className="field__input"
          value={values.serviceId}
          onChange={(event) => handleServiceChange(event.target.value)}
          disabled={disabled || snapshotLocked}
        >
          <option value="">Pilih Layanan</option>
          {snapshotOption ? (
            <option value={SNAPSHOT_SERVICE_ID}>
              {snapshotOption.name}
              {snapshotOption.kind === 'package' ? ' (Paket)' : ''} —{' '}
              {formatRupiah(snapshotOption.price)} (snapshot saat ini)
            </option>
          ) : null}
          {snapshotLocked
            ? null
            : services.map((service) => (
                <option
                  key={service.id ?? service.name}
                  value={service.id ?? ''}
                >
                  {service.name}
                  {service.kind === 'package' ? ' (Paket)' : ''} —{' '}
                  {formatRupiah(service.price)} — estimasi{' '}
                  {serviceEstimateLabel(service)}
                </option>
              ))}
        </select>
        {errors.serviceId ? (
          <p className="field__error" role="alert">
            {errors.serviceId}
          </p>
        ) : null}
        {!snapshotLocked && services.length === 0 ? (
          <p className="form-hint">
            {snapshotOption
              ? 'Belum ada Layanan/Paket lain di Pengaturan.'
              : 'Belum ada Layanan. Tambahkan Layanan di halaman Pengaturan.'}
          </p>
        ) : null}
        <p className="form-hint">
          {snapshotOption && allowSnapshotSelection
            ? 'Pilih snapshot saat ini untuk mempertahankan nama, harga, dan jenis Layanan Order ini, atau pilih Layanan/Paket dari daftar untuk memakai data terbaru di Pengaturan.'
            : 'Nama dan harga Layanan disimpan saat Order dibuat, jadi perubahan Layanan di Pengaturan tidak mengubah Order ini.'}
        </p>
      </div>

      <div className="form-grid">
        <div className="field">
          <Label.Root
            className="field__label"
            htmlFor={`${idPrefix}-material`}
          >
            Bahan
          </Label.Root>
          <input
            id={`${idPrefix}-material`}
            className="field__input"
            type="text"
            maxLength={MAX_ORDER_MATERIAL_LENGTH}
            value={values.material}
            placeholder="Misalnya kanvas, mesh, kulit"
            onChange={(event) => updateField('material', event.target.value)}
            disabled={disabled}
          />
          {errors.material ? (
            <p className="field__error" role="alert">
              {errors.material}
            </p>
          ) : null}
        </div>

        <div className="field">
          <Label.Root
            className="field__label"
            htmlFor={`${idPrefix}-brand-model`}
          >
            Merek/model (opsional)
          </Label.Root>
          <input
            id={`${idPrefix}-brand-model`}
            className="field__input"
            type="text"
            maxLength={MAX_ORDER_BRAND_MODEL_LENGTH}
            value={values.brandModel}
            placeholder="Misalnya Nike Air Force 1"
            onChange={(event) => updateField('brandModel', event.target.value)}
            disabled={disabled}
          />
          {errors.brandModel ? (
            <p className="field__error" role="alert">
              {errors.brandModel}
            </p>
          ) : null}
        </div>
      </div>

      <label className="checkbox-field" htmlFor={`${idPrefix}-loose-sole`}>
        <input
          id={`${idPrefix}-loose-sole`}
          type="checkbox"
          checked={values.looseSole}
          onChange={(event) => updateField('looseSole', event.target.checked)}
          disabled={disabled}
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
        <Label.Root
          className="field__label"
          htmlFor={`${idPrefix}-condition`}
        >
          Kondisi/kerusakan awal
        </Label.Root>
        <textarea
          id={`${idPrefix}-condition`}
          className="field__textarea"
          rows={3}
          maxLength={MAX_ORDER_CONDITION_LENGTH}
          value={values.initialCondition}
          placeholder="Catat noda, robekan, perubahan warna, atau kerusakan lain."
          onChange={(event) =>
            updateField('initialCondition', event.target.value)
          }
          disabled={disabled}
        />
        {errors.initialCondition ? (
          <p className="field__error" role="alert">
            {errors.initialCondition}
          </p>
        ) : null}
      </div>

      <div className="field">
        <Label.Root className="field__label" htmlFor={`${idPrefix}-estimate`}>
          Estimasi selesai
        </Label.Root>
        <input
          id={`${idPrefix}-estimate`}
          className="field__input"
          type="date"
          value={values.estimatedCompletionDate}
          onChange={(event) => handleDateChange(event.target.value)}
          disabled={disabled}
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

      <label className="checkbox-field" htmlFor={`${idPrefix}-risk-approved`}>
        <input
          id={`${idPrefix}-risk-approved`}
          type="checkbox"
          checked={values.riskApproved}
          onChange={(event) => updateField('riskApproved', event.target.checked)}
          disabled={disabled}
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
        <Label.Root className="field__label" htmlFor={`${idPrefix}-notes`}>
          Catatan (opsional)
        </Label.Root>
        <textarea
          id={`${idPrefix}-notes`}
          className="field__textarea"
          rows={2}
          maxLength={MAX_ORDER_NOTES_LENGTH}
          value={values.notes}
          placeholder="Catatan tambahan untuk pengerjaan Order ini."
          onChange={(event) => updateField('notes', event.target.value)}
          disabled={disabled}
        />
        {errors.notes ? (
          <p className="field__error" role="alert">
            {errors.notes}
          </p>
        ) : null}
      </div>
    </>
  );
}
