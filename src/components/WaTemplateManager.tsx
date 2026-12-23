import { useCallback, useEffect, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import {
  EMPTY_WA_TEMPLATE,
  WA_TEMPLATE_PLACEHOLDERS,
  validateWaTemplate,
  type WaTemplate,
  type WaTemplateField,
} from '../lib/domain/wa-template';
import {
  createWaTemplate,
  deleteWaTemplate,
  fetchWaTemplates,
  updateWaTemplate,
} from '../lib/wa-template-data';
import { describeLoadError, isConfigError, isNetworkError } from '../lib/domain/sync';
import { getSupabaseClient } from '../lib/supabase';

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

export function WaTemplateManager() {
  const [templates, setTemplates] = useState<WaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [values, setValues] = useState<WaTemplate>(EMPTY_WA_TEMPLATE);
  const [errors, setErrors] = useState<Partial<Record<WaTemplateField, string>>>(
    {},
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const data = await fetchWaTemplates(getSupabaseClient());
      setTemplates(data);
    } catch (error) {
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

  function updateField<K extends WaTemplateField>(field: K, value: WaTemplate[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
    setSubmitError(null);
    setNotice(null);
  }

  function resetForm() {
    setValues(EMPTY_WA_TEMPLATE);
    setErrors({});
    setEditingId(null);
    setSubmitError(null);
  }

  function startEdit(template: WaTemplate) {
    if (!template.id) {
      return;
    }

    setEditingId(template.id);
    setValues({
      name: template.name,
      content: template.content,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalized: WaTemplate = {
      name: values.name.trim(),
      content: values.content.trim(),
    };
    const validation = validateWaTemplate(normalized);
    setErrors(validation.errors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian yang ditandai.');
      return;
    }

    setSaving(true);
    setSubmitError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();

      if (editingId) {
        const saved = await updateWaTemplate(client, editingId, normalized);
        setTemplates((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        );
        setNotice('Template pesan WA tersimpan.');
      } else {
        const saved = await createWaTemplate(client, normalized);
        setTemplates((current) => [...current, saved]);
        setNotice('Template pesan WA ditambahkan.');
      }

      setValues(EMPTY_WA_TEMPLATE);
      setErrors({});
      setEditingId(null);
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menyimpan template pesan WA. Coba lagi.'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(template: WaTemplate) {
    if (!template.id) {
      return;
    }

    const confirmed = window.confirm(`Hapus template "${template.name}"?`);
    if (!confirmed) {
      return;
    }

    setDeletingId(template.id);
    setSubmitError(null);
    setNotice(null);

    try {
      await deleteWaTemplate(getSupabaseClient(), template.id);
      setTemplates((current) =>
        current.filter((item) => item.id !== template.id),
      );
      if (editingId === template.id) {
        resetForm();
      }
      setNotice('Template pesan WA dihapus.');
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menghapus template pesan WA. Coba lagi.'),
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="settings-card">
      <div className="settings-card__header">
        <h2>Template pesan WA</h2>
        <p>
          Buat template pesan WhatsApp untuk mengabari Pelanggan. Gunakan
          placeholder berikut agar isinya terisi otomatis.
        </p>
      </div>

      <p className="placeholder-hint">
        {WA_TEMPLATE_PLACEHOLDERS.map((placeholder) => (
          <span key={placeholder.token} className="placeholder-hint__item">
            <code>{placeholder.token}</code> {placeholder.label}
          </span>
        ))}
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
      ) : null}

      {submitError ? (
        <p className="form-error" role="alert">
          {submitError}
        </p>
      ) : null}

      {notice ? (
        <p className="form-notice" role="status">
          {notice}
        </p>
      ) : null}

      {loading ? (
        <p className="form-hint" role="status">
          Memuat template pesan WA...
        </p>
      ) : templates.length === 0 ? (
        <p className="manager-empty">Belum ada template pesan WA.</p>
      ) : (
        <ul className="item-list">
          {templates.map((template) => (
            <li key={template.id ?? template.name} className="item-row">
              <div className="item-row__main">
                <div className="item-row__title">{template.name}</div>
                <p className="item-row__description item-row__description--pre">
                  {template.content}
                </p>
              </div>
              <div className="item-row__actions">
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => startEdit(template)}
                  disabled={saving || deletingId !== null}
                >
                  Ubah
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small button--danger"
                  onClick={() => void handleDelete(template)}
                  disabled={saving || deletingId !== null}
                >
                  {deletingId === template.id ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="manager-form" onSubmit={handleSubmit} noValidate>
        <h3 className="manager-form__title">
          {editingId ? 'Ubah template pesan WA' : 'Tambah template pesan WA'}
        </h3>

        <div className="field">
          <Label.Root className="field__label" htmlFor="wa-template-name">
            Nama template
          </Label.Root>
          <input
            id="wa-template-name"
            className="field__input"
            type="text"
            value={values.name}
            placeholder="Misalnya Update proses"
            onChange={(event) => updateField('name', event.target.value)}
            disabled={saving}
          />
          {errors.name ? (
            <p className="field__error" role="alert">
              {errors.name}
            </p>
          ) : null}
        </div>

        <div className="field">
          <Label.Root className="field__label" htmlFor="wa-template-content">
            Isi pesan
          </Label.Root>
          <textarea
            id="wa-template-content"
            className="field__textarea"
            rows={6}
            value={values.content}
            placeholder={
              'Halo {nama_pelanggan}, Order {id_order} dengan Layanan {layanan} sudah siap diambil.'
            }
            onChange={(event) => updateField('content', event.target.value)}
            disabled={saving}
          />
          {errors.content ? (
            <p className="field__error" role="alert">
              {errors.content}
            </p>
          ) : null}
        </div>

        <div className="manager-form__actions">
          {editingId ? (
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={resetForm}
              disabled={saving}
            >
              Batal
            </button>
          ) : null}
          <button
            type="submit"
            className="button button--primary button--small"
            disabled={saving}
          >
            {saving
              ? 'Menyimpan...'
              : editingId
                ? 'Simpan perubahan'
                : 'Tambah template'}
          </button>
        </div>
      </form>
    </section>
  );
}
