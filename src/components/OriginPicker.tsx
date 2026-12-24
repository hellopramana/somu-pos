import { useEffect, useRef, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { CircleMarker, Map as LeafletMap } from 'leaflet';
import {
  reversePhoton,
  searchPhoton,
  type PhotonPlace,
} from '../lib/geo/photon';
import 'leaflet/dist/leaflet.css';

export interface OriginValue {
  address: string;
  latitude: number | null;
  longitude: number | null;
}

interface OriginPickerProps {
  address: string;
  latitude: number | null;
  longitude: number | null;
  onChange: (next: OriginValue) => void;
  idPrefix?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  mapLabel?: string;
  emptyHint?: string;
  coordinatesLabel?: string;
}

const DEFAULT_CENTER: [number, number] = [-2.5489, 118.0149];
const DEFAULT_ZOOM = 5;
const SELECTED_ZOOM = 15;

function validCoordinates(
  latitude: number | null,
  longitude: number | null,
): [number, number] | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return [latitude, longitude];
}

function roundCoordinate(value: number): number {
  return Number(value.toFixed(6));
}

export function OriginPicker({
  latitude,
  longitude,
  onChange,
  idPrefix = 'origin',
  searchLabel = 'Cari alamat',
  searchPlaceholder = 'Contoh: Jalan Contoh No. 1, Kota',
  mapLabel = 'Peta Titik asal',
  emptyHint = 'Klik peta, cari alamat, atau pakai lokasi saat ini untuk memilih Titik asal.',
  coordinatesLabel = 'Koordinat terpilih',
}: OriginPickerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PhotonPlace[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);

  onChangeRef.current = onChange;

  function applyCoordinates(
    nextLatitude: number,
    nextLongitude: number,
    place: PhotonPlace | null,
  ) {
    onChangeRef.current({
      address: place?.label ?? '',
      latitude: nextLatitude,
      longitude: nextLongitude,
    });

    if (!place) {
      setMessage(
        'Alamat untuk titik yang dipilih tidak ditemukan. Isi alamat secara manual.',
      );
    }
  }

  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;

    async function initMap() {
      const container = mapContainerRef.current;

      if (!container) {
        return;
      }

      const L = await import('leaflet');

      if (cancelled) {
        return;
      }

      const coordinates = validCoordinates(latitude, longitude);
      const center: [number, number] = coordinates ?? DEFAULT_CENTER;
      const zoom = coordinates ? SELECTED_ZOOM : DEFAULT_ZOOM;

      map = L.map(container).setView(center, zoom);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      map.on('click', (event) => {
        const nextLatitude = roundCoordinate(event.latlng.lat);
        const nextLongitude = roundCoordinate(event.latlng.lng);

        onChangeRef.current({
          address: '',
          latitude: nextLatitude,
          longitude: nextLongitude,
        });

        void reversePhoton(nextLatitude, nextLongitude)
          .then((place) => applyCoordinates(nextLatitude, nextLongitude, place))
          .catch(() => applyCoordinates(nextLatitude, nextLongitude, null));
      });

      mapRef.current = map;
      setMapReady(true);
    }

    void initMap().catch(() => {
      if (!cancelled) {
        setMessage('Peta gagal dimuat. Periksa koneksi internet Anda.');
      }
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Peta dibuat sekali; posisi berikutnya diperbarui oleh effect di bawah.
  }, []);

  useEffect(() => {
    const currentMap = mapRef.current;

    if (!currentMap || !mapReady) {
      return;
    }

    const activeMap: LeafletMap = currentMap;
    let cancelled = false;

    async function syncMarker() {
      const coordinates = validCoordinates(latitude, longitude);

      if (!coordinates) {
        markerRef.current?.remove();
        markerRef.current = null;
        return;
      }

      const [lat, lng] = coordinates;

      if (!markerRef.current) {
        const L = await import('leaflet');

        if (cancelled || mapRef.current !== activeMap) {
          return;
        }

        const accent =
          getComputedStyle(document.documentElement)
            .getPropertyValue('--color-primary')
            .trim() || '#1f4fd8';

        markerRef.current = L.circleMarker([lat, lng], {
          radius: 9,
          color: '#ffffff',
          weight: 3,
          fillColor: accent,
          fillOpacity: 1,
        });
      }

      if (cancelled || mapRef.current !== activeMap || !markerRef.current) {
        return;
      }

      markerRef.current.setLatLng([lat, lng]);
      if (!activeMap.hasLayer(markerRef.current)) {
        markerRef.current.addTo(activeMap);
      }

      activeMap.setView(
        [lat, lng],
        Math.max(activeMap.getZoom(), SELECTED_ZOOM),
      );
    }

    void syncMarker().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [latitude, longitude, mapReady]);

  async function runSearch() {
    const trimmed = query.trim();

    if (!trimmed) {
      setMessage('Masukkan alamat yang ingin dicari.');
      setResults([]);
      return;
    }

    setSearching(true);
    setMessage(null);

    try {
      const places = await searchPhoton(trimmed, { limit: 5 });
      setResults(places);

      if (places.length === 0) {
        setMessage('Alamat tidak ditemukan. Coba kata kunci lain.');
      }
    } catch {
      setResults([]);
      setMessage('Pencarian alamat gagal. Coba lagi.');
    } finally {
      setSearching(false);
    }
  }

  function selectPlace(place: PhotonPlace) {
    onChange({ address: place.label, latitude: place.latitude, longitude: place.longitude });
    setQuery(place.label);
    setResults([]);
    setMessage(null);
  }

  function useCurrentLocation() {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setMessage('Perangkat ini tidak mendukung lokasi saat ini.');
      return;
    }

    setLocating(true);
    setMessage(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLatitude = roundCoordinate(position.coords.latitude);
        const nextLongitude = roundCoordinate(position.coords.longitude);

        void reversePhoton(nextLatitude, nextLongitude)
          .then((place) => applyCoordinates(nextLatitude, nextLongitude, place))
          .catch(() => applyCoordinates(nextLatitude, nextLongitude, null))
          .finally(() => setLocating(false));
      },
      (error) => {
        setLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setMessage('Izin lokasi ditolak. Aktifkan izin lokasi di browser Anda.');
        } else {
          setMessage('Gagal mendapatkan lokasi saat ini. Coba lagi.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  const coordinates = validCoordinates(latitude, longitude);

  return (
    <div className="origin-picker">
      <div className="origin-picker__search">
        <form
          className="field origin-picker__search-field"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch();
          }}
        >
          <Label.Root className="field__label" htmlFor={`${idPrefix}-search`}>
            {searchLabel}
          </Label.Root>
          <div className="origin-picker__search-row">
            <input
              id={`${idPrefix}-search`}
              className="field__input"
              type="text"
              value={query}
              placeholder={searchPlaceholder}
              onChange={(event) => setQuery(event.target.value)}
              disabled={searching}
            />
            <button
              type="submit"
              className="button button--primary"
              disabled={searching}
            >
              {searching ? 'Mencari...' : 'Cari'}
            </button>
          </div>
        </form>

        <button
          type="button"
          className="button button--ghost"
          onClick={useCurrentLocation}
          disabled={locating}
        >
          {locating ? 'Mengambil lokasi...' : 'Pakai lokasi saat ini'}
        </button>
      </div>

      {results.length > 0 ? (
        <ul className="origin-picker__results" aria-label="Hasil pencarian alamat">
          {results.map((place, index) => (
            <li key={`${place.latitude}-${place.longitude}-${index}`}>
              <button
                type="button"
                className="origin-picker__result"
                onClick={() => selectPlace(place)}
              >
                {place.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {message ? (
        <p className="form-notice" role="status">
          {message}
        </p>
      ) : null}

      <div
        ref={mapContainerRef}
        className="origin-picker__map"
        aria-label={mapLabel}
      />

      <p className="origin-picker__coords">
        {coordinates
          ? `${coordinatesLabel}: ${coordinates[0].toFixed(6)}, ${coordinates[1].toFixed(6)}`
          : emptyHint}
      </p>
    </div>
  );
}
