import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BrandSettings } from '../lib/domain/brand';
import { DEFAULT_TIMEZONE } from '../lib/domain/brand';
import {
  formatExpenseDate,
  formatFinanceRupiah,
} from '../lib/domain/finance';
import {
  formatOrderDate,
} from '../lib/domain/order';
import { formatRupiah } from '../lib/domain/service';
import {
  buildRingkasanSummary,
  isOrderOverdue,
  type SummaryPeriodKind,
} from '../lib/domain/summary';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import type {
  Order,
  OrderHistoryEntry,
} from '../lib/domain/order';
import type { Payment } from '../lib/domain/payment';
import type { Expense } from '../lib/domain/finance';
import { fetchExpenses } from '../lib/expense-data';
import { fetchAllOrderHistory, fetchOrders } from '../lib/order-data';
import { fetchPayments } from '../lib/payment-data';
import { getSupabaseClient } from '../lib/supabase';

const PERIOD_OPTIONS: { kind: SummaryPeriodKind; label: string }[] = [
  { kind: 'today', label: 'Hari ini' },
  { kind: 'week', label: 'Minggu ini' },
  { kind: 'month', label: 'Bulan ini' },
];

interface SummaryManagerProps {
  settings: BrandSettings;
  onOpenOrder?: (orderId: string) => void;
  onNewOrder?: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function MetricCard({
  label,
  value,
  empty = false,
  negative = false,
}: {
  label: string;
  value: string | number;
  empty?: boolean;
  negative?: boolean;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd
        className={
          empty
            ? 'summary-metric__empty'
            : negative
              ? 'finance-summary__value--negative'
              : undefined
        }
      >
        {empty ? 'Belum ada data' : value}
      </dd>
    </div>
  );
}

function OrderList({
  orders,
  today,
  emptyText,
  onOpenOrder,
}: {
  orders: Order[];
  today: string;
  emptyText: string;
  onOpenOrder?: (orderId: string) => void;
}) {
  if (orders.length === 0) {
    return <p className="manager-empty">{emptyText}</p>;
  }

  return (
    <ul className="item-list">
      {orders.map((order) => (
        <li
          key={order.id ?? `${order.pickupGroupId}-${order.serviceName}`}
          className="item-row"
        >
          <div className="item-row__main">
            <div className="item-row__title">
              {order.id ?? '-'}
              <span
                className="item-row__badge order-status"
                data-status={order.status}
              >
                {order.status}
              </span>
              {isOrderOverdue(order, today) ? (
                <span className="item-row__badge item-row__badge--warning">
                  Terlambat
                </span>
              ) : null}
            </div>
            <p className="item-row__meta">
              Pelanggan:{' '}
              {order.customerName || 'Pelanggan tidak diketahui'}
            </p>
            <p className="item-row__meta">
              Layanan: {order.serviceName} · Harga akhir{' '}
              {formatRupiah(order.finalPrice)}
              {order.discountAmount > 0
                ? ` (Harga Layanan ${formatRupiah(order.servicePrice)}, Diskon ${formatRupiah(order.discountAmount)})`
                : ''}
            </p>
            <p className="item-row__meta">
              Estimasi selesai:{' '}
              {formatOrderDate(order.estimatedCompletionDate)}
            </p>
          </div>
          <div className="item-row__actions">
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                if (order.id) {
                  onOpenOrder?.(order.id);
                }
              }}
              disabled={!order.id || !onOpenOrder}
            >
              Lihat Order
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SummaryManager({
  settings,
  onOpenOrder,
  onNewOrder,
}: SummaryManagerProps) {
  const timezone = settings.timezone?.trim() || DEFAULT_TIMEZONE;
  const [now, setNow] = useState(() => new Date());
  const [orders, setOrders] = useState<Order[]>([]);
  const [history, setHistory] = useState<OrderHistoryEntry[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [periodKind, setPeriodKind] = useState<SummaryPeriodKind>('today');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [orderList, historyList, paymentList, expenseList] =
        await Promise.all([
          fetchOrders(client),
          fetchAllOrderHistory(client),
          fetchPayments(client),
          fetchExpenses(client),
        ]);
      setNow(new Date());
      setOrders(orderList);
      setHistory(historyList);
      setPayments(paymentList);
      setExpenses(expenseList);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Data Ringkasan gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(
    () =>
      buildRingkasanSummary({
        now,
        timezone,
        periodKind,
        orders,
        history,
        payments,
        expenses,
      }),
    [now, timezone, periodKind, orders, history, payments, expenses],
  );

  const hasFinancialData =
    summary.hasPaymentsInPeriod || summary.hasExpensesInPeriod;

  return (
    <div className="summary-layout">
      <section className="settings-card">
        <div className="settings-card__header section-header-row">
          <div>
            <h2>Ringkasan</h2>
            <p>
              Pantau Pasang selesai, Omset, Pengeluaran, Laba kotor, dan Order
              yang perlu ditindaklanjuti pada periode terpilih.
            </p>
          </div>
          {onNewOrder ? (
            <button
              type="button"
              className="button button--primary button--small"
              onClick={onNewOrder}
            >
              Order baru
            </button>
          ) : null}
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
            Memuat data Ringkasan...
          </p>
        ) : (
          <>
            <div className="period-filter">
              <div
                className="period-tabs"
                role="group"
                aria-label="Filter periode Ringkasan"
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
              <p className="form-hint">
                Periode {formatExpenseDate(summary.period.start)} sampai{' '}
                {formatExpenseDate(summary.period.end)}.
              </p>
            </div>

            <dl className="finance-summary summary-metrics">
              <MetricCard
                label="Pasang selesai"
                value={summary.pasangSelesai}
                empty={!summary.hasOrders}
              />
              <MetricCard
                label="Omset"
                value={formatFinanceRupiah(summary.omset)}
                empty={!summary.hasPaymentsInPeriod}
              />
              <MetricCard
                label="Pengeluaran"
                value={formatFinanceRupiah(summary.pengeluaran)}
                empty={!summary.hasExpensesInPeriod}
              />
              <MetricCard
                label="Laba kotor"
                value={formatFinanceRupiah(summary.labaKotor)}
                empty={!hasFinancialData}
                negative={summary.labaKotor < 0}
              />
              <MetricCard
                label="Order aktif"
                value={summary.orderAktif}
                empty={!summary.hasOrders}
              />
              <MetricCard
                label="Siap Diambil / Diantar"
                value={summary.siapDiambilDiantar}
                empty={!summary.hasOrders}
              />
              <MetricCard
                label="Order terlambat"
                value={summary.orderTerlambat}
                empty={!summary.hasOrders}
              />
            </dl>
          </>
        )}
      </section>

      {!loading && !loadError ? (
        <div className="summary-lists">
          <section className="settings-card">
            <div className="settings-card__header">
              <h2>Order terbaru</h2>
              <p>Beberapa Order yang paling baru dibuat.</p>
            </div>
            <OrderList
              orders={summary.latestOrders}
              today={summary.today}
              emptyText="Belum ada data"
              onOpenOrder={onOpenOrder}
            />
          </section>

          <section className="settings-card">
            <div className="settings-card__header">
              <h2>Perlu tindakan</h2>
              <p>
                Order aktif, Siap Diambil / Diantar, dan Order terlambat.
              </p>
            </div>
            <OrderList
              orders={summary.actionOrders}
              today={summary.today}
              emptyText="Belum ada data"
              onOpenOrder={onOpenOrder}
            />
          </section>
        </div>
      ) : null}
    </div>
  );
}
