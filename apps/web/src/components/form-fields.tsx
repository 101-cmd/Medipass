'use client';

import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { useId } from 'react';

export function Field({
  label,
  error,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink-900">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-ink-600">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const inputClass = (invalid?: boolean, uiSize: 'md' | 'lg' = 'md') =>
  `w-full border text-ink-900 placeholder:text-ink-300 ${
    uiSize === 'lg'
      ? 'rounded-xl px-4 py-3 text-base sm:text-sm'
      : 'rounded-md px-3 py-2 text-sm'
  } ${
    invalid
      ? 'border-red-400 bg-red-50/40'
      : 'border-line bg-white hover:border-ink-300 focus:border-teal-accent focus:ring-2 focus:ring-teal-accent/15'
  } outline-none transition-colors`;

export function TextInput({
  invalid,
  uiSize = 'md',
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; uiSize?: 'md' | 'lg' }) {
  return (
    <input
      {...rest}
      aria-invalid={invalid}
      className={`${inputClass(invalid, uiSize)} ${className}`}
    />
  );
}

export function TextArea({
  invalid,
  className = '',
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      {...rest}
      aria-invalid={invalid}
      className={`${inputClass(invalid)} min-h-[96px] resize-y ${className}`}
    />
  );
}

export function Select({
  invalid,
  uiSize = 'md',
  className = '',
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean; uiSize?: 'md' | 'lg' }) {
  return (
    <select
      {...rest}
      aria-invalid={invalid}
      className={`${inputClass(invalid, uiSize)} ${className}`}
    >
      {children}
    </select>
  );
}

export function useFieldId(prefix: string) {
  return useId().replace(/:/g, '') + prefix;
}
