import { describe, expect, it } from 'vitest';
import {
  createLoadErrorState,
  describeLoadError,
  formatLastSynced,
} from '../../src/lib/domain/sync';

describe('describeLoadError', () => {
  it('memberi pesan koneksi untuk error jaringan', () => {
    expect(describeLoadError(new Error('TypeError: Failed to fetch'))).toContain(
      'koneksi internet',
    );
  });

  it('memberi pesan umum untuk error lain', () => {
    const message = describeLoadError(new Error('permission denied'));
    expect(message).toContain('gagal dimuat');
  });

  it('tetap memberi pesan saat cause bukan Error', () => {
    expect(describeLoadError('unknown')).toContain('gagal dimuat');
    expect(describeLoadError(undefined)).toContain('gagal dimuat');
  });
});

describe('createLoadErrorState', () => {
  it('menyimpan pesan dan waktu sinkron terakhir sebagai ISO', () => {
    const state = createLoadErrorState(
      new Error('Failed to fetch'),
      new Date('2026-06-15T10:30:00.000Z'),
    );

    expect(state.message).toContain('koneksi internet');
    expect(state.lastSyncedAt).toBe('2026-06-15T10:30:00.000Z');
  });

  it('mempertahankan null bila belum pernah tersinkron', () => {
    const state = createLoadErrorState(new Error('boom'), null);
    expect(state.lastSyncedAt).toBeNull();
  });
});

describe('formatLastSynced', () => {
  it('menampilkan belum pernah tersinkron bila null', () => {
    expect(formatLastSynced(null)).toBe('Belum pernah tersinkron');
  });

  it('memformat waktu sinkron terakhir', () => {
    const formatted = formatLastSynced('2026-06-15T10:30:00.000Z');
    expect(formatted).toContain('2026');
    expect(formatted).not.toBe('Belum pernah tersinkron');
  });
});
