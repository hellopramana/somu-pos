import { useCallback, useEffect, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  DISCOUNT_TYPES,
  discountTypeLabel,
  emptyPromo,
  formatPromoDiscount,
  formatPromoPeriod,
  validatePromo,
  type DiscountType,
  type Promo,
  type PromoField,
} from '../lib/domain/promo';
import { describeLoadError, isConfigError, isNetworkError } from '../lib/domain/sync';
import {
  createPromo,
  deletePromo,
  fetchPromos,
  updatePromo,
} from '../lib/promo-data';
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

export function PromoManager() {
  const [promos, setPromos] = useState<Promo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<Promo>(emptyPromo);
  const [errors, setErrors] = useState<Partial<Record<PromoField, string>>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPromos = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchPromos(getSupabaseClient());
      setPromos(data);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Daftar Promo gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPromos();
  }, [loadPromos]);

  function updateField<K extends PromoField>(field: K, value: Promo[K]) {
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
    setValues(emptyPromo());
    setErrors({});
    setEditingId(null);
    setSubmitError(null);
  }

  function startEdit(promo: Promo) {
    if (!promo.id) {
      return;
    }

    setEditingId(promo.id);
    setValues({
      name: promo.name,
      discountType: promo.discountType,
      discountValue: promo.discountValue,
      validFrom: promo.validFrom,
      validTo: promo.validTo,
      active: promo.active,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: Promo = {
      ...values,
      name: values.name.trim(),
    };
    const validation = validatePromo(normalized);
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
        const saved = await updatePromo(client, editingId, normalized);
        setPromos((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        );
        setNotice('Promo tersimpan.');
      } else {
        const saved = await createPromo(client, normalized);
        setPromos((current) => [...current, saved]);
        setNotice('Promo ditambahkan.');
      }

      setValues(emptyPromo());
      setErrors({});
      setEditingId(null);
    } catch (error) {
      setSubmitError(errorMessage(error, 'Gagal menyimpan Promo. Coba lagi.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(promo: Promo) {
    if (!promo.id) {
      return;
    }

    const confirmed = window.confirm(`Hapus Promo "${promo.name}"?`);
    if (!confirmed) {
      return;
    }

    setDeletingId(promo.id);
    setSubmitError(null);
    setNotice(null);

    try {
      await deletePromo(getSupabaseClient(), promo.id);
      setPromos((current) => current.filter((item) => item.id !== promo.id));
      if (editingId === promo.id) {
        resetForm();
      }
      setNotice('Promo dihapus.');
    } catch (error) {
      setSubmitError(errorMessage(error, 'Gagal menghapus Promo. Coba lagi.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="settings-card">
      <div className="settings-card__header">
        <h2>Promo</h2>
        <p>
          Kelola Promo Brand beserta tipe diskon dan periode berlakunya. Promo
          nonaktif atau di luar periode tidak berlaku saat membuat Order.
        </p>
      </div>

      {loadError ? (
        <div className="form-error manager-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => void loadPromos()}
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
          Memuat Promo...
        </p>
      ) : promos.length === 0 ? (
        <p className="manager-empty">Belum ada Promo.</p>
      ) : (
        <ul className="item-list">
          {promos.map((promo) => (
            <li key={promo.id ?? promo.name} className="item-row">
              <div className="item-row__main">
                <div className="item-row__title">
                  {promo.name}
                  <span className="item-row__badge">
                    {formatPromoDiscount(promo)}
                  </span>
                  <span
                    className={`item-row__badge${
                      promo.active ? '' : ' item-row__badge--muted'
                    }`}
                  >
                    {promo.active ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>
                <p className="item-row__meta">
                  Diskon {discountTypeLabel(promo.discountType)} ·{' '}
                  {formatPromoPeriod(promo)}
                </p>
              </div>
              <div className="item-row__actions">
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => startEdit(promo)}
                  disabled={saving || deletingId !== null}
                >
                  Ubah
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small button--danger"
                  onClick={() => void handleDelete(promo)}
                  disabled={saving || deletingId !== null}
                >
                  {deletingId === promo.id ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="manager-form" onSubmit={handleSubmit} noValidate>
        <h3 className="manager-form__title">
          {editingId ? 'Ubah Promo' : 'Tambah Promo'}
        </h3>

        <div className="field">
          <Label.Root className="field__label" htmlFor="promo-name">
            Nama Promo
          </Label.Root>
          <input
            id="promo-name"
            className="field__input"
            type="text"
            value={values.name}
            placeholder="Misalnya Diskon Awal Tahun"
            onChange={(event) => updateField('name', event.target.value)}
            disabled={saving}
          />
          {errors.name ? (
            <p className="field__error" role="alert">
              {errors.name}
            </p>
          ) : null}
        </div>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="promo-discount-type">
              Tipe diskon
            </Label.Root>
            <select
              id="promo-discount-type"
              className="field__input"
              value={values.discountType}
              onChange={(event) =>
                updateField('discountType', event.target.value as DiscountType)
              }
              disabled={saving}
            >
              {DISCOUNT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {discountTypeLabel(type)}
                </option>
              ))}
            </select>
            {errors.discountType ? (
              <p className="field__error" role="alert">
                {errors.discountType}
              </p>
            ) : null}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="promo-discount-value">
              {values.discountType === 'percent'
                ? 'Nilai diskon (persen)'
                : 'Nilai diskon (Rp)'}
            </Label.Root>
            <input
              id="promo-discount-value"
              className="field__input"
              type="number"
              min="1"
              step="1"
              value={numberValue(values.discountValue)}
              placeholder={values.discountType === 'percent' ? 'Misalnya 10' : 'Misalnya 20000'}
              onChange={(event) =>
                updateField('discountValue', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            {errors.discountValue ? (
              <p className="field__error" role="alert">
                {errors.discountValue}
              </p>
            ) : (
              <p className="form-hint">
                {values.discountType === 'percent'
                  ? 'Isi angka bulat 1 sampai 100.'
                  : 'Isi angka bulat lebih dari 0.'}
              </p>
            )}
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="promo-valid-from">
              Tanggal mulai (opsional)
            </Label.Root>
            <input
              id="promo-valid-from"
              className="field__input"
              type="date"
              value={values.validFrom ?? ''}
              onChange={(event) =>
                updateField('validFrom', event.target.value || null)
              }
              disabled={saving}
            />
            {errors.validFrom ? (
              <p className="field__error" role="alert">
                {errors.validFrom}
              </p>
            ) : (
              <p className="form-hint">Kosongkan jika berlaku tanpa batas awal.</p>
            )}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="promo-valid-to">
              Tanggal selesai (opsional)
            </Label.Root>
            <input
              id="promo-valid-to"
              className="field__input"
              type="date"
              value={values.validTo ?? ''}
              onChange={(event) =>
                updateField('validTo', event.target.value || null)
              }
              disabled={saving}
            />
            {errors.validTo ? (
              <p className="field__error" role="alert">
                {errors.validTo}
              </p>
            ) : (
              <p className="form-hint">Kosongkan jika berlaku tanpa batas akhir.</p>
            )}
          </div>
        </div>

        <label className="checkbox-field" htmlFor="promo-active">
          <input
            id="promo-active"
            type="checkbox"
            checked={values.active}
            onChange={(event) => updateField('active', event.target.checked)}
            disabled={saving}
          />
          <span>
            <span className="checkbox-field__title">Promo aktif</span>
            <span className="checkbox-field__hint">
              Promo hanya berlaku saat aktif dan berada dalam periode tanggalnya.
            </span>
          </span>
        </label>
        {errors.active ? (
          <p className="field__error" role="alert">
            {errors.active}
          </p>
        ) : null}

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
                : 'Tambah Promo'}
          </button>
        </div>
      </form>
    </section>
  );
}
