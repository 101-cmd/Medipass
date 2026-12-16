'use client';

/**
 * MediPass wordmark: a cross-and-shield mark drawn in code from the brand
 * tokens (navy + teal). No third-party assets.
 */
export function Logo({ inverted = false }: { inverted?: boolean }) {
  const navy = inverted ? '#ffffff' : '#0f2a4a';
  const teal = '#0f766e';
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 32 32"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="7" fill={navy} />
      <path
        d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6V7z"
        fill={inverted ? navy : '#ffffff'}
      />
      <rect x="14.5" y="3" width="3" height="26" rx="1.5" fill={teal} />
      <rect x="3" y="14.5" width="26" height="3" rx="1.5" fill={teal} />
    </svg>
  );
}

export function Wordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Logo inverted={inverted} />
      <span
        className={`text-[17px] font-semibold tracking-tight ${
          inverted ? 'text-white' : 'text-navy-900'
        }`}
      >
        MediPass
      </span>
    </span>
  );
}
