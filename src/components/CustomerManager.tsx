import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  EMPTY_CUSTOMER,
  MAX_CUSTOMER_ADDRESS_LENGTH,
  searchCustomers,
  validateCustomer,
  type Customer,
  type CustomerField,
} from '../lib/domain/customer';
import {
  createCustomer,
  fetchCustomers,
  updateCustomer,
} from '../lib/customer-data';
import { describeLoadError, isConfigError, isNetworkError } from '../lib/domain/sync';
import { getSupabaseClient } from '../lib/supabase';

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function CustomerManager() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [values, setValues] = useState<Customer>(EMPTY_CUSTOMER);
  const [errors, setErrors] = useState<Partial<Record<CustomerField, string>>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchCustomers(getSupabaseClient());
      setCustomers(data);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Daftar Pelanggan gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const filteredCustomers = useMemo(
    () => searchCustomers(customers, query),
    [customers, query],
  );

  const selectedCustomer =
    customers.find((customer) => customer.id === selectedId) ?? null;

  function updateField<K extends CustomerField>(field: K, value: Customer[K]) {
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
    setValues(EMPTY_CUSTOMER);
    setErrors({});
    setEditingId(null);
    setSubmitError(null);
  }

  function startEdit(customer: Customer) {
    if (!customer.id) {
      return;
    }

    setSelectedId(customer.id);
    setEditingId(customer.id);
    setValues({
      name: customer.name,
      waNumber: customer.waNumber,
      defaultAddress: customer.defaultAddress,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: Customer = {
      ...values,
      name: values.name.trim(),
      waNumber: values.waNumber.trim(),
      defaultAddress: values.defaultAddress.trim(),
    };
    const validation = validateCustomer(normalized);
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
        const saved = await updateCustomer(client, editingId, normalized);
        setCustomers((current) =>
          current
            .map((item) => (item.id === saved.id ? saved : item))
            .sort((a, b) => a.name.localeCompare(b.name)),
        );
        setNotice('Data Pelanggan tersimpan.');
      } else {
        const saved = await createCustomer(client, normalized);
        setCustomers((current) =>
          [...current, saved].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setSelectedId(saved.id ?? null);
        setNotice('Pelanggan ditambahkan.');
      }

      setValues(EMPTY_CUSTOMER);
      setErrors({});
      setEditingId(null);
    } catch (error) {
      setSubmitError(errorMessage(error, 'Gagal menyimpan Pelanggan. Coba lagi.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="customers-layout">
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Daftar Pelanggan</h2>
          <p>
            Kelola data Pelanggan Brand: nama, nomor WA, dan alamat default.
            Pelanggan tersimpan terpisah dari Order.
          </p>
        </div>

        <div className="field customer-search">
          <Label.Root className="field__label" htmlFor="customer-search">
            Cari Pelanggan
          </Label.Root>
          <input
            id="customer-search"
            className="field__input"
            type="search"
            value={query}
            placeholder="Cari nama atau nomor WA"
            onChange={(event) => setQuery(event.target.value)}
            disabled={loading || Boolean(loadError)}
          />
        </div>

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

        {loadError ? (
          <div className="form-error manager-error" role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => void loadCustomers()}
              disabled={loading}
            >
              Coba lagi
            </button>
          </div>
        ) : loading ? (
          <p className="form-hint" role="status">
            Memuat Pelanggan...
          </p>
        ) : customers.length === 0 ? (
          <p className="manager-empty">
            Belum ada Pelanggan. Tambahkan Pelanggan melalui formulir di bawah.
          </p>
        ) : filteredCustomers.length === 0 ? (
          <p className="manager-empty">
            Tidak ada Pelanggan yang cocok dengan pencarian.
          </p>
        ) : (
          <ul className="item-list">
            {filteredCustomers.map((customer) => (
              <li
                key={customer.id ?? customer.waNumber}
                className={`item-row customer-row${
                  selectedId === customer.id ? ' customer-row--selected' : ''
                }`}
              >
                <div className="item-row__main">
                  <div className="item-row__title">{customer.name}</div>
                  <p className="item-row__meta">WA {customer.waNumber}</p>
                  {customer.defaultAddress ? (
                    <p className="item-row__description">
                      {customer.defaultAddress}
                    </p>
                  ) : null}
                </div>
                <div className="item-row__actions">
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => setSelectedId(customer.id ?? null)}
                    disabled={!customer.id}
                  >
                    Detail
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => startEdit(customer)}
                    disabled={saving || !customer.id}
                  >
                    Ubah
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <form className="manager-form" onSubmit={handleSubmit} noValidate>
          <h3 className="manager-form__title">
            {editingId ? 'Ubah Pelanggan' : 'Tambah Pelanggan'}
          </h3>

          <div className="form-grid">
            <div className="field">
              <Label.Root className="field__label" htmlFor="customer-name">
                Nama Pelanggan
              </Label.Root>
              <input
                id="customer-name"
                className="field__input"
                type="text"
                value={values.name}
                placeholder="Misalnya Budi Santoso"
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
              <Label.Root className="field__label" htmlFor="customer-wa-number">
                Nomor WA
              </Label.Root>
              <input
                id="customer-wa-number"
                className="field__input"
                type="tel"
                value={values.waNumber}
                placeholder="Misalnya 081234567890"
                onChange={(event) => updateField('waNumber', event.target.value)}
                disabled={saving}
              />
              {errors.waNumber ? (
                <p className="field__error" role="alert">
                  {errors.waNumber}
                </p>
              ) : null}
            </div>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="customer-address">
              Alamat default (opsional)
            </Label.Root>
            <textarea
              id="customer-address"
              className="field__textarea"
              rows={3}
              maxLength={MAX_CUSTOMER_ADDRESS_LENGTH}
              value={values.defaultAddress}
              placeholder="Alamat yang biasa dipakai Pelanggan untuk antar-jemput."
              onChange={(event) =>
                updateField('defaultAddress', event.target.value)
              }
              disabled={saving}
            />
            {errors.defaultAddress ? (
              <p className="field__error" role="alert">
                {errors.defaultAddress}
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
                  : 'Tambah Pelanggan'}
            </button>
          </div>
        </form>
      </section>

      <section className="settings-card customer-detail">
        <div className="settings-card__header">
          <h2>Detail Pelanggan</h2>
          <p>Lihat data Pelanggan dan riwayat Order-nya.</p>
        </div>

        {selectedCustomer ? (
          <>
            <dl className="detail-list">
              <div>
                <dt>Nama Pelanggan</dt>
                <dd>{selectedCustomer.name}</dd>
              </div>
              <div>
                <dt>Nomor WA</dt>
                <dd>{selectedCustomer.waNumber}</dd>
              </div>
              <div>
                <dt>Alamat default</dt>
                <dd>{selectedCustomer.defaultAddress || 'Belum diisi'}</dd>
              </div>
            </dl>

            <section className="customer-history">
              <h3>Riwayat Order</h3>
              <p className="manager-empty">
                Belum ada Order untuk Pelanggan ini. Riwayat Order akan tampil
                di sini setelah fitur Order tersedia.
              </p>
            </section>
          </>
        ) : (
          <p className="manager-empty">
            Pilih Pelanggan dari daftar untuk melihat detail dan riwayat
            Order-nya.
          </p>
        )}
      </section>
    </div>
  );
}
