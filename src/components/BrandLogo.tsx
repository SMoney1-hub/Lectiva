import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  light?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, light = false }) => (
  <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
    <svg
      width={compact ? 26 : 30}
      height={compact ? 26 : 30}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" fill={light ? '#FFFFFF' : '#1E3A8A'} />
      <path
        d="M16 42V22.5C16 20.84 17.34 19.5 19 19.5H27.5C29.99 19.5 32 21.51 32 24V45C30.5 43 28 42 25.25 42H16Z"
        fill={light ? '#1E3A8A' : '#FFFFFF'}
      />
      <path
        d="M48 42V22.5C48 20.84 46.66 19.5 45 19.5H36.5C34.01 19.5 32 21.51 32 24V45C33.5 43 36 42 38.75 42H48Z"
        fill={light ? '#1E40AF' : '#E2E8F0'}
      />
      <path d="M32 13L41.5 17.8L32 22.6L22.5 17.8L32 13Z" fill="#0D9488" />
    </svg>
    <span
      className={`font-semibold tracking-tight ${compact ? 'text-base' : 'text-lg'} ${
        light ? 'text-white' : 'text-slate-900'
      }`}
      style={{ fontFamily: 'var(--font-display)' }}
    >
      Lectiva
    </span>
  </span>
);
