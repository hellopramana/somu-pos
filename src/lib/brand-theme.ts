import {
  DEFAULT_ACCENT_COLOR,
  deriveAccentPalette,
  normalizeAccentColor,
} from './domain/brand';

export function applyBrandAccent(accentColor: string | null | undefined): void {
  if (typeof document === 'undefined') {
    return;
  }

  const resolved =
    normalizeAccentColor(accentColor) ?? DEFAULT_ACCENT_COLOR;
  const palette = deriveAccentPalette(resolved);
  const root = document.documentElement;

  root.style.setProperty('--color-primary', palette.primary);
  root.style.setProperty('--color-primary-hover', palette.hover);
  root.style.setProperty('--color-primary-soft', palette.soft);
  root.style.setProperty('--color-primary-focus', palette.focusRing);
}
