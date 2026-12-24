import { useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  MAX_PAYMENT_NOTE_LENGTH,
  PAYMENT_METHODS,
  validatePayment,
  type PaymentDraft,
  type PaymentField,
  type PaymentKind,
} from '../lib/domain/payment';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';

interface PaymentFormProps {
  pickupGroupId: string;
  defaultDate: string;
  submitLabel: string;
  onSubmit: (draft: PaymentDraft) => Promise<void> | void;
}

interface PaymentFormValues {
  kind: PaymentKind;
  nominal: number;
  paymentDate: string;
  method: string;
  note: string;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function emptyValues(defaultDate: string): PaymentFormValues {
  return {
    kind: 'payment',
    nominal: Number.NaN,
    paymentDate: defaultDate,
    method: 'Tunai',
    note: '',
  };
}

export function PaymentForm({
  pickupGroupId,
  defaultDate,
  submitLabel,
  onSubmit,
}: PaymentFormProps) {
  const [values, setValues] = useState<PaymentFormValues>(() =>
    emptyValues(defaultDate),
  );
  const [errors, setErrors] = useState<Partial<Record<PaymentField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function clearFieldError(field: PaymentField) {
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateField<K extends keyof PaymentFormValues>(
    field: K,
    value: PaymentFormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    clearFieldError(field as PaymentField);
    setFormError(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const draft: PaymentDraft = {
      pickupGroupId,
      kind: values.kind,
      nominal: values.nominal,
      paymentDate: values.paymentDate,
      method: values.method,
      note: values.note.trim(),
    };

    const validation = validatePayment(draft);
    setErrors(validation.errors);

    if (!validation.valid) {
      setFormError('Periksa kembali isian yang ditandai.');
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      await onSubmit(draft);
      setValues(emptyValues(defaultDate));
      setErrors({});
    } catch (error) {
      setFormError(errorMessage(error, 'Gagal menyimpan transaksi. Coba lagi.'));
    } finally {
      setSaving(false);
    }
  }

  const isRefund = values.kind === 'refund';

  return (
    <form className="manager-form payment-form" onSubmit={handleSubmit} noValidate>
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}

      <div className="form-grid">
        <div className="field">
          <Label.Root className="field__label" htmlFor="payment-kind">
            Jenis transaksi
          </Label.Root>
          <select
            id="payment-kind"
            className="field__input"
            value={values.kind}
            onChange={(event) =>
              updateField('kind', event.target.value as PaymentKind)
            }
            disabled={saving}
          >
            <option value="payment">Pembayaran</option>
            <option value="refund">Refund</option>
          </select>
          {errors.kind ? (
            <p className="field__error" role="alert">
              {errors.kind}
            </p>
          ) : null}
          <p className="form-hint">
            {isRefund
              ? 'Refund disimpan sebagai nominal negatif di ledger Pembayaran.'
              : 'Pembayaran disimpan sebagai nominal positif di ledger Pembayaran.'}
          </p>
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="payment-nominal">
            Nominal (Rp)
          </Label.Root>
          <input
            id="payment-nominal"
            className="field__input"
            type="number"
            min="1"
            step="1"
            value={Number.isFinite(values.nominal) ? String(values.nominal) : ''}
            placeholder="Misalnya 50000"
            onChange={(event) =>
              updateField(
                'nominal',
                event.target.value === '' ? Number.NaN : Number(event.target.value),
              )
            }
            disabled={saving}
          />
          {errors.nominal ? (
            <p className="field__error" role="alert">
              {errors.nominal}
            </p>
          ) : null}
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <Label.Root className="field__label" htmlFor="payment-date">
            Tanggal Pembayaran
          </Label.Root>
          <input
            id="payment-date"
            className="field__input"
            type="date"
            value={values.paymentDate}
            onChange={(event) => updateField('paymentDate', event.target.value)}
            disabled={saving}
          />
          {errors.paymentDate ? (
            <p className="field__error" role="alert">
              {errors.paymentDate}
            </p>
          ) : null}
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="payment-method">
            Metode Pembayaran
          </Label.Root>
          <select
            id="payment-method"
            className="field__input"
            value={values.method}
            onChange={(event) => updateField('method', event.target.value)}
            disabled={saving}
          >
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {method}
              </option>
            ))}
          </select>
          {errors.method ? (
            <p className="field__error" role="alert">
              {errors.method}
            </p>
          ) : null}
        </div>
      </div>

      <div className="field">
        <Label.Root className="field__label" htmlFor="payment-note">
          Catatan (opsional)
        </Label.Root>
        <textarea
          id="payment-note"
          className="field__textarea"
          rows={2}
          maxLength={MAX_PAYMENT_NOTE_LENGTH}
          value={values.note}
          placeholder="Catatan tambahan untuk transaksi ini."
          onChange={(event) => updateField('note', event.target.value)}
          disabled={saving}
        />
        {errors.note ? (
          <p className="field__error" role="alert">
            {errors.note}
          </p>
        ) : null}
      </div>

      <div className="manager-form__actions">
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
