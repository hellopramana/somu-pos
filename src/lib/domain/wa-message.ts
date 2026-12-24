import { isValidWaNumber, normalizeWaNumber } from './customer';
import { formatOrderDate, isValidOrderDate } from './order';
import { renderWaTemplate, type WaTemplateData } from './wa-template';

export interface WaOrderMessageInput {
  customerName?: string | null;
  orderId?: string | null;
  serviceName?: string | null;
  totalTagihan?: number | null;
  estimatedCompletionDate?: string | null;
}

export interface WaPickupGroupOrderInput {
  id?: string | null;
  serviceName?: string | null;
  estimatedCompletionDate?: string | null;
}

export interface WaPickupGroupMessageInput {
  customerName?: string | null;
  orders: WaPickupGroupOrderInput[];
  totalTagihan?: number | null;
}

export interface WhatsAppLinkInput {
  phone?: string | null;
  message?: string | null;
}

function joinNonEmpty(values: Array<string | null | undefined>): string | null {
  const parts = values
    .map((value) => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);

  return parts.length > 0 ? parts.join(', ') : null;
}

function formatCompletionDate(
  value: string | null | undefined,
): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (!isValidOrderDate(trimmed)) {
    return null;
  }

  return formatOrderDate(trimmed);
}

function latestCompletionDate(
  values: Array<string | null | undefined>,
): string | null {
  let latest: string | null = null;

  for (const value of values) {
    const trimmed = typeof value === 'string' ? value.trim() : '';

    if (!isValidOrderDate(trimmed)) {
      continue;
    }

    if (latest === null || trimmed > latest) {
      latest = trimmed;
    }
  }

  return latest;
}

export function buildOrderWaData(input: WaOrderMessageInput): WaTemplateData {
  return {
    customerName: input.customerName ?? null,
    orderId: input.orderId ?? null,
    serviceName: input.serviceName ?? null,
    totalAmount: input.totalTagihan ?? null,
    estimatedDone: formatCompletionDate(input.estimatedCompletionDate),
  };
}

export function renderOrderWaMessage(
  template: string,
  input: WaOrderMessageInput,
): string {
  return renderWaTemplate(template, buildOrderWaData(input));
}

export function buildPickupGroupWaData(
  input: WaPickupGroupMessageInput,
): WaTemplateData {
  const orders = Array.isArray(input.orders) ? input.orders : [];

  return {
    customerName: input.customerName ?? null,
    orderId: joinNonEmpty(orders.map((order) => order?.id)),
    serviceName: joinNonEmpty(orders.map((order) => order?.serviceName)),
    totalAmount: input.totalTagihan ?? null,
    estimatedDone: formatCompletionDate(
      latestCompletionDate(
        orders.map((order) => order?.estimatedCompletionDate),
      ),
    ),
  };
}

export function renderPickupGroupWaMessage(
  template: string,
  input: WaPickupGroupMessageInput,
): string {
  return renderWaTemplate(template, buildPickupGroupWaData(input));
}

export function toWhatsAppNumber(
  input: string | null | undefined,
): string | null {
  const raw = (input ?? '').trim();

  if (!raw || !isValidWaNumber(raw)) {
    return null;
  }

  const local = normalizeWaNumber(raw);

  if (!local.startsWith('0')) {
    return null;
  }

  return `62${local.slice(1)}`;
}

export function isValidWhatsAppNumber(
  input: string | null | undefined,
): boolean {
  return toWhatsAppNumber(input) !== null;
}

export function buildWhatsAppLink(input: WhatsAppLinkInput): string | null {
  const number = toWhatsAppNumber(input.phone);

  if (!number) {
    return null;
  }

  const message = input.message ?? '';
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
