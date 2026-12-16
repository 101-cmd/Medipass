'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Field, TextArea } from '@/components/form-fields';
import { PageHeader, Card } from '@/components/ui';

const schema = z.object({
  purpose: z
    .string()
    .min(10, 'Describe the reason in at least 10 characters')
    .max(300, 'Keep it under 300 characters'),
});
type FormData = z.infer<typeof schema>;

export default function NewRequestPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) });

  const purpose = watch('purpose') ?? '';

  const onSubmit = async (data: FormData) => {
    setError(null);
    try {
      await api('/requests', { method: 'POST', body: data });
      router.push('/requests');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Unable to submit the request.');
    }
  };

  return (
    <>
      <PageHeader
        title="New clinic access request"
        description="Submit a request for permission to visit the clinic. An approving officer will review it."
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form className="flex flex-col gap-4" onSubmit={handleSubmit(onSubmit)} noValidate>
            {error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                {error}
              </p>
            )}
            <Field
              label="Reason for the visit"
              htmlFor="purpose"
              error={errors.purpose?.message}
              hint="Keep it brief and administrative (for example: routine consultation, scheduled screening). Do not enter sensitive medical details."
            >
              <TextArea
                id="purpose"
                maxLength={300}
                placeholder="Brief administrative reason for the visit"
                invalid={!!errors.purpose}
                {...register('purpose')}
              />
            </Field>
            <p className="text-right text-xs text-ink-600">{purpose.length}/300</p>
            <div className="flex justify-end">
              <Button type="submit" loading={isSubmitting}>
                Submit request
              </Button>
            </div>
          </form>
        </Card>
        <Card title="How it works">
          <ol className="flex list-decimal flex-col gap-2 pl-4 text-sm text-ink-600">
            <li>Submit this form. The request starts as pending.</li>
            <li>An approving officer reviews it.</li>
            <li>If approved, a QR authorization is issued with a validity period.</li>
            <li>Open the digital slip and present its QR code at the clinic.</li>
            <li>The QR code works for a single check-in only.</li>
          </ol>
        </Card>
      </div>
    </>
  );
}
