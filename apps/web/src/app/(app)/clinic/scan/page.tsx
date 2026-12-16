'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, PageHeader } from '@/components/ui';
import { Field, TextInput } from '@/components/form-fields';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { VerificationResult } from '@/types';

type CameraState = 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported';

/**
 * Clinic verification screen:
 * - camera QR scanning via @zxing/browser where supported,
 * - manual short-code entry as a first-class fallback,
 * - verification result with confirm-and-check-in action.
 */
export default function ClinicScanPage() {
  const [camera, setCamera] = useState<CameraState>('idle');
  const [manualCode, setManualCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const lastCodeRef = useRef<string>('');
  const verifyingRef = useRef(false);
  const { toast } = useToast();

  const stopCamera = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      /* already stopped */
    }
    controlsRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => stopCamera, [stopCamera]);

  const verifyCode = useCallback(
    async (rawCode: string) => {
      if (verifyingRef.current) return;
      verifyingRef.current = true;
      setVerifying(true);
      setResult(null);
      lastCodeRef.current = rawCode;
      try {
        const res = await api<VerificationResult>('/verification/verify', {
          method: 'POST',
          body: { code: rawCode },
        });
        setResult(res);
        if (res.outcome !== 'VALID') toast('error', res.message);
      } catch (e) {
        toast('error', e instanceof ApiError ? e.message : 'Verification failed');
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [toast],
  );

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('unsupported');
      return;
    }
    setCamera('requesting');
    try {
      // Ask permission first for a clear denial message.
      const probe = await navigator.mediaDevices.getUserMedia({ video: true });
      probe.getTracks().forEach((t) => t.stop());

      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromVideoDevice(
        undefined,
        videoRef.current!,
        (scanResult) => {
          const text = scanResult?.getText();
          if (text && text !== lastCodeRef.current) {
            stopCamera();
            setCamera('idle');
            void verifyCode(text);
          }
        },
      );
      controlsRef.current = controls;
      setCamera('active');
    } catch (e) {
      const name = (e as Error).name;
      setCamera(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unsupported');
    }
  };

  const checkIn = async () => {
    if (!lastCodeRef.current) return;
    setCheckingIn(true);
    try {
      await api('/clinic/check-in', { method: 'POST', body: { code: lastCodeRef.current } });
      toast('success', 'Checked in successfully. The visit is now active.');
      setResult((r) => (r ? { ...r, outcome: 'ALREADY_USED', authorization: undefined, message: 'Checked in.' } : r));
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Check-in failed');
      // State may have changed on the server; re-verify to show the truth.
      await verifyCode(lastCodeRef.current);
    } finally {
      setCheckingIn(false);
    }
  };

  const valid = result?.outcome === 'VALID';
  const auth = result?.authorization;

  return (
    <>
      <PageHeader
        title="Verify an authorization"
        description="Scan the QR code from the requester's slip, or type the manual entry code."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Camera scan">
          <div className="flex flex-col items-center gap-4">
            <div className="relative flex aspect-square w-full max-w-xs items-center justify-center overflow-hidden rounded-lg border border-line bg-navy-950">
              <video
                ref={videoRef}
                muted
                playsInline
                className={`h-full w-full object-cover ${camera === 'active' ? '' : 'invisible'}`}
                aria-label="Camera preview for QR scanning"
              />
              {camera !== 'active' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  {camera === 'requesting' ? (
                    <p className="text-sm text-white/80">Starting camera…</p>
                  ) : (
                    <>
                      <svg width="40" height="40" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                        <path
                          d="M4 16V8a4 4 0 0 1 4-4h8M36 4h8a4 4 0 0 1 4 4v8M44 32v8a4 4 0 0 1-4 4h-8M12 44H8a4 4 0 0 1-4-4v-8"
                          stroke="#8fb3c9"
                          strokeWidth="3"
                          strokeLinecap="round"
                        />
                        <path d="M18 20h12M24 14v12" stroke="#2dd4bf" strokeWidth="3" strokeLinecap="round" />
                      </svg>
                      <p className="text-sm text-white/70">
                        {camera === 'denied'
                          ? 'Camera access was denied. Use manual entry, or allow camera access in the browser and try again.'
                          : camera === 'unsupported'
                            ? 'Camera scanning is not available in this browser. Use manual entry.'
                            : 'Start the camera and hold the QR code steady in view.'}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
            {camera === 'active' ? (
              <Button variant="secondary" onClick={stopCamera}>
                Stop camera
              </Button>
            ) : (
              <Button onClick={startCamera} disabled={camera === 'requesting' || verifying}>
                {camera === 'requesting' ? 'Starting…' : 'Start camera'}
              </Button>
            )}
          </div>
        </Card>

        <Card title="Manual entry">
          <p className="text-sm text-ink-600">
            If the camera is unavailable, ask the requester to dictate the entry code printed
            on their slip.
          </p>
          <form
            className="mt-4 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const code = manualCode.trim();
              if (code) void verifyCode(code);
            }}
          >
            <Field label="Entry code" htmlFor="manual-code" hint="For example: 7KQ2-M4X9-PD8L">
              <TextInput
                id="manual-code"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="XXXX-XXXX-XXXX"
                className="font-mono tracking-widest uppercase"
                autoComplete="off"
              />
            </Field>
            <Button type="submit" loading={verifying}>
              Verify code
            </Button>
          </form>
        </Card>
      </div>

      {result && (
        <div className="mt-6">
          <h2 className="mb-3 text-sm font-semibold text-navy-900">Verification result</h2>
          <div
            role="status"
            className={`rounded-lg border p-5 ${valid ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}
          >
            <p className={`text-sm font-semibold ${valid ? 'text-emerald-900' : 'text-red-900'}`}>
              {valid ? 'Valid — ready for check-in' : result.message}
            </p>
            {auth && (
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Requester
                  </dt>
                  <dd className="mt-0.5 text-sm font-medium text-ink-900">{auth.requesterName}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Category
                  </dt>
                  <dd className="mt-0.5 text-sm text-ink-900">
                    {CATEGORY_LABELS[auth.requesterCategory] ?? auth.requesterCategory}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Reference
                  </dt>
                  <dd className="mt-0.5 text-sm text-ink-900">{auth.referenceNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                    Valid until
                  </dt>
                  <dd className="mt-0.5 text-sm text-ink-900">{formatDateTime(auth.expiresAt)}</dd>
                </div>
              </dl>
            )}
            {valid && (
              <div className="mt-5">
                <p className="text-sm text-emerald-900">
                  Confirm the person's name matches, then complete the check-in. The code is
                  consumed and cannot be used again.
                </p>
                <Button className="mt-3" onClick={checkIn} loading={checkingIn}>
                  Confirm and check in
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
