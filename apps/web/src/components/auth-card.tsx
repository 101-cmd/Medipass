'use client';

import type { ReactNode } from 'react';
import { Wordmark } from '@/components/logo';

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-[440px]',
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}) {
  return (
    <main className="flex min-h-dvh flex-col justify-center bg-surface-1 px-4 py-6 sm:px-6 sm:py-10">
      <div
        className={`mx-auto w-full ${maxWidth} rounded-2xl border border-line/60 bg-surface-0 p-6 shadow-[0_8px_30px_rgba(15,42,74,0.06)] sm:rounded-3xl sm:p-10`}
      >
        <div className="flex flex-col items-center text-center">
          <div className="scale-110">
            <Wordmark />
          </div>
          <h1 className="mt-5 text-xl font-bold tracking-tight text-navy-900 sm:text-2xl">
            {title}
          </h1>
          <p className="mt-1.5 text-sm text-ink-600">{subtitle}</p>
        </div>

        <div className="mt-6">{children}</div>

        {footer && (
          <>
            <div className="my-6 border-t border-line/80" />
            <div className="text-center text-sm text-ink-600">{footer}</div>
          </>
        )}
      </div>
    </main>
  );
}

export function ArrowRightIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}
