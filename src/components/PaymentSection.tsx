import {
  formatPaymentDate,
  sortPaymentsNewestFirst,
  type Payment,
  type PaymentDraft,
  type PaymentSummary,
} from '../lib/domain/payment';
import { formatRupiah } from '../lib/domain/service';
import { PaymentForm } from './PaymentForm';

interface PaymentSectionProps {
  pickupGroupId: string;
  summary: PaymentSummary | null;
  payments: Payment[];
  defaultDate: string;
  notice?: string | null;
  onSubmit: (draft: PaymentDraft) => Promise<void> | void;
}

export function PaymentSection({
  pickupGroupId,
  summary,
  payments,
  defaultDate,
  notice,
  onSubmit,
}: PaymentSectionProps) {
  const sortedPayments = sortPaymentsNewestFirst(payments);

  return (
    <>
      <section className="customer-history">
        <h3>Pembayaran</h3>
        {summary ? (
          <>
            <div className="order-detail__title">
              <div className="item-row__title">
                Status pembayaran
                <span
                  className="item-row__badge payment-status"
                  data-status={summary.status}
                >
                  {summary.status}
                </span>
              </div>
            </div>
            <dl className="detail-list">
              <div>
                <dt>Total tagihan</dt>
                <dd>{formatRupiah(summary.totalTagihan)}</dd>
              </div>
              <div>
                <dt>Sisa tagihan</dt>
                <dd>{formatRupiah(summary.sisaTagihan)}</dd>
              </div>
              <div>
                <dt>Status pembayaran</dt>
                <dd>
                  <span
                    className="item-row__badge payment-status"
                    data-status={summary.status}
                  >
                    {summary.status}
                  </span>
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="manager-empty">
            Ringkasan Pembayaran belum tersedia untuk Grup pickup ini.
          </p>
        )}
      </section>

      <section className="customer-history">
        <h3>Riwayat Pembayaran</h3>
        {notice ? (
          <p className="form-notice" role="status">
            {notice}
          </p>
        ) : null}
        {sortedPayments.length === 0 ? (
          <p className="manager-empty">
            Belum ada Riwayat Pembayaran untuk Grup pickup ini.
          </p>
        ) : (
          <ol className="payment-history-list">
            {sortedPayments.map((payment, index) => (
              <li
                key={payment.id ?? `${payment.paymentDate}-${index}`}
                className="payment-history-item"
              >
                <div className="order-history-item__header">
                  <span
                    className={`payment-history-item__amount${
                      payment.amount < 0
                        ? ' payment-history-item__amount--refund'
                        : ''
                    }`}
                  >
                    {payment.amount < 0 ? 'Refund' : 'Pembayaran'}{' '}
                    {formatRupiah(Math.abs(payment.amount))}
                  </span>
                  {index === 0 ? (
                    <span className="item-row__badge order-history-badge">
                      Terbaru
                    </span>
                  ) : null}
                </div>
                <p className="order-history-item__meta">
                  {formatPaymentDate(payment.paymentDate)} · Metode{' '}
                  {payment.method}
                </p>
                {payment.note ? (
                  <p className="order-history-item__note">
                    Catatan: {payment.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="customer-history">
        <h3>Catat Pembayaran / Refund</h3>
        <p className="form-hint">
          Catat Pembayaran atau Refund untuk Grup pickup ini. Refund disimpan
          sebagai nominal negatif.
        </p>
        <PaymentForm
          key={pickupGroupId}
          pickupGroupId={pickupGroupId}
          defaultDate={defaultDate}
          submitLabel="Simpan transaksi"
          onSubmit={onSubmit}
        />
      </section>
    </>
  );
}
