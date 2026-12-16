'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import QRCode from 'qrcode';
import { api, apiDownload } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import type { SlipData } from '@/types';

export default function SlipPage() {
  const { id } = useParams<{ id: string }>();
  const [slip, setSlip] = useState<SlipData | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    api<SlipData>(`/requests/${id}/authorization`)
      .then(async (s) => {
        setSlip(s);
        if (s.qrPayload) {
          setQrDataUrl(await QRCode.toDataURL(s.qrPayload, { margin: 1, width: 420 }));
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!slip) return null;

  const active = slip.status === 'ACTIVE' && slip.qrPayload;

  const download = async () => {
    setDownloading(true);
    try {
      await apiDownload(
        `/requests/${id}/authorization/pdf`,
        `medipass-${slip.referenceNumber}.pdf`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Authorization slip"
        description={`Reference ${slip.referenceNumber} · ${slip.organizationName}`}
        actions={
          active ? (
            <Button onClick={download} loading={downloading}>
              Download PDF
            </Button>
          ) : null
        }
      />

      {!active && (
        <div
          role="status"
          className="mb-6 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-ink-900"
        >
          This authorization is <strong>{slip.status.toLowerCase()}</strong> or no longer active,
          so the QR code is not shown. <StatusBadge status={slip.status} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          {active ? (
            <div className="flex flex-col items-center gap-4 py-2">
              {/* The QR encodes only an opaque verification URL. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl ?? ''}
                alt="Authorization QR code"
                className="h-56 w-56 rounded-md border border-line bg-white p-2"
              />
              <p className="text-center text-sm text-ink-600">
                Present this code to clinic personnel. It is valid for a single check-in.
              </p>
            </div>
          ) : (
            <div className="flex h-56 items-center justify-center rounded-md border border-dashed border-line bg-surface-1 text-sm text-ink-600">
              QR code unavailable
            </div>
          )}
        </Card>

        <Card title="Authorization details" className="lg:col-span-3">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Requester
              </dt>
              <dd className="mt-1 text-sm font-medium text-ink-900">{slip.requesterName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Category
              </dt>
              <dd className="mt-1 text-sm text-ink-900">
                {CATEGORY_LABELS[slip.requesterCategory] ?? slip.requesterCategory}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Issued</dt>
              <dd className="mt-1 text-sm text-ink-900">{formatDateTime(slip.issuedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Valid until
              </dt>
              <dd className="mt-1 text-sm text-ink-900">{formatDateTime(slip.expiresAt)}</dd>
            </div>
            {slip.shortCode && active && (
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Manual entry code
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold tracking-widest text-navy-900">
                  {slip.shortCode}
                </dd>
                <dd className="mt-1 text-xs text-ink-600">
                  Dictate this code to clinic personnel if the camera cannot read the QR code.
                </dd>
              </div>
            )}
          </dl>
          <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-ink-600">
            This slip is valid only under the verification rules of the MediPass system. It
            certifies administrative authorization to visit the clinic — it is not proof of any
            medical condition and contains no medical information. If the authorization is
            revoked or expires before check-in, the QR code will be rejected. Do not share it
            with anyone who does not need to verify it.
          </p>
        </Card>
      </div>

      <p className="mt-6">
        <Link href="/requests" className="text-sm font-medium text-teal-accent hover:underline">
          ← Back to my requests
        </Link>
      </p>
    </>
  );
}
