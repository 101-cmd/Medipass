'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/button';
import { Card, ErrorState, Loading, PageHeader } from '@/components/ui';
import { Field, TextInput } from '@/components/form-fields';
import { RequireRole } from '@/components/require-role';
import { useToast } from '@/components/toast';
import type { PublicSettings } from '@/types';

function SettingsInner() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [defaultValidityHours, setDefaultValidityHours] = useState(72);
  const { toast } = useToast();

  useEffect(() => {
    api<PublicSettings>('/settings')
      .then((s) => {
        setSettings(s);
        setOrganizationName(s.organizationName);
        setDefaultValidityHours(s.defaultValidityHours);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (organizationName.trim().length < 2) {
      toast('error', 'Organization name must be at least 2 characters.');
      return;
    }
    if (!Number.isInteger(defaultValidityHours) || defaultValidityHours < 1 || defaultValidityHours > 720) {
      toast('error', 'Validity must be a whole number of hours between 1 and 720.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api<PublicSettings>('/settings', {
        method: 'PATCH',
        body: { organizationName: organizationName.trim(), defaultValidityHours },
      });
      setSettings(updated);
      toast('success', 'Settings saved. The organization name now appears across the app and on slips.');
    } catch (e) {
      toast('error', e instanceof ApiError ? e.message : 'Unable to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (error) return <ErrorState message={error} />;
  if (!settings) return null;

  return (
    <>
      <PageHeader
        title="System settings"
        description="Safe, operator-configurable values. Secrets and credentials are managed through environment variables."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Branding and validity">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field
              label="Organization display name"
              htmlFor="org-name"
              hint="Shown on sign-in, dashboards and authorization slips."
            >
              <TextInput
                id="org-name"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                maxLength={100}
              />
            </Field>
            <Field
              label="Default authorization validity (hours)"
              htmlFor="validity"
              hint="How long a newly approved authorization stays valid before check-in (1–720 hours)."
            >
              <TextInput
                id="validity"
                type="number"
                min={1}
                max={720}
                value={defaultValidityHours}
                onChange={(e) => setDefaultValidityHours(Number(e.target.value))}
              />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                Save settings
              </Button>
            </div>
          </form>
        </Card>

        <Card title="How these settings apply">
          <ul className="flex list-disc flex-col gap-2 pl-4 text-sm text-ink-600">
            <li>The organization name is a system setting — never a hard-coded value — and updates take effect immediately.</li>
            <li>Existing authorizations keep the validity they were issued with; the new value applies to future approvals.</li>
            <li>Every change is recorded in the audit log with the previous and new values.</li>
            <li>Only administrators can change these values; the API enforces this on the server.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}

export default function AdminSettingsPage() {
  return (
    <RequireRole roles={['ADMIN']}>
      <SettingsInner />
    </RequireRole>
  );
}
