import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_ORDER_STATUS,
  ORDER_STATUSES,
  calculateGroupBilling,
  type GroupBilling,
  type Order,
  type OrderStatus,
} from './domain/order';

interface EmbeddedCustomer {
  name: string;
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
  material: string;
  brand_model: string | null;
  loose_sole: boolean;
  initial_condition: string;
  shoe_value: number | string;
  risk_approved: boolean;
  notes: string | null;
  estimated_completion_date: string;
  status: string;
  created_at?: string;
  updated_at?: string;
  pickup_groups?: EmbeddedPickupGroup | EmbeddedPickupGroup[] | null;
}

const ORDER_SELECT =
  '*, pickup_groups (id, normal_ongkir, ongkir, pickup_date, customers (name))';

function groupFromRow(
  row: OrderRow,
): EmbeddedPickupGroup | null {
  const embedded = row.pickup_groups;

  if (!embedded) {
    return null;
  }

  return Array.isArray(embedded) ? (embedded[0] ?? null) : embedded;
}

function customerNameFromGroup(group: EmbeddedPickupGroup | null): string | undefined {
  const embedded = group?.customers;

  if (!embedded) {
    return undefined;
  }

  return Array.isArray(embedded) ? embedded[0]?.name : embedded.name;
}

function toOrderStatus(value: string): OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value)
    ? (value as OrderStatus)
    : DEFAULT_ORDER_STATUS;
}

function fromRow(row: OrderRow): Order {
  const group = groupFromRow(row);

  return {
    id: row.id,
    pickupGroupId: row.pickup_group_id,
    serviceName: row.service_name,
    servicePrice: Number(row.service_price),
    material: row.material,
    brandModel: row.brand_model ?? '',
    looseSole: row.loose_sole,
    initialCondition: row.initial_condition,
    shoeValue: Number(row.shoe_value),
    riskApproved: row.risk_approved,
    notes: row.notes ?? '',
    estimatedCompletionDate: String(row.estimated_completion_date).slice(0, 10),
    status: toOrderStatus(row.status),
    customerName: customerNameFromGroup(group),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface OrderSnapshotInput {
  serviceName: string;
  servicePrice: number;
  material: string;
  brandModel: string;
  looseSole: boolean;
  initialCondition: string;
  shoeValue: number;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
}

export interface NewOrderInput extends OrderSnapshotInput {
  pickupGroupId: string;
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

  if (!input.material.trim()) {
    throw new Error('Bahan sepatu wajib diisi.');
  }

  if (!input.initialCondition.trim()) {
    throw new Error('Kondisi/kerusakan awal wajib diisi.');
  }

  if (!Number.isInteger(input.shoeValue) || input.shoeValue < 0) {
    throw new Error('Nilai sepatu harus berupa angka bulat 0 atau lebih.');
  }

  if (!input.riskApproved) {
    throw new Error('Persetujuan risiko wajib dicentang.');
  }

  if (!input.estimatedCompletionDate) {
    throw new Error('Estimasi selesai wajib diisi.');
  }
}

function toSnapshotPayload(input: OrderSnapshotInput) {
  return {
    service_name: input.serviceName.trim(),
    service_price: input.servicePrice,
    material: input.material.trim(),
    brand_model: input.brandModel.trim(),
    loose_sole: input.looseSole,
    initial_condition: input.initialCondition.trim(),
    shoe_value: input.shoeValue,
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

interface PickupGroupBillingRow {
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
    .select('normal_ongkir, ongkir')
    .eq('id', pickupGroupId)
    .single();

  if (groupResult.error) {
    throw new Error(groupResult.error.message);
  }

  const group = groupResult.data as PickupGroupBillingRow;

  const ordersResult = await client
    .from('orders')
    .select('service_price')
    .eq('pickup_group_id', pickupGroupId);

  if (ordersResult.error) {
    throw new Error(ordersResult.error.message);
  }

  const servicePrices = (
    (ordersResult.data ?? []) as { service_price: number | string }[]
  ).map((row) => Number(row.service_price));

  const billing = calculateGroupBilling({
    servicePrices,
    normalOngkir: Number(group.normal_ongkir ?? group.ongkir),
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
