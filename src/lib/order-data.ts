import type { SupabaseClient } from '@supabase/supabase-js';
import { ORDER_PHOTOS_BUCKET } from './order-photo-data';
import {
  DEFAULT_ORDER_SERVICE_KIND,
  DEFAULT_ORDER_STATUS,
  ORDER_STATUSES,
  calculateGroupBilling,
  orderServiceKind,
  validateOrderServiceKind,
  validateOrderStatusChange,
  type GroupBilling,
  type Order,
  type OrderHistoryChangeType,
  type OrderHistoryEntry,
  type OrderStatus,
} from './domain/order';
import {
  calculateDiscountAmount,
  calculateFinalPrice,
  isValidPromoDiscount,
  type OrderPriceSnapshot,
} from './domain/order-pricing';
import { isDiscountType, type DiscountType } from './domain/promo';
import type { ServiceKind } from './domain/service';
import type { PickupGroup } from './domain/pickup';
import {
  assertValidPickupGroup,
  updatePickupGroup,
} from './pickup-data';

interface EmbeddedCustomer {
  name: string;
  wa_number?: string;
}

interface EmbeddedPickupGroup {
  id?: string;
  normal_ongkir?: number | string;
  ongkir?: number | string;
  pickup_date?: string;
  customers?: EmbeddedCustomer | EmbeddedCustomer[] | null;
}

interface OrderRow {
  id: string;
  pickup_group_id: string;
  service_name: string;
  service_price: number | string;
  service_kind?: string;
  promo_name?: string | null;
  promo_discount_type?: string | null;
  promo_discount_value?: number | string | null;
  discount_amount?: number | string | null;
  final_price?: number | string | null;
  material: string;
  brand_model: string | null;
  loose_sole: boolean;
  initial_condition: string;
  shoe_value: number | string;
  risk_approved: boolean;
  notes: string | null;
  estimated_completion_date: string;
  status: string;
  rewash?: boolean;
  created_at?: string;
  updated_at?: string;
  pickup_groups?: EmbeddedPickupGroup | EmbeddedPickupGroup[] | null;
}

const ORDER_SELECT =
  '*, pickup_groups (id, normal_ongkir, ongkir, pickup_date, customers (name, wa_number))';

function groupFromRow(
  row: OrderRow,
): EmbeddedPickupGroup | null {
  const embedded = row.pickup_groups;

  if (!embedded) {
    return null;
  }

  return Array.isArray(embedded) ? (embedded[0] ?? null) : embedded;
}

function customerFromGroup(
  group: EmbeddedPickupGroup | null,
): EmbeddedCustomer | null {
  const embedded = group?.customers;

  if (!embedded) {
    return null;
  }

  return Array.isArray(embedded) ? (embedded[0] ?? null) : embedded;
}

function customerNameFromGroup(group: EmbeddedPickupGroup | null): string | undefined {
  return customerFromGroup(group)?.name;
}

function customerWaNumberFromGroup(
  group: EmbeddedPickupGroup | null,
): string | undefined {
  return customerFromGroup(group)?.wa_number;
}

function toOrderStatus(value: string): OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value)
    ? (value as OrderStatus)
    : DEFAULT_ORDER_STATUS;
}

function fromRow(row: OrderRow): Order {
  const group = groupFromRow(row);
  const servicePrice = Number(row.service_price);
  const discountAmount = Number(row.discount_amount ?? 0);
  const discountValue =
    row.promo_discount_value === null ||
    row.promo_discount_value === undefined
      ? null
      : Number(row.promo_discount_value);
  const finalPrice =
    row.final_price === null || row.final_price === undefined
      ? servicePrice - (Number.isFinite(discountAmount) ? discountAmount : 0)
      : Number(row.final_price);

  return {
    id: row.id,
    pickupGroupId: row.pickup_group_id,
    serviceName: row.service_name,
    servicePrice,
    serviceKind: orderServiceKind(row.service_kind ?? DEFAULT_ORDER_SERVICE_KIND),
    promoName:
      typeof row.promo_name === 'string' && row.promo_name.trim()
        ? row.promo_name.trim()
        : null,
    discountType: isDiscountType(row.promo_discount_type)
      ? row.promo_discount_type
      : null,
    discountValue,
    discountAmount: Number.isFinite(discountAmount) ? discountAmount : 0,
    finalPrice: Number.isFinite(finalPrice) ? finalPrice : servicePrice,
    material: row.material,
    brandModel: row.brand_model ?? '',
    looseSole: row.loose_sole,
    initialCondition: row.initial_condition,
    shoeValue: Number(row.shoe_value),
    riskApproved: row.risk_approved,
    notes: row.notes ?? '',
    estimatedCompletionDate: String(row.estimated_completion_date).slice(0, 10),
    status: toOrderStatus(row.status),
    rewash: Boolean(row.rewash),
    customerName: customerNameFromGroup(group),
    customerWaNumber: customerWaNumberFromGroup(group),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface OrderSnapshotInput {
  serviceName: string;
  servicePrice: number;
  serviceKind: ServiceKind;
  promoName?: string | null;
  discountType?: DiscountType | null;
  discountValue?: number | null;
  discountAmount?: number;
  finalPrice?: number;
  material: string;
  brandModel: string;
  looseSole: boolean;
  initialCondition: string;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
}

export interface NewOrderInput extends OrderSnapshotInput {
  pickupGroupId: string;
}

function priceSnapshotFromInput(input: OrderSnapshotInput): OrderPriceSnapshot {
  const discountAmount = input.discountAmount ?? 0;
  const promoName = input.promoName?.trim() ? input.promoName.trim() : null;
  const discountType = input.discountType ?? null;
  const discountValue = input.discountValue ?? null;

  return {
    promoName,
    discountType,
    discountValue,
    discountAmount,
    finalPrice:
      input.finalPrice ??
      calculateFinalPrice(input.servicePrice, discountAmount),
  };
}

function assertSnapshotValid(input: OrderSnapshotInput) {
  if (!input.serviceName.trim()) {
    throw new Error('Nama Layanan snapshot wajib diisi.');
  }

  if (
    !Number.isInteger(input.servicePrice) ||
    input.servicePrice < 0
  ) {
    throw new Error('Harga Layanan snapshot harus berupa angka bulat 0 atau lebih.');
  }

  const kindValidation = validateOrderServiceKind(input.serviceKind);
  if (!kindValidation.valid) {
    throw new Error(kindValidation.error ?? 'Jenis Layanan snapshot tidak valid.');
  }

  const serviceKind = orderServiceKind(input.serviceKind);
  const snapshot = priceSnapshotFromInput(input);

  if (!Number.isInteger(snapshot.discountAmount) || snapshot.discountAmount < 0) {
    throw new Error('Diskon harus berupa angka bulat 0 atau lebih.');
  }

  if (snapshot.discountAmount > input.servicePrice) {
    throw new Error('Diskon tidak boleh melebihi harga Layanan.');
  }

  const expectedFinalPrice = calculateFinalPrice(
    input.servicePrice,
    snapshot.discountAmount,
  );

  if (
    !Number.isInteger(snapshot.finalPrice) ||
    snapshot.finalPrice < 0 ||
    snapshot.finalPrice !== expectedFinalPrice
  ) {
    throw new Error('Harga akhir harus sama dengan harga Layanan dikurangi Diskon.');
  }

  const hasPromo =
    snapshot.promoName !== null ||
    snapshot.discountType !== null ||
    snapshot.discountValue !== null;

  if (hasPromo) {
    if (
      snapshot.promoName === null ||
      snapshot.discountType === null ||
      snapshot.discountValue === null
    ) {
      throw new Error('Snapshot Promo harus berisi nama, tipe, dan nilai diskon.');
    }

    if (serviceKind === 'package') {
      throw new Error('Promo tidak dapat dipakai untuk Layanan Paket.');
    }

    if (!isDiscountType(snapshot.discountType)) {
      throw new Error('Tipe diskon snapshot Promo tidak valid.');
    }

    if (
      !isValidPromoDiscount(snapshot.discountType, snapshot.discountValue)
    ) {
      throw new Error('Nilai diskon snapshot Promo tidak valid.');
    }

    const expectedDiscount = calculateDiscountAmount({
      servicePrice: input.servicePrice,
      discountType: snapshot.discountType,
      discountValue: snapshot.discountValue,
    });

    if (snapshot.discountAmount !== expectedDiscount) {
      throw new Error('Diskon tidak sesuai dengan snapshot Promo.');
    }
  } else if (snapshot.discountAmount !== 0) {
    throw new Error('Order tanpa Promo harus memiliki Diskon 0.');
  }

  if (!input.material.trim()) {
    throw new Error('Bahan sepatu wajib diisi.');
  }

  if (!input.initialCondition.trim()) {
    throw new Error('Kondisi/kerusakan awal wajib diisi.');
  }

  if (!input.riskApproved) {
    throw new Error('Persetujuan risiko wajib dicentang.');
  }

  if (!input.estimatedCompletionDate) {
    throw new Error('Estimasi selesai wajib diisi.');
  }
}

function toSnapshotPayload(input: OrderSnapshotInput) {
  const snapshot = priceSnapshotFromInput(input);

  return {
    service_name: input.serviceName.trim(),
    service_price: input.servicePrice,
    service_kind: orderServiceKind(input.serviceKind),
    promo_name: snapshot.promoName,
    promo_discount_type: snapshot.discountType,
    promo_discount_value: snapshot.discountValue,
    discount_amount: snapshot.discountAmount,
    material: input.material.trim(),
    brand_model: input.brandModel.trim(),
    loose_sole: input.looseSole,
    initial_condition: input.initialCondition.trim(),
    risk_approved: input.riskApproved,
    notes: input.notes.trim(),
    estimated_completion_date: input.estimatedCompletionDate,
    updated_at: new Date().toISOString(),
  };
}

export async function generateOrderId(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('next_order_id');

  if (error) {
    throw new Error(error.message);
  }

  if (typeof data !== 'string' || !data.trim()) {
    throw new Error('ID Order gagal dibuat.');
  }

  return data;
}

export async function fetchOrders(client: SupabaseClient): Promise<Order[]> {
  const { data, error } = await client
    .from('orders')
    .select(ORDER_SELECT)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as OrderRow[]).map(fromRow);
}

export async function createOrder(
  client: SupabaseClient,
  input: NewOrderInput,
): Promise<Order> {
  assertSnapshotValid(input);

  if (!input.pickupGroupId.trim()) {
    throw new Error('Grup pickup wajib dipilih.');
  }

  const id = await generateOrderId(client);
  const { data, error } = await client
    .from('orders')
    .insert({
      id,
      pickup_group_id: input.pickupGroupId,
      status: DEFAULT_ORDER_STATUS,
      shoe_value: 0,
      ...toSnapshotPayload(input),
    })
    .select(ORDER_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as OrderRow);
}

export async function updateOrder(
  client: SupabaseClient,
  id: string,
  input: OrderSnapshotInput,
): Promise<Order> {
  assertSnapshotValid(input);

  const { data, error } = await client
    .from('orders')
    .update(toSnapshotPayload(input))
    .eq('id', id)
    .select(ORDER_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as OrderRow);
}

export interface UpdateOrderWithPickupGroupInput {
  orderId: string;
  pickupGroupId: string;
  order: OrderSnapshotInput;
  group: PickupGroup;
  freeShippingMin: number;
}

export interface UpdateOrderWithPickupGroupResult {
  order: Order;
  group: PickupGroup;
  billing: GroupBilling;
}

export async function updateOrderWithPickupGroup(
  client: SupabaseClient,
  input: UpdateOrderWithPickupGroupInput,
): Promise<UpdateOrderWithPickupGroupResult> {
  if (!input.orderId.trim()) {
    throw new Error('Order tidak ditemukan.');
  }

  if (!input.pickupGroupId.trim()) {
    throw new Error('Grup pickup tidak ditemukan.');
  }

  assertSnapshotValid(input.order);
  assertValidPickupGroup(input.group);

  const updatedGroup = await updatePickupGroup(
    client,
    input.pickupGroupId,
    input.group,
  );
  const updatedOrder = await updateOrder(client, input.orderId, input.order);
  const billing = await recalculatePickupGroupOngkir(
    client,
    input.pickupGroupId,
    input.freeShippingMin,
  );

  return {
    order: updatedOrder,
    group: {
      ...updatedGroup,
      id: updatedGroup.id ?? input.pickupGroupId,
      ongkir: billing.ongkir,
    },
    billing,
  };
}

export interface DeleteOrderResult {
  groupDeleted: boolean;
  billing: GroupBilling | null;
}

export async function deleteOrder(
  client: SupabaseClient,
  orderId: string,
  pickupGroupId: string,
  freeShippingMin: number,
): Promise<DeleteOrderResult> {
  if (!orderId.trim()) {
    throw new Error('Order tidak ditemukan.');
  }

  if (!pickupGroupId.trim()) {
    throw new Error('Grup pickup tidak ditemukan.');
  }

  const photosResult = await client
    .from('order_photos')
    .select('storage_path')
    .eq('order_id', orderId);

  if (photosResult.error) {
    throw new Error(photosResult.error.message);
  }

  const photoPaths = ((photosResult.data ?? []) as { storage_path: string }[])
    .map((row) => row.storage_path.trim())
    .filter(Boolean);

  if (photoPaths.length > 0) {
    const { error: removeError } = await client.storage
      .from(ORDER_PHOTOS_BUCKET)
      .remove(photoPaths);

    if (removeError) {
      throw new Error(removeError.message);
    }
  }

  const deleteResult = await client
    .from('orders')
    .delete()
    .eq('id', orderId)
    .select('id');

  if (deleteResult.error) {
    throw new Error(deleteResult.error.message);
  }

  if (((deleteResult.data ?? []) as { id: string }[]).length === 0) {
    throw new Error('Order tidak ditemukan atau tidak boleh dihapus.');
  }

  const billing = await recalculatePickupGroupOngkir(
    client,
    pickupGroupId,
    freeShippingMin,
  );

  const groupDeleteResult = await client
    .from('pickup_groups')
    .delete()
    .eq('id', pickupGroupId)
    .select('id');

  if (groupDeleteResult.error) {
    throw new Error(groupDeleteResult.error.message);
  }

  const groupDeleted =
    ((groupDeleteResult.data ?? []) as { id: string }[]).length > 0;

  return {
    groupDeleted,
    billing: groupDeleted ? null : billing,
  };
}

interface OrderHistoryRow {
  id: string | number;
  order_id: string;
  change_type: string;
  from_status: string | null;
  to_status: string | null;
  from_rewash: boolean | null;
  to_rewash: boolean | null;
  note: string | null;
  actor_id: string;
  actor_name: string | null;
  created_at: string;
}

function toHistoryStatus(value: string | null): OrderStatus | null {
  if (value === null) {
    return null;
  }

  return (ORDER_STATUSES as readonly string[]).includes(value)
    ? (value as OrderStatus)
    : null;
}

function historyFromRow(row: OrderHistoryRow): OrderHistoryEntry {
  return {
    id: String(row.id),
    orderId: row.order_id,
    changeType: (row.change_type === 'rewash'
      ? 'rewash'
      : 'status') as OrderHistoryChangeType,
    fromStatus: toHistoryStatus(row.from_status),
    toStatus: toHistoryStatus(row.to_status),
    fromRewash: row.from_rewash,
    toRewash: row.to_rewash,
    note: row.note ?? '',
    actorId: row.actor_id,
    actorName: row.actor_name ?? '',
    createdAt: row.created_at,
  };
}

const ORDER_HISTORY_SELECT =
  'id, order_id, change_type, from_status, to_status, from_rewash, to_rewash, note, actor_id, actor_name, created_at';

export async function fetchOrderHistory(
  client: SupabaseClient,
  orderId: string,
): Promise<OrderHistoryEntry[]> {
  const { data, error } = await client
    .from('order_history')
    .select(ORDER_HISTORY_SELECT)
    .eq('order_id', orderId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as OrderHistoryRow[]).map(historyFromRow);
}

export async function fetchAllOrderHistory(
  client: SupabaseClient,
): Promise<OrderHistoryEntry[]> {
  const { data, error } = await client
    .from('order_history')
    .select(ORDER_HISTORY_SELECT)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as OrderHistoryRow[]).map(historyFromRow);
}

export async function changeOrderStatus(
  client: SupabaseClient,
  orderId: string,
  status: OrderStatus,
  notes: string,
): Promise<Order> {
  const validation = validateOrderStatusChange({ toStatus: status, note: notes });

  if (!validation.valid) {
    throw new Error(
      validation.errors.note ??
        validation.errors.toStatus ??
        'Perubahan Status order tidak valid.',
    );
  }

  const { data, error } = await client.rpc('change_order_status', {
    p_order_id: orderId,
    p_status: status,
    p_note: validation.note,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;

  return fromRow(row as OrderRow);
}

export async function setOrderRewash(
  client: SupabaseClient,
  orderId: string,
  rewash: boolean,
  notes = '',
): Promise<Order> {
  const { data, error } = await client.rpc('set_order_rewash', {
    p_order_id: orderId,
    p_rewash: rewash,
    p_note: notes.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;

  return fromRow(row as OrderRow);
}

interface PickupGroupBillingRow {
  pickup_mode?: string | null;
  normal_ongkir: number | string | null;
  ongkir: number | string;
}

export async function recalculatePickupGroupOngkir(
  client: SupabaseClient,
  pickupGroupId: string,
  freeShippingMin: number,
): Promise<GroupBilling> {
  const groupResult = await client
    .from('pickup_groups')
    .select('pickup_mode, normal_ongkir, ongkir')
    .eq('id', pickupGroupId)
    .single();

  if (groupResult.error) {
    throw new Error(groupResult.error.message);
  }

  const group = groupResult.data as PickupGroupBillingRow;
  const tanpaAntarJemput = group.pickup_mode === 'tanpa_antar_jemput';

  const ordersResult = await client
    .from('orders')
    .select('final_price')
    .eq('pickup_group_id', pickupGroupId)
    .neq('status', 'Dibatalkan');

  if (ordersResult.error) {
    throw new Error(ordersResult.error.message);
  }

  const finalPrices = (
    (ordersResult.data ?? []) as { final_price: number | string }[]
  ).map((row) => Number(row.final_price));

  const billing = calculateGroupBilling({
    finalPrices,
    normalOngkir: tanpaAntarJemput
      ? 0
      : Number(group.normal_ongkir ?? group.ongkir),
    freeShippingMin,
  });

  const updateResult = await client
    .from('pickup_groups')
    .update({
      ongkir: billing.ongkir,
      updated_at: new Date().toISOString(),
    })
    .eq('id', pickupGroupId);

  if (updateResult.error) {
    throw new Error(updateResult.error.message);
  }

  return billing;
}
