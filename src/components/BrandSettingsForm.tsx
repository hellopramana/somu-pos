import { useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  DEFAULT_ACCENT_COLOR,
  normalizeAccentColor,
  validateBrandSettings,
  type BrandField,
  type BrandSettings,
} from '../lib/domain/brand';
import { describeLoadError, isNetworkError } from '../lib/domain/sync';
import { OriginPicker, type OriginValue } from './OriginPicker';

interface BrandSettingsFormProps {
  initial: BrandSettings;
  submitLabel: string;
  onSubmit: (values: BrandSettings) => Promise<void> | void;
  onUploadLogo: (file: File) => Promise<string>;
  successMessage?: string;
}

interface FieldErrorProps {
  message?: string;
}

function FieldError({ message }: FieldErrorProps) {
  if (!message) {
    return null;
  }

  return (
    <p className="field__error" role="alert">
      {message}
    </p>
  );
}

function numberValue(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

function parseNumber(value: string): number {
  return value === '' ? Number.NaN : Number(value);
}

export function BrandSettingsForm({
  initial,
  submitLabel,
  onSubmit,
  onUploadLogo,
  successMessage = 'Pengaturan tersimpan.',
}: BrandSettingsFormProps) {
  const [values, setValues] = useState<BrandSettings>(initial);
  const [errors, setErrors] = useState<Partial<Record<BrandField, string>>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  function updateField<K extends BrandField>(field: K, value: BrandSettings[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
    setSavedNotice(null);
    setSubmitError(null);
  }

  function handleOriginChange(next: OriginValue) {
    setValues((current) => ({
      ...current,
      originAddress: next.address,
      originLatitude: next.latitude,
      originLongitude: next.longitude,
    }));
    setErrors((current) => {
      const next = { ...current };
      delete next.originAddress;
      delete next.originLatitude;
      delete next.originLongitude;
      return next;
    });
    setSavedNotice(null);
    setSubmitError(null);
  }

  async function handleLogoFile(file: File | undefined) {
    if (!file) {
      return;
    }

    setUploading(true);
    setUploadError(null);
    setSavedNotice(null);

    try {
      const url = await onUploadLogo(file);
      updateField('logoUrl', url);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : 'Upload logo gagal. Coba lagi.',
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: BrandSettings = {
      ...values,
      brandName: values.brandName.trim(),
      orderPrefix: values.orderPrefix.trim(),
      timezone: values.timezone.trim(),
      originAddress: values.originAddress.trim(),
      rejectedMaterials: values.rejectedMaterials
        .map((item) => item.trim())
        .filter(Boolean),
    };

    const validation = validateBrandSettings(normalized);
    setErrors(validation.errors);

    if (!validation.valid) {
      setSavedNotice(null);
      setSubmitError('Periksa kembali isian yang ditandai.');
      return;
    }

    setSaving(true);
    setSubmitError(null);
    setSavedNotice(null);

    try {
      setValues(normalized);
      await onSubmit(normalized);
      setSavedNotice(successMessage);
    } catch (error) {
      setSubmitError(
        isNetworkError(error)
          ? describeLoadError(error)
          : 'Gagal menyimpan pengaturan. Coba lagi.',
      );
    } finally {
      setSaving(false);
    }
  }

  const accentInputValue =
    normalizeAccentColor(values.accentColor) ?? DEFAULT_ACCENT_COLOR;

  return (
    <form className="settings-form" onSubmit={handleSubmit} noValidate>
      {submitError ? (
        <p className="form-error" role="alert">
          {submitError}
        </p>
      ) : null}

      {savedNotice ? (
        <p className="form-notice" role="status">
          {savedNotice}
        </p>
      ) : null}

      <section className="form-section">
        <h2>Identitas Brand</h2>
        <p className="form-section__note">
          Nama, logo, dan warna aksen tampil di layar login dan shell aplikasi.
        </p>

        <div className="field">
          <Label.Root className="field__label" htmlFor="brand-name">
            Nama Brand
          </Label.Root>
          <input
            id="brand-name"
            className="field__input"
            type="text"
            value={values.brandName}
            onChange={(event) => updateField('brandName', event.target.value)}
            disabled={saving}
          />
          <FieldError message={errors.brandName} />
        </div>

        <div className="field">
          <span className="field__label">Logo Brand</span>
          <div className="logo-upload">
            <div className="logo-upload__preview">
              {values.logoUrl ? (
                <img src={values.logoUrl} alt="Pratinjau logo Brand" />
              ) : (
                <span className="logo-upload__placeholder">Belum ada logo</span>
              )}
            </div>
            <div className="logo-upload__actions">
              <input
                id="brand-logo"
                className="field__input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  void handleLogoFile(file);
                }}
                disabled={uploading || saving}
              />
              <p className="form-hint">
                PNG, JPG, atau WebP, maksimal 2 MB. Disimpan di bucket aset Brand.
              </p>
              {values.logoUrl ? (
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => updateField('logoUrl', null)}
                  disabled={uploading || saving}
                >
                  Hapus logo
                </button>
              ) : null}
            </div>
          </div>
          {uploading ? (
            <p className="form-hint" role="status">
              Mengunggah logo...
            </p>
          ) : null}
          {uploadError ? (
            <p className="field__error" role="alert">
              {uploadError}
            </p>
          ) : null}
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="accent-color">
            Warna aksen
          </Label.Root>
          <div className="color-field">
            <input
              className="color-field__picker"
              type="color"
              value={accentInputValue}
              aria-label="Pilih warna aksen"
              onChange={(event) => updateField('accentColor', event.target.value)}
              disabled={saving}
            />
            <input
              id="accent-color"
              className="field__input"
              type="text"
              value={values.accentColor}
              placeholder="#1f4fd8"
              onChange={(event) => updateField('accentColor', event.target.value)}
              disabled={saving}
            />
          </div>
          <FieldError message={errors.accentColor} />
        </div>
      </section>

      <section className="form-section">
        <h2>Operasional</h2>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="order-prefix">
              Prefix ID Order
            </Label.Root>
            <input
              id="order-prefix"
              className="field__input"
              type="text"
              value={values.orderPrefix}
              placeholder="Misalnya AB12"
              onChange={(event) => updateField('orderPrefix', event.target.value)}
              disabled={saving}
            />
            <FieldError message={errors.orderPrefix} />
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="timezone">
              Zona waktu
            </Label.Root>
            <input
              id="timezone"
              className="field__input"
              type="text"
              list="timezone-suggestions"
              value={values.timezone}
              placeholder="Asia/Makassar"
              onChange={(event) => updateField('timezone', event.target.value)}
              disabled={saving}
            />
            <datalist id="timezone-suggestions">
              <option value="Asia/Jakarta" />
              <option value="Asia/Makassar" />
              <option value="Asia/Jayapura" />
              <option value="UTC" />
            </datalist>
            <FieldError message={errors.timezone} />
          </div>
        </div>

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="opening-time">
              Jam buka
            </Label.Root>
            <input
              id="opening-time"
              className="field__input"
              type="time"
              value={values.openingTime ?? ''}
              onChange={(event) =>
                updateField('openingTime', event.target.value || null)
              }
              disabled={saving}
            />
            <FieldError message={errors.openingTime} />
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="closing-time">
              Jam tutup
            </Label.Root>
            <input
              id="closing-time"
              className="field__input"
              type="time"
              value={values.closingTime ?? ''}
              onChange={(event) =>
                updateField('closingTime', event.target.value || null)
              }
              disabled={saving}
            />
            <FieldError message={errors.closingTime} />
          </div>
        </div>

        <label className="checkbox-field" htmlFor="rain-season">
          <input
            id="rain-season"
            type="checkbox"
            checked={values.rainSeasonEnabled}
            onChange={(event) =>
              updateField('rainSeasonEnabled', event.target.checked)
            }
            disabled={saving}
          />
          <span>
            <span className="checkbox-field__title">Musim hujan aktif</span>
            <span className="checkbox-field__hint">
              Menambah estimasi selesai saat musim hujan.
            </span>
          </span>
        </label>
      </section>

      <section className="form-section">
        <h2>Aturan Ongkir</h2>
        <p className="form-section__note">
          Jarak dihitung garis lurus dari Titik asal lalu dibulatkan ke atas ke
          km penuh. Ongkir = tarif km pertama untuk km yang termasuk tarif
          pertama, ditambah tarif tambahan untuk setiap km setelahnya.
        </p>

        <div className="form-grid form-grid--three">
          <div className="field">
            <Label.Root className="field__label" htmlFor="courier-radius">
              Radius layanan (km)
            </Label.Root>
            <input
              id="courier-radius"
              className="field__input"
              type="number"
              min="0"
              step="any"
              value={numberValue(values.courierRadiusKm)}
              onChange={(event) =>
                updateField('courierRadiusKm', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            <FieldError message={errors.courierRadiusKm} />
            <p className="form-hint">
              Jarak maksimal dari Titik asal. Lebih dari ini ditolak kecuali
              memakai override manual.
            </p>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="courier-base-km">
              Km yang termasuk tarif pertama
            </Label.Root>
            <input
              id="courier-base-km"
              className="field__input"
              type="number"
              min="0"
              step="any"
              value={numberValue(values.courierBaseKm)}
              onChange={(event) =>
                updateField('courierBaseKm', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            <FieldError message={errors.courierBaseKm} />
            <p className="form-hint">
              Berapa km pertama yang sudah dicakup tarif km pertama (contoh: 3).
            </p>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="courier-base-fee">
              Tarif untuk km pertama (Rp)
            </Label.Root>
            <input
              id="courier-base-fee"
              className="field__input"
              type="number"
              min="0"
              step="any"
              value={numberValue(values.courierBaseFee)}
              onChange={(event) =>
                updateField('courierBaseFee', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            <FieldError message={errors.courierBaseFee} />
            <p className="form-hint">
              Harga untuk jarak 1 sampai km yang termasuk tarif pertama (contoh:
              10.000).
            </p>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="courier-per-km">
              Tarif tambahan per km setelahnya (Rp)
            </Label.Root>
            <input
              id="courier-per-km"
              className="field__input"
              type="number"
              min="0"
              step="any"
              value={numberValue(values.courierPerKmFee)}
              onChange={(event) =>
                updateField('courierPerKmFee', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            <FieldError message={errors.courierPerKmFee} />
            <p className="form-hint">
              Tambahan biaya untuk setiap km setelah melewati batas di atas
              (contoh: 5.000).
            </p>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="free-shipping-min">
              Minimal nilai Layanan untuk gratis ongkir (Rp)
            </Label.Root>
            <input
              id="free-shipping-min"
              className="field__input"
              type="number"
              min="0"
              step="any"
              value={numberValue(values.freeShippingMin)}
              onChange={(event) =>
                updateField('freeShippingMin', parseNumber(event.target.value))
              }
              disabled={saving}
            />
            <FieldError message={errors.freeShippingMin} />
            <p className="form-hint">
              Total nilai Layanan minimal dalam satu Grup pickup agar Ongkir
              gratis. Isi 0 berarti semua Grup pickup gratis ongkir.
            </p>
          </div>
        </div>
      </section>

      <section className="form-section">
        <h2>Titik asal</h2>
        <p className="form-section__note">
          Cari alamat lewat Photon, klik peta, atau pakai lokasi saat ini.
        </p>

        <div className="field">
          <Label.Root className="field__label" htmlFor="origin-address">
            Alamat Titik asal
          </Label.Root>
          <input
            id="origin-address"
            className="field__input"
            type="text"
            value={values.originAddress}
            onChange={(event) => updateField('originAddress', event.target.value)}
            disabled={saving}
          />
          <FieldError message={errors.originAddress} />
        </div>

        <OriginPicker
          address={values.originAddress}
          latitude={values.originLatitude}
          longitude={values.originLongitude}
          onChange={handleOriginChange}
        />

        <div className="form-grid">
          <div className="field">
            <Label.Root className="field__label" htmlFor="origin-latitude">
              Latitude
            </Label.Root>
            <input
              id="origin-latitude"
              className="field__input"
              type="text"
              readOnly
              value={
                values.originLatitude === null
                  ? ''
                  : String(values.originLatitude)
              }
            />
            <FieldError message={errors.originLatitude} />
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="origin-longitude">
              Longitude
            </Label.Root>
            <input
              id="origin-longitude"
              className="field__input"
              type="text"
              readOnly
              value={
                values.originLongitude === null
                  ? ''
                  : String(values.originLongitude)
              }
            />
            <FieldError message={errors.originLongitude} />
          </div>
        </div>
      </section>

      <section className="form-section">
        <h2>Aturan intake</h2>

        <div className="field">
          <Label.Root className="field__label" htmlFor="rejected-materials">
            Bahan yang ditolak
          </Label.Root>
          <textarea
            id="rejected-materials"
            className="field__textarea"
            rows={4}
            value={values.rejectedMaterials.join('\n')}
            placeholder={'Satu bahan per baris\nContoh: suede'}
            onChange={(event) =>
              updateField('rejectedMaterials', event.target.value.split('\n'))
            }
            disabled={saving}
          />
          <p className="form-hint">Tulis satu bahan per baris.</p>
        </div>

        <label className="checkbox-field" htmlFor="no-loose-sole">
          <input
            id="no-loose-sole"
            type="checkbox"
            checked={values.noLooseSole}
            onChange={(event) =>
              updateField('noLooseSole', event.target.checked)
            }
            disabled={saving}
          />
          <span>
            <span className="checkbox-field__title">
              Tolak sepatu dengan sol lepas
            </span>
            <span className="checkbox-field__hint">
              Ditampilkan sebagai peringatan saat intake.
            </span>
          </span>
        </label>

        <div className="field">
          <Label.Root className="field__label" htmlFor="max-shoe-value">
            Batas nilai sepatu (Rp)
          </Label.Root>
          <input
            id="max-shoe-value"
            className="field__input"
            type="number"
            min="0"
            step="any"
            value={numberValue(values.maxShoeValue)}
            onChange={(event) =>
              updateField('maxShoeValue', parseNumber(event.target.value))
            }
            disabled={saving}
          />
          <FieldError message={errors.maxShoeValue} />
          <p className="form-hint">Nilai 0 berarti tidak ada batas nilai.</p>
        </div>
      </section>

      <div className="settings-form__actions">
        <button
          type="submit"
          className="button button--primary"
          disabled={saving || uploading}
        >
          {saving ? 'Menyimpan...' : submitLabel}
        </button>
      </div>
    </form>
  );
}
