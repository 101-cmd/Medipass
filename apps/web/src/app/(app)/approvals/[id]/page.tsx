'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { StatusBadge } from '@/components/status-badge';
import { Dialog } from '@/components/dialog';
import { Field, TextArea } from '@/components/form-fields';
import { formatDateTime, CATEGORY_LABELS } from '@/lib/format';
import { useToast } from '@/components/toast';
import type { RequestSummary } from '@/types';

export default function ApprovalReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const [request, setRequest] = useState<RequestSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    api<RequestSummary>(`/approvals/${id}`)
      .then(setRequest)
      .then(() => setError(null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, [id]);

  const approveForm = useForm<{ note: string }>({ defaultValues: { note: '' } });
  const rejectForm = useForm<{ reason: string }>({
    resolver: zodResolver(z.object({ reason: z.string().min(10, 'A reason is required (min 10 characters)').max(500) })),
    defaultValues: { reason: '' },
  });

  const approve = approveForm.handleSubmit(async ({ note }) => {
    setSubmitting(true);
    try {
      await api(`/approvals/${id}/approve`, { method: 'POST', body: { note: note || undefined } });
      toast('success', 'Request approved. The requester has been notified.');
      setAction(null);
      router.push('/approvals');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Approval failed');
    } finally {
      setSubmitting(false);
    }
  });

  const reject = rejectForm.handleSubmit(async ({ reason }) => {
    setSubmitting(true);
    try {
      await api(`/approvals/${id}/reject`, { method: 'POST', body: { reason } });
      toast('success', 'Request rejected. The requester has been notified.');
      setAction(null);
      router.push('/approvals');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Rejection failed');
    } finally {
      setSubmitting(false);
    }
  });

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} retry={load} />;
  if (!request) return null;

  const pending = request.status === 'PENDING';

  return (
    <>
      <PageHeader
        title={request.referenceNumber}
        description={`Submitted ${formatDateTime(request.submittedAt)} by ${request.requester.name}`}
        actions={
          pending ? (
            <>
              <Button variant="danger" onClick={() => setAction('reject')}>
                Reject
              </Button>
              <Button onClick={() => setAction('approve')}>Approve</Button>
            </>
          ) : (
            <StatusBadge status={request.status} />
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Requester">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Name</dt>
              <dd className="mt-1 text-sm text-ink-900">{request.requester.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Email</dt>
              <dd className="mt-1 text-sm text-ink-900">{request.requester.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">Category</dt>
              <dd className="mt-1 text-sm text-ink-900">
                {CATEGORY_LABELS[request.requester.category] ?? request.requester.category}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-ink-600">
                Member reference
              </dt>
              <dd className="mt-1 text-sm text-ink-900">
                {request.requester.memberReference ?? '—'}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="Request">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-600">
            Reason for the visit
          </p>
          <p className="mt-1 text-sm text-ink-900">{request.purpose}</p>
          {!pending && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-600">
                {request.status === 'REJECTED' ? 'Rejection reason' : 'Decision note'}
              </p>
              <p className="mt-1 text-sm text-ink-900">{request.decisionNote ?? '—'}</p>
            </div>
          )}
        </Card>
      </div>

      <p className="mt-6">
        <Link href="/approvals" className="text-sm font-medium text-teal-accent hover:underline">
          ← Back to queue
        </Link>
      </p>

      <Dialog
        open={action === 'approve'}
        onClose={() => setAction(null)}
        title="Approve this request?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button onClick={approve} loading={submitting}>
              Confirm approval
            </Button>
          </>
        }
      >
        <p>
          Approving issues a single-use QR authorization to {request.requester.name}. The
          authorization is valid for the configured validity period.
        </p>
        <div className="mt-4">
          <Field label="Decision note (optional)" htmlFor="approve-note">
            <TextArea
              id="approve-note"
              maxLength={500}
              placeholder="Optional note shown to the requester"
              {...approveForm.register('note')}
            />
          </Field>
        </div>
      </Dialog>

      <Dialog
        danger
        open={action === 'reject'}
        onClose={() => setAction(null)}
        title="Reject this request"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAction(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={reject} loading={submitting}>
              Confirm rejection
            </Button>
          </>
        }
      >
        <p>A reason is required and will be shown to the requester.</p>
        <div className="mt-4">
          <Field
            label="Rejection reason"
            htmlFor="reject-reason"
            error={rejectForm.formState.errors.reason?.message}
          >
            <TextArea
              id="reject-reason"
              maxLength={500}
              placeholder="Why is this request rejected?"
              invalid={!!rejectForm.formState.errors.reason}
              {...rejectForm.register('reason')}
            />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
