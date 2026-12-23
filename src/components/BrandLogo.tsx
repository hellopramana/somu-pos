import { brandInitials } from '../lib/domain/brand';

interface BrandLogoProps {
  logoUrl: string | null;
  name: string;
  className?: string;
}

export function BrandLogo({ logoUrl, name, className = '' }: BrandLogoProps) {
  const classes = `brand-logo${className ? ` ${className}` : ''}`;

  if (logoUrl) {
    return (
      <img
        className={classes}
        src={logoUrl}
        alt={`Logo ${name}`}
      />
    );
  }

  return (
    <span className={`${classes} brand-logo--mark`} aria-hidden="true">
      {brandInitials(name)}
    </span>
  );
}
