import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import {
  renderWaTemplate,
  type WaTemplate,
  type WaTemplateData,
} from '../lib/domain/wa-template';
import { buildWhatsAppLink } from '../lib/domain/wa-message';
import { fetchWaTemplates } from '../lib/wa-template-data';
import { getSupabaseClient } from '../lib/supabase';

interface WaMessagePanelProps {
  data: WaTemplateData;
  waNumber?: string | null;
}

function templateKey(template: WaTemplate): string {
  return template.id ?? template.name;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function WaMessagePanel({ data, waNumber }: WaMessagePanelProps) {
  const fieldId = useId();
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [message, setMessage] = useState('');
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const list = await fetchWaTemplates(getSupabaseClient());
      setTemplates(list);
      setSelectedKey((current) => {
        if (current && list.some((item) => templateKey(item) === current)) {
          return current;
        }

        return list.length > 0 ? templateKey(list[0]) : '';
      });
    } catch (error) {
      setTemplates([]);
      setLoadError(
        errorMessage(error, 'Template pesan WA gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const selectedTemplate = useMemo(() => {
    if (templates.length === 0) {
      return null;
    }

    return (
      templates.find((item) => templateKey(item) === selectedKey) ??
      templates[0]
    );
  }, [templates, selectedKey]);

  useEffect(() => {
    setMessage(
      selectedTemplate ? renderWaTemplate(selectedTemplate.content, data) : '',
    );
    setCopyNotice(null);
    setCopyError(null);
  }, [selectedTemplate, data]);

  const link = buildWhatsAppLink({ phone: waNumber, message });

  async function handleCopy() {
    setCopyNotice(null);
    setCopyError(null);

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard tidak tersedia.');
      }

      await navigator.clipboard.writeText(message);
      setCopyNotice('Pesan disalin ke clipboard.');

      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }

      copyTimerRef.current = window.setTimeout(() => {
        setCopyNotice(null);
        copyTimerRef.current = null;
      }, 2500);
    } catch {
      setCopyError('Gagal menyalin pesan. Salin teks secara manual.');
    }
  }

  return (
    <section className="customer-history wa-message">
      <h3>Pesan WhatsApp</h3>
      <p className="form-hint">
        Pilih template pesan WA dari Pengaturan Brand, sunting bila perlu, lalu
        salin pesan atau buka WhatsApp.
      </p>

      {loadError ? (
        <div className="form-error manager-error" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => void loadTemplates()}
            disabled={loading}
          >
            Coba lagi
          </button>
        </div>
      ) : loading ? (
        <p className="form-hint" role="status">
          Memuat template pesan WA...
        </p>
      ) : templates.length === 0 || !selectedTemplate ? (
        <p className="manager-empty">
          Belum ada template pesan WA. Tambahkan template pesan WA di halaman
          Pengaturan terlebih dahulu.
        </p>
      ) : (
        <>
          <div className="field">
            <Label.Root className="field__label" htmlFor={`${fieldId}-template`}>
              Template pesan WA
            </Label.Root>
            <select
              id={`${fieldId}-template`}
              className="field__input"
              value={selectedKey || templateKey(selectedTemplate)}
              onChange={(event) => {
                setSelectedKey(event.target.value);
                setCopyNotice(null);
                setCopyError(null);
              }}
            >
              {templates.map((template) => {
                const key = templateKey(template);

                return (
                  <option key={key} value={key}>
                    {template.name}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor={`${fieldId}-message`}>
              Pratinjau pesan
            </Label.Root>
            <textarea
              id={`${fieldId}-message`}
              className="field__textarea"
              rows={8}
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setCopyNotice(null);
                setCopyError(null);
              }}
            />
            <p className="form-hint">
              Pesan sudah terisi dari data Order dan bisa diedit sebelum
              dikirim.
            </p>
          </div>

          {copyError ? (
            <p className="form-error" role="alert">
              {copyError}
            </p>
          ) : null}

          {copyNotice ? (
            <p className="form-notice" role="status">
              {copyNotice}
            </p>
          ) : null}

          <div className="wa-message__actions">
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => void handleCopy()}
              disabled={!message.trim()}
            >
              Salin pesan
            </button>

            {link ? (
              <a
                className="button button--primary button--small"
                href={link}
                target="_blank"
                rel="noopener noreferrer"
              >
                Buka WhatsApp
              </a>
            ) : (
              <button
                type="button"
                className="button button--primary button--small"
                disabled
              >
                Buka WhatsApp
              </button>
            )}
          </div>

          {!link ? (
            <p className="form-hint">
              Nomor WA Pelanggan belum tersedia atau tidak valid. Periksa data
              Pelanggan sebelum mengirim pesan.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
