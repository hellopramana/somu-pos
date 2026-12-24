import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ORDER_PHOTO_SLOTS,
  PHOTO_LABEL_TEXT,
  PHOTO_STAGES,
  PHOTO_STAGE_TEXT,
  validatePhotoFile,
  validatePhotoSlot,
  type OrderPhotoSlot,
} from '../lib/domain/order-photo';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import {
  deleteOrderPhoto,
  fetchOrderPhotos,
  uploadOrderPhoto,
  type OrderPhotoWithUrl,
} from '../lib/order-photo-data';
import { getSupabaseClient } from '../lib/supabase';

interface OrderPhotoManagerProps {
  orderId: string;
}

interface BusyState {
  key: string;
  action: 'upload' | 'delete';
}

function slotKey(slot: OrderPhotoSlot): string {
  return `${slot.stage}-${slot.label}`;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function formatPhotoSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function OrderPhotoManager({ orderId }: OrderPhotoManagerProps) {
  const [photos, setPhotos] = useState<OrderPhotoWithUrl[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<BusyState | null>(null);

  const loadPhotos = useCallback(async (targetOrderId: string) => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const list = await fetchOrderPhotos(client, targetOrderId);
      setPhotos(list);
    } catch (error) {
      setPhotos([]);
      setLoadError(
        errorMessage(error, 'Foto Order gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setActionError(null);
    setNotice(null);
    setSlotErrors({});
    setBusy(null);
    void loadPhotos(orderId);
  }, [orderId, loadPhotos]);

  const photosBySlot = useMemo(
    () =>
      new Map(
        photos.map((photo) => [
          `${photo.stage}-${photo.label}`,
          photo,
        ]),
      ),
    [photos],
  );

  function setSlotError(key: string, message: string | null) {
    setSlotErrors((current) => {
      const next = { ...current };

      if (message) {
        next[key] = message;
      } else {
        delete next[key];
      }

      return next;
    });
  }

  async function handleUpload(slot: OrderPhotoSlot, file: File) {
    const key = slotKey(slot);
    const slotValidation = validatePhotoSlot(slot.stage, slot.label);

    if (!slotValidation.valid) {
      setSlotError(
        key,
        slotValidation.errors.stage ??
          slotValidation.errors.label ??
          'Slot foto Order tidak valid.',
      );
      return;
    }

    const fileValidation = validatePhotoFile(file);

    if (!fileValidation.valid) {
      setSlotError(
        key,
        fileValidation.errors.type ??
          fileValidation.errors.size ??
          'Foto tidak valid.',
      );
      return;
    }

    setSlotError(key, null);
    setBusy({ key, action: 'upload' });
    setActionError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();
      const uploaded = await uploadOrderPhoto(client, {
        orderId,
        stage: slot.stage,
        label: slot.label,
        file,
      });

      setPhotos((current) => {
        const filtered = current.filter(
          (photo) =>
            photo.stage !== slot.stage || photo.label !== slot.label,
        );
        return [...filtered, uploaded];
      });
      setNotice(
        `Foto ${PHOTO_STAGE_TEXT[slot.stage]} ${PHOTO_LABEL_TEXT[slot.label]} diunggah.`,
      );
    } catch (error) {
      setSlotError(
        key,
        errorMessage(error, 'Foto gagal diunggah. Coba lagi.'),
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(
    slot: OrderPhotoSlot,
    photo: OrderPhotoWithUrl,
  ) {
    if (busy) {
      return;
    }

    const key = slotKey(slot);
    setSlotError(key, null);
    setBusy({ key, action: 'delete' });
    setActionError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();
      await deleteOrderPhoto(client, photo);
      setPhotos((current) =>
        current.filter(
          (item) =>
            item.id !== photo.id ||
            item.stage !== slot.stage ||
            item.label !== slot.label,
        ),
      );
      setNotice(
        `Foto ${PHOTO_STAGE_TEXT[slot.stage]} ${PHOTO_LABEL_TEXT[slot.label]} dihapus.`,
      );
    } catch (error) {
      setActionError(
        errorMessage(error, 'Foto gagal dihapus. Coba lagi.'),
      );
    } finally {
      setBusy(null);
    }
  }

  const controlsDisabled = loading || busy !== null;

  return (
    <section className="customer-history order-photos">
      <h3>Foto Order</h3>
      <p className="form-hint">
        Unggah foto sebelum dan sesudah pengerjaan untuk setiap sisi sepatu.
        Format JPG, PNG, atau WebP dengan ukuran maksimal 10 MB.
      </p>

      {actionError ? (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      ) : null}

      {notice ? (
        <p className="form-notice" role="status">
          {notice}
        </p>
      ) : null}

      {loadError ? (
        <div className="form-error manager-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => void loadPhotos(orderId)}
            disabled={loading}
          >
            Coba lagi
          </button>
        </div>
      ) : loading ? (
        <p className="form-hint" role="status">
          Memuat foto Order...
        </p>
      ) : (
        <div className="order-photo-groups">
          {PHOTO_STAGES.map((stage) => {
            const stageSlots = ORDER_PHOTO_SLOTS.filter(
              (slot) => slot.stage === stage,
            );

            return (
              <div key={stage} className="order-photo-group">
                <h4>{PHOTO_STAGE_TEXT[stage]}</h4>
                <div className="order-photo-grid">
                  {stageSlots.map((slot) => {
                    const key = slotKey(slot);
                    const photo = photosBySlot.get(key) ?? null;
                    const slotError = slotErrors[key] ?? null;
                    const slotBusy =
                      busy?.key === key ? busy.action : null;
                    const inputId = `order-photo-${orderId}-${key}`;
                    const uploading = slotBusy === 'upload';
                    const deleting = slotBusy === 'delete';

                    return (
                      <article key={key} className="order-photo-slot">
                        <div className="order-photo-slot__header">
                          <span className="order-photo-slot__label">
                            {PHOTO_LABEL_TEXT[slot.label]}
                          </span>
                          {photo ? (
                            <span className="order-photo-slot__meta">
                              {formatPhotoSize(photo.sizeBytes)}
                            </span>
                          ) : null}
                        </div>

                        {photo ? (
                          <img
                            className="order-photo-slot__image"
                            src={photo.signedUrl}
                            alt={`Foto ${PHOTO_STAGE_TEXT[stage]} ${PHOTO_LABEL_TEXT[slot.label]}`}
                          />
                        ) : (
                          <div className="order-photo-slot__empty">
                            Belum ada foto
                          </div>
                        )}

                        <div className="order-photo-slot__actions">
                          <input
                            id={inputId}
                            className="order-photo-slot__file"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(event) => {
                              const file = event.target.files?.[0] ?? null;
                              event.target.value = '';

                              if (file) {
                                void handleUpload(slot, file);
                              }
                            }}
                            disabled={controlsDisabled}
                          />
                          <label
                            htmlFor={inputId}
                            className="button button--ghost button--small order-photo-upload"
                            aria-disabled={controlsDisabled}
                          >
                            {uploading
                              ? 'Mengunggah...'
                              : photo
                                ? 'Ganti'
                                : 'Unggah'}
                          </label>

                          {photo ? (
                            <a
                              className="button button--ghost button--small"
                              href={photo.signedUrl}
                              target="_blank"
                              rel="noreferrer"
                              aria-disabled={controlsDisabled}
                            >
                              Lihat
                            </a>
                          ) : null}

                          {photo ? (
                            <button
                              type="button"
                              className="button button--ghost button--small button--danger"
                              onClick={() => void handleDelete(slot, photo)}
                              disabled={controlsDisabled}
                            >
                              {deleting ? 'Menghapus...' : 'Hapus'}
                            </button>
                          ) : null}
                        </div>

                        {slotError ? (
                          <p className="field__error" role="alert">
                            {slotError}
                          </p>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
