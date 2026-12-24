import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import { DEFAULT_TIMEZONE } from '../lib/domain/brand';
import {
  MAX_EXPENSE_DESCRIPTION_LENGTH,
  customPeriodError,
  emptyExpense,
  filterExpensesByPeriod,
  formatExpenseDate,
  formatFinanceRupiah,
  resolveReportPeriod,
  sortExpensesNewestFirst,
  summarizeFinance,
  validateExpense,
  type Expense,
  type ExpenseField,
  type ReportPeriodKind,
} from '../lib/domain/finance';
import { localDateInTimeZone } from '../lib/domain/order';
import type { Payment } from '../lib/domain/payment';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import {
  createExpense,
  deleteExpense,
  fetchExpenses,
  updateExpense,
} from '../lib/expense-data';
import { fetchPayments } from '../lib/payment-data';
import { getSupabaseClient } from '../lib/supabase';

const PERIOD_OPTIONS: { kind: ReportPeriodKind; label: string }[] = [
  { kind: 'today', label: 'Hari ini' },
  { kind: 'week', label: 'Minggu ini' },
  { kind: 'month', label: 'Bulan ini' },
  { kind: 'custom', label: 'Rentang tanggal' },
];

interface FinanceManagerProps {
  settings: BrandSettings;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function FinanceManager({ settings }: FinanceManagerProps) {
  const timezone = settings.timezone?.trim() || DEFAULT_TIMEZONE;
  const [now] = useState(() => new Date());
  const [today] = useState(() => localDateInTimeZone(new Date(), timezone));
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [periodKind, setPeriodKind] = useState<ReportPeriodKind>('today');
  const [customStart, setCustomStart] = useState(today);
  const [customEnd, setCustomEnd] = useState(today);
  const [values, setValues] = useState<Expense>(() => emptyExpense(today));
  const [errors, setErrors] = useState<Partial<Record<ExpenseField, string>>>(
    {},
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [paymentList, expenseList] = await Promise.all([
        fetchPayments(client),
        fetchExpenses(client),
      ]);
      setPayments(paymentList);
      setExpenses(expenseList);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Data Keuangan gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const period = useMemo(
    () =>
      resolveReportPeriod(periodKind, {
        now,
        timezone,
        customStart,
        customEnd,
      }),
    [periodKind, now, timezone, customStart, customEnd],
  );

  const customError =
    periodKind === 'custom' ? customPeriodError(customStart, customEnd) : null;

  const summary = useMemo(() => {
    if (!period) {
      return null;
    }

    return summarizeFinance({ payments, expenses, period });
  }, [payments, expenses, period]);

  const visibleExpenses = useMemo(() => {
    const filtered = period
      ? filterExpensesByPeriod(expenses, period)
      : expenses;
    return sortExpensesNewestFirst(filtered);
  }, [expenses, period]);

  function updateField<K extends ExpenseField>(field: K, value: Expense[K]) {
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
    setValues(emptyExpense(today));
    setErrors({});
    setEditingId(null);
    setSubmitError(null);
  }

  function startEdit(expense: Expense) {
    if (!expense.id) {
      return;
    }

    setEditingId(expense.id);
    setValues({
      expenseDate: expense.expenseDate,
      amount: expense.amount,
      description: expense.description,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: Expense = {
      ...values,
      description: values.description.trim(),
    };
    const validation = validateExpense(normalized);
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
        const saved = await updateExpense(client, editingId, normalized);
        setExpenses((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        );
        setNotice('Pengeluaran tersimpan.');
      } else {
        const saved = await createExpense(client, normalized);
        setExpenses((current) => [...current, saved]);
        setNotice('Pengeluaran ditambahkan.');
      }

      setValues(emptyExpense(today));
      setErrors({});
      setEditingId(null);
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menyimpan Pengeluaran. Coba lagi.'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(expense: Expense) {
    if (!expense.id) {
      return;
    }

    const confirmed = window.confirm(
      `Hapus Pengeluaran "${expense.description}"?`,
    );
    if (!confirmed) {
      return;
    }

    setDeletingId(expense.id);
    setSubmitError(null);
    setNotice(null);

    try {
      await deleteExpense(getSupabaseClient(), expense.id);
      setExpenses((current) =>
        current.filter((item) => item.id !== expense.id),
      );
      if (editingId === expense.id) {
        resetForm();
      }
      setNotice('Pengeluaran dihapus.');
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menghapus Pengeluaran. Coba lagi.'),
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="finance-layout">
      <div className="finance-column">
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Ringkasan Keuangan</h2>
            <p>
              Omset dihitung dari transaksi Pembayaran termasuk Refund,
              Pengeluaran dari catatan Pengeluaran, dan Laba kotor adalah Omset
              dikurangi Pengeluaran pada periode yang sama.
            </p>
          </div>

          {loadError ? (
            <div className="form-error manager-error" role="alert">
              <p>{loadError}</p>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => void loadData()}
                disabled={loading}
              >
                Coba lagi
              </button>
            </div>
          ) : loading ? (
            <p className="form-hint" role="status">
              Memuat data Keuangan...
            </p>
          ) : (
            <>
              <div className="period-filter">
                <div
                  className="period-tabs"
                  role="group"
                  aria-label="Filter periode laporan"
                >
                  {PERIOD_OPTIONS.map((option) => (
                    <button
                      key={option.kind}
                      type="button"
                      className={`button button--small${
                        periodKind === option.kind
                          ? ' button--primary'
                          : ' button--ghost'
                      }`}
                      aria-pressed={periodKind === option.kind}
                      onClick={() => setPeriodKind(option.kind)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                {periodKind === 'custom' ? (
                  <div className="form-grid">
                    <div className="field">
                      <Label.Root
                        className="field__label"
                        htmlFor="finance-start-date"
                      >
                        Tanggal awal
                      </Label.Root>
                      <input
                        id="finance-start-date"
                        className="field__input"
                        type="date"
                        value={customStart}
                        onChange={(event) => setCustomStart(event.target.value)}
                        disabled={saving}
                      />
                    </div>
                    <div className="field">
                      <Label.Root
                        className="field__label"
                        htmlFor="finance-end-date"
                      >
                        Tanggal akhir
                      </Label.Root>
                      <input
                        id="finance-end-date"
                        className="field__input"
                        type="date"
                        value={customEnd}
                        onChange={(event) => setCustomEnd(event.target.value)}
                        disabled={saving}
                      />
                    </div>
                  </div>
                ) : null}

                {customError ? (
                  <p className="field__error" role="alert">
                    {customError}
                  </p>
                ) : period ? (
                  <p className="form-hint">
                    Periode {formatExpenseDate(period.start)} sampai{' '}
                    {formatExpenseDate(period.end)}.
                  </p>
                ) : null}
              </div>

              <dl className="finance-summary">
                <div>
                  <dt>Omset</dt>
                  <dd>{summary ? formatFinanceRupiah(summary.omset) : '—'}</dd>
                </div>
                <div>
                  <dt>Pengeluaran</dt>
                  <dd>
                    {summary
                      ? formatFinanceRupiah(summary.pengeluaran)
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Laba kotor</dt>
                  <dd
                    className={
                      summary && summary.labaKotor < 0
                        ? 'finance-summary__value--negative'
                        : undefined
                    }
                  >
                    {summary ? formatFinanceRupiah(summary.labaKotor) : '—'}
                  </dd>
                </div>
              </dl>
            </>
          )}
        </section>

        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Kelola Pengeluaran</h2>
            <p>
              Catat biaya operasional Brand: tanggal, nominal, dan deskripsi
              Pengeluaran.
            </p>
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

          <form className="manager-form finance-form" onSubmit={handleSubmit} noValidate>
            <h3 className="manager-form__title">
              {editingId ? 'Ubah Pengeluaran' : 'Tambah Pengeluaran'}
            </h3>

            <div className="form-grid">
              <div className="field">
                <Label.Root
                  className="field__label"
                  htmlFor="expense-date"
                >
                  Tanggal Pengeluaran
                </Label.Root>
                <input
                  id="expense-date"
                  className="field__input"
                  type="date"
                  value={values.expenseDate}
                  onChange={(event) =>
                    updateField('expenseDate', event.target.value)
                  }
                  disabled={saving}
                />
                {errors.expenseDate ? (
                  <p className="field__error" role="alert">
                    {errors.expenseDate}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <Label.Root
                  className="field__label"
                  htmlFor="expense-amount"
                >
                  Nominal (Rp)
                </Label.Root>
                <input
                  id="expense-amount"
                  className="field__input"
                  type="number"
                  min="1"
                  step="1"
                  value={
                    Number.isFinite(values.amount) ? String(values.amount) : ''
                  }
                  placeholder="Misalnya 25000"
                  onChange={(event) =>
                    updateField(
                      'amount',
                      event.target.value === ''
                        ? Number.NaN
                        : Number(event.target.value),
                    )
                  }
                  disabled={saving}
                />
                {errors.amount ? (
                  <p className="field__error" role="alert">
                    {errors.amount}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="field">
              <Label.Root
                className="field__label"
                htmlFor="expense-description"
              >
                Deskripsi
              </Label.Root>
              <textarea
                id="expense-description"
                className="field__textarea"
                rows={2}
                maxLength={MAX_EXPENSE_DESCRIPTION_LENGTH}
                value={values.description}
                placeholder="Misalnya beli sabun pembersih"
                onChange={(event) =>
                  updateField('description', event.target.value)
                }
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
                    : 'Tambah Pengeluaran'}
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Daftar Pengeluaran</h2>
          <p>
            {period
              ? 'Pengeluaran yang tercatat pada periode terpilih.'
              : 'Pengeluaran yang tercatat di Brand ini.'}
          </p>
        </div>

        {loading ? (
          <p className="form-hint" role="status">
            Memuat Pengeluaran...
          </p>
        ) : loadError ? (
          <p className="manager-empty">
            Daftar Pengeluaran belum bisa ditampilkan. Gunakan tombol "Coba
            lagi" di Ringkasan Keuangan.
          </p>
        ) : visibleExpenses.length === 0 ? (
          <p className="manager-empty">
            {period
              ? 'Belum ada Pengeluaran pada periode ini.'
              : 'Belum ada Pengeluaran. Tambahkan melalui formulir.'}
          </p>
        ) : (
          <ul className="item-list">
            {visibleExpenses.map((expense) => (
              <li
                key={expense.id ?? `${expense.expenseDate}-${expense.description}`}
                className="item-row"
              >
                <div className="item-row__main">
                  <div className="item-row__title">
                    {formatFinanceRupiah(expense.amount)}
                  </div>
                  <p className="item-row__meta">
                    {formatExpenseDate(expense.expenseDate)}
                  </p>
                  <p className="item-row__description">{expense.description}</p>
                </div>
                <div className="item-row__actions">
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => startEdit(expense)}
                    disabled={saving || deletingId === expense.id || !expense.id}
                  >
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => void handleDelete(expense)}
                    disabled={saving || deletingId === expense.id || !expense.id}
                  >
                    {deletingId === expense.id ? 'Menghapus...' : 'Hapus'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
