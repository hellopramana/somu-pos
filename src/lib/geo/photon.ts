export interface PhotonPlace {
  label: string;
  latitude: number;
  longitude: number;
}

const PHOTON_BASE_URL = 'https://photon.komoot.io';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function formatPhotonPlace(
  properties: Record<string, unknown> | undefined,
): string {
  if (!properties) {
    return '';
  }

  const name = text(properties.name);
  const street = [text(properties.street), text(properties.housenumber)]
    .filter(Boolean)
    .join(' ');
  const district = text(properties.district);
  const city = text(properties.city);
  const state = text(properties.state);
  const postcode = text(properties.postcode);

  const parts: string[] = [];

  for (const part of [name, street, district, city, state, postcode]) {
    if (part && !parts.includes(part)) {
      parts.push(part);
    }
  }

  return parts.join(', ');
}

export function parsePhotonFeatures(payload: unknown): PhotonPlace[] {
  if (!payload || typeof payload !== 'object') {
    return [];
  }

  const features = (payload as { features?: unknown }).features;

  if (!Array.isArray(features)) {
    return [];
  }

  const places: PhotonPlace[] = [];

  for (const feature of features) {
    if (!feature || typeof feature !== 'object') {
      continue;
    }

    const geometry = (feature as { geometry?: unknown }).geometry;
    const properties = (feature as { properties?: unknown }).properties;
    const coordinates =
      geometry && typeof geometry === 'object'
        ? (geometry as { coordinates?: unknown }).coordinates
        : undefined;

    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      continue;
    }

    const longitude = Number(coordinates[0]);
    const latitude = Number(coordinates[1]);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      continue;
    }

    const label =
      formatPhotonPlace(
        properties && typeof properties === 'object'
          ? (properties as Record<string, unknown>)
          : undefined,
      ) || `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;

    places.push({ label, latitude, longitude });
  }

  return places;
}

export async function searchPhoton(
  query: string,
  options: { limit?: number; signal?: AbortSignal } = {},
): Promise<PhotonPlace[]> {
  const trimmed = query.trim();

  if (!trimmed) {
    return [];
  }

  const params = new URLSearchParams({
    q: trimmed,
    limit: String(options.limit ?? 5),
  });

  const response = await fetch(`${PHOTON_BASE_URL}/api/?${params.toString()}`, {
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error('Pencarian alamat gagal. Coba lagi.');
  }

  return parsePhotonFeatures(await response.json());
}

export async function reversePhoton(
  latitude: number,
  longitude: number,
  options: { signal?: AbortSignal } = {},
): Promise<PhotonPlace | null> {
  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    limit: '1',
  });

  const response = await fetch(
    `${PHOTON_BASE_URL}/reverse?${params.toString()}`,
    { signal: options.signal },
  );

  if (!response.ok) {
    return null;
  }

  const places = parsePhotonFeatures(await response.json());
  return places[0] ?? null;
}
