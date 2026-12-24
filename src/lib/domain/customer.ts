export const MAX_CUSTOMER_ADDRESS_LENGTH = 500;

export interface Customer {
  id?: string;
  name: string;
  waNumber: string;
  defaultAddress: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CustomerField = 'name' | 'waNumber' | 'defaultAddress';

export interface CustomerValidation {
  valid: boolean;
  errors: Partial<Record<CustomerField, string>>;
}

export const EMPTY_CUSTOMER: Customer = {
  name: '',
  waNumber: '',
  defaultAddress: '',
};

const WA_NUMBER_PATTERN = /^08[1-9][0-9]{7,10}$/;

export function normalizeWaNumber(input: string): string {
  const trimmed = input.trim().replace(/[\s\-().]/g, '');

  if (trimmed.startsWith('+')) {
    if (trimmed.startsWith('+62')) {
      return `0${trimmed.slice(3)}`;
    }

    return trimmed;
  }

  if (trimmed.startsWith('62')) {
    return `0${trimmed.slice(2)}`;
  }

  if (trimmed.startsWith('8')) {
    return `0${trimmed}`;
  }

  return trimmed;
}

export function isValidWaNumber(input: string): boolean {
  return WA_NUMBER_PATTERN.test(normalizeWaNumber(input));
}

export function validateCustomer(input: Customer): CustomerValidation {
  const errors: Partial<Record<CustomerField, string>> = {};

  if (!input.name.trim()) {
    errors.name = 'Nama Pelanggan wajib diisi.';
  }

  if (!input.waNumber.trim()) {
    errors.waNumber = 'Nomor WA wajib diisi.';
  } else if (!isValidWaNumber(input.waNumber)) {
    errors.waNumber =
      'Nomor WA tidak valid. Gunakan format 08xxxxxxxxxx atau +62xxxxxxxxxx.';
  }

  if (input.defaultAddress.trim().length > MAX_CUSTOMER_ADDRESS_LENGTH) {
    errors.defaultAddress = `Alamat default maksimal ${MAX_CUSTOMER_ADDRESS_LENGTH} karakter.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

function searchDigits(query: string): string {
  const digits = query.replace(/\D/g, '');

  if (!digits) {
    return '';
  }

  if (digits.startsWith('62') && digits.length > 2) {
    return `0${digits.slice(2)}`;
  }

  if (digits.startsWith('8')) {
    return `0${digits}`;
  }

  return digits;
}

export function searchCustomers(
  customers: Customer[],
  query: string,
): Customer[] {
  const term = query.trim().toLowerCase();

  if (!term) {
    return customers;
  }

  const digits = searchDigits(query);

  return customers.filter((customer) => {
    if (customer.name.toLowerCase().includes(term)) {
      return true;
    }

    if (!digits) {
      return false;
    }

    const waNumber = normalizeWaNumber(customer.waNumber);
    return waNumber.includes(digits);
  });
}

export interface CustomerMatchInput {
  name?: string;
  waNumber?: string;
}

export interface CustomerMatchResult {
  exactMatch: Customer | null;
  suggestions: Customer[];
}

export function findCustomerByExactWaNumber(
  customers: Customer[],
  waNumber: string | null | undefined,
): Customer | null {
  const normalized = normalizeWaNumber(waNumber ?? '');

  if (!normalized || !isValidWaNumber(normalized)) {
    return null;
  }

  return (
    customers.find(
      (customer) => normalizeWaNumber(customer.waNumber) === normalized,
    ) ?? null
  );
}

export function suggestCustomers(
  customers: Customer[],
  input: CustomerMatchInput,
): Customer[] {
  const nameTerm = (input.name ?? '').trim().toLowerCase();
  const waDigits = searchDigits(input.waNumber ?? '');

  if (!nameTerm && !waDigits) {
    return [];
  }

  return customers.filter((customer) => {
    if (nameTerm && customer.name.toLowerCase().includes(nameTerm)) {
      return true;
    }

    if (!waDigits) {
      return false;
    }

    return normalizeWaNumber(customer.waNumber).includes(waDigits);
  });
}

export function matchCustomers(
  customers: Customer[],
  input: CustomerMatchInput,
): CustomerMatchResult {
  return {
    exactMatch: findCustomerByExactWaNumber(customers, input.waNumber),
    suggestions: suggestCustomers(customers, input),
  };
}
