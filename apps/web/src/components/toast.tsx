'use client';

import { createContext, useCallback, useContext, useState } from 'react';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface ToastContextValue {
  toast: (kind: ToastMessage['kind'], text: string) => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  const toast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = nextId++;
    setMessages((m) => [...m, { id, kind, text }]);
    setTimeout(() => {
      setMessages((m) => m.filter((x) => x.id !== id));
    }, 5000);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
      >
        {messages.map((m) => (
          <div
            key={m.id}
            role={m.kind === 'error' ? 'alert' : 'status'}
            className={
              m.kind === 'error'
                ? 'rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg'
                : m.kind === 'success'
                  ? 'rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 shadow-lg'
                  : 'rounded-md border border-navy-100 bg-white px-4 py-3 text-sm text-navy-900 shadow-lg'
            }
          >
            {m.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
