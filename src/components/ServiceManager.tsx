import { useCallback, useEffect, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  EMPTY_SERVICE,
  MAX_SERVICE_DESCRIPTION_LENGTH,
  SERVICE_KINDS,
  formatRupiah,
  serviceEstimateLabel,
  serviceKindLabel,
  validateService,
  type Service,
  type ServiceField,
  type ServiceKind,
} from '../lib/domain/service';
import {
  createService,
  deleteService,
  fetchServices,
  updateService,
} from '../lib/service-data';
import { describeLoadError, isConfigError, isNetworkError } from '../lib/domain/sync';
import { getSupabaseClient } from '../lib/supabase';

function numberValue(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

function parseNumber(value: string): number {
  return value === '' ? Number.NaN : Number(value);
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function ServiceManager() {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Service>(EMPTY_SERVICE);
  const [errors, setErrors] = useState<Partial<Record<ServiceField, string>>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadServices = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchServices(getSupabaseClient());
      setServices(data);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Daftar Layanan gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  function updateField<K extends ServiceField>(field: K, value: Service[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
    setSubmitError(null);
    setNotice(null);
  }

  function resetForm() {
    setValues(EMPTY_SERVICE);
    setErrors({});
    setEditingId(null);
    setSubmitError(null);
  }

  function startEdit(service: Service) {
    if (!service.id) {
      return;
    }

    setEditingId(service.id);
    setValues({
      kind: service.kind,
      name: service.name,
      price: service.price,
      minDays: service.minDays,
      maxDays: service.maxDays,
      description: service.description,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: Service = {
      ...values,
      name: values.name.trim(),
      description: values.description.trim(),
    };
    const validation = validateService(normalized);
    setErrors(validation.errors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian yang ditandai.');
      return;
    }

    setSaving(true);
    setSubmitError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();

      if (editingId) {
        const saved = await updateService(client, editingId, normalized);
        setServices((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        );
        setNotice('Layanan tersimpan.');
      } else {
        const saved = await createService(client, normalized);
        setServices((current) => [...current, saved]);
        setNotice('Layanan ditambahkan.');
      }

      setValues(EMPTY_SERVICE);
      setErrors({});
      setEditingId(null);
    } catch (error) {
      setSubmitError(errorMessage(error, 'Gagal menyimpan Layanan. Coba lagi.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(service: Service) {
    if (!service.id) {
      return;
    }

    const confirmed = window.confirm(`Hapus Layanan "${service.name}"?`);
    if (!confirmed) {
      return;
    }

    setDeletingId(service.id);
    setSubmitError(null);
    setNotice(null);

    try {
      await deleteService(getSupabaseClient(), service.id);
      setServices((current) =>
        current.filter((item) => item.id !== service.id),
      );
      if (editingId === service.id) {
        resetForm();
      }
      setNotice('Layanan dihapus.');
    } catch (error) {
      setSubmitError(errorMessage(error, 'Gagal menghapus Layanan. Coba lagi.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="settings-card">
      <div className="settings-card__header">
        <h2>Layanan</h2>
        <p>
          Kelola daftar Layanan beserta harga dan estimasi harinya. Perubahan
          tidak mengubah Order lama.
        </p>
      </div>

      {loadError ? (
        <div className="form-error manager-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => void loadServices()}
            disabled={loading}
          >
            Coba lagi
          </button>
        </div>
      ) : null}

      {submitError ? (
        <p className="form-error" role="alert">
          {submitError}
        </p>
      ) : null}

      {notice ? (
        <p className="form-notice" role="status">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <p className="form-hint" role="status">
          Memuat Layanan...
        </p>
      ) : services.length === 0 ? (
        <p className="manager-empty">Belum ada Layanan.</p>
      ) : (
        <ul className="item-list">
          {services.map((service) => (
            <li key={service.id ?? service.name} className="item-row">
              <div className="item-row__main">
                <div className="item-row__title">
                  {service.name}
                  {service.kind === 'package' ? (
                    <span className="item-row__badge item-row__badge--warning">
                      Paket
                    </span>
                  ) : null}
                  <span className="item-row__badge">
                    {formatRupiah(service.price)}
                  </span>
                </div>
                <p className="item-row__meta">
                  Estimasi {serviceEstimateLabel(service)}
                </p>
                {service.description ? (
                  <p className="item-row__description">{service.description}</p>
                ) : null}
              </div>
              <div className="item-row__actions">
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => startEdit(service)}
                  disabled={saving || deletingId !== null}
                >
                  Ubah
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small button--danger"
                  onClick={() => void handleDelete(service)}
                  disabled={saving || deletingId !== null}
                >
                  {deletingId === service.id ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="manager-form" onSubmit={handleSubmit} noValidate>
        <h3 className="manager-form__title">
          {editingId ? 'Ubah Layanan' : 'Tambah Layanan'}
        </h3>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="service-name">
              Nama Layanan
            </Label.Root>
            <input
              id="service-name"
              className="field__input"
              type="text"
              value={values.name}
              placeholder="Misalnya Standard Clean"
              onChange={(event) => updateField('name', event.target.value)}
              disabled={saving}
            />
            {errors.name ? (
              <p className="field__error" role="alert">
                {errors.name}
              </p>
            ) : null}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="service-kind">
              Jenis
            </Label.Root>
            <select
              id="service-kind"
              className="field__input"
              value={values.kind}
              onChange={(event) =>
                updateField('kind', event.target.value as ServiceKind)
              }
              disabled={saving}
            >
              {SERVICE_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {serviceKindLabel(kind)}
                </option>
              ))}
            </select>
            {errors.kind ? (
              <p className="field__error" role="alert">
                {errors.kind}
              </p>
            ) : null}
            <p className="form-hint">
              Paket adalah Layanan khusus untuk satu pasang sepatu dengan harga
              dan estimasi selesai sendiri.
            </p>
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="service-price">
              Harga (Rp)
            </Label.Root>
            <input
              id="service-price"
              className="field__input"
              type="number"
              min="0"
              step="1"
              value={numberValue(values.price)}
              onChange={(event) =>
                updateField('price', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            {errors.price ? (
              <p className="field__error" role="alert">
                {errors.price}
              </p>
            ) : null}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="service-min-days">
              Estimasi hari minimum
            </Label.Root>
            <input
              id="service-min-days"
              className="field__input"
              type="number"
              min="1"
              step="1"
              value={numberValue(values.minDays)}
              onChange={(event) =>
                updateField('minDays', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            {errors.minDays ? (
              <p className="field__error" role="alert">
                {errors.minDays}
              </p>
            ) : null}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="service-max-days">
              Estimasi hari maksimum
            </Label.Root>
            <input
              id="service-max-days"
              className="field__input"
              type="number"
              min="1"
              step="1"
              value={numberValue(values.maxDays)}
              onChange={(event) =>
                updateField('maxDays', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            {errors.maxDays ? (
              <p className="field__error" role="alert">
                {errors.maxDays}
              </p>
            ) : null}
          </div>
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="service-description">
            Deskripsi (opsional)
          </Label.Root>
          <textarea
            id="service-description"
            className="field__textarea"
            rows={3}
            maxLength={MAX_SERVICE_DESCRIPTION_LENGTH}
            value={values.description}
            placeholder="Jelaskan cakupan perawatan Layanan ini."
            onChange={(event) => updateField('description', event.target.value)}
            disabled={saving}
          />
          {errors.description ? (
            <p className="field__error" role="alert">
              {errors.description}
            </p>
          ) : null}
        </div>

        <div className="manager-form__actions">
          {editingId ? (
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={resetForm}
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
            {saving
              ? 'Menyimpan...'
              : editingId
                ? 'Simpan perubahan'
                : 'Tambah Layanan'}
          </button>
        </div>
      </form>
    </section>
  );
}
