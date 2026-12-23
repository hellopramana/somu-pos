import { describe, expect, it } from 'vitest';
import {
  formatPhotonPlace,
  parsePhotonFeatures,
} from '../../src/lib/geo/photon';

describe('parsePhotonFeatures', () => {
  it('mengubah feature Photon menjadi tempat dengan latitude dan longitude', () => {
    const places = parsePhotonFeatures({
      features: [
        {
          geometry: { coordinates: [115.17, -8.72] },
          properties: {
            name: 'Toko Uji',
            street: 'Jalan Contoh',
            housenumber: '1',
            district: 'Kecamatan Uji',
            city: 'Kota Uji',
            postcode: '12345',
          },
        },
      ],
    });

    expect(places).toHaveLength(1);
    expect(places[0]).toEqual({
      label: 'Toko Uji, Jalan Contoh 1, Kecamatan Uji, Kota Uji, 12345',
      latitude: -8.72,
      longitude: 115.17,
    });
  });

  it('mengabaikan feature tanpa koordinat valid', () => {
    const places = parsePhotonFeatures({
      features: [
        { geometry: { coordinates: [200, -8] }, properties: { name: 'Salah' } },
        { geometry: { coordinates: ['x', 'y'] }, properties: { name: 'Salah' } },
        { geometry: {}, properties: { name: 'Salah' } },
        null,
      ],
    });

    expect(places).toEqual([]);
  });

  it('memberi fallback label dari koordinat bila properti kosong', () => {
    const places = parsePhotonFeatures({
      features: [{ geometry: { coordinates: [115.17, -8.72] }, properties: {} }],
    });

    expect(places[0]?.label).toBe('-8.720000, 115.170000');
  });

  it('menangani payload yang bukan objek fitur', () => {
    expect(parsePhotonFeatures(null)).toEqual([]);
    expect(parsePhotonFeatures({ features: 'bukan-array' })).toEqual([]);
    expect(formatPhotonPlace(undefined)).toBe('');
  });
});
