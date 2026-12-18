import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { useAdmin } from '../../context/AdminContext';
import { Badge, Button, Card, ErrorNote, formatDate } from './ui';

/**
 * Admin: switch admin approval on or off. Off (for testing), new shops and
 * restaurants, hosts, taxi drivers, business-type changes and finished host
 * events are approved at once, and switching off approves everything waiting.
 * Withdrawals always wait for an admin. Only the owner (super admin) can switch it.
 */
export default function ApprovalSwitchCard() {
  const { isOwner } = useAdmin();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'approvals'], queryFn: () => adminApi.approvalSettings() });
  const [released, setReleased] = useState(null);

  const mutation = useMutation({
    mutationFn: (required) => adminApi.saveApprovalSettings({ required }),
    onSuccess: (data) => {
      queryClient.setQueryData(['admin', 'approvals'], { required: data.required, updated_at: data.updated_at });
      setReleased(data.required ? null : data.released || null);
    },
  });

  const required = query.data?.required;
  const releasedTotal = released ? Object.values(released).reduce((sum, n) => sum + Number(n || 0), 0) : 0;

  return (
    <Card
      title="Admin approval"
      description="Choose whether new accounts wait for an admin to approve them."
      action={<ShieldCheck className="w-5 h-5 text-stone-400" />}
    >
      {query.error ? (
        <ErrorNote error={query.error} />
      ) : !query.data ? (
        <p className="text-sm text-stone-400">Loading…</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            {required ? <Badge tone="green">Approval is on</Badge> : <Badge tone="amber">Approval is off</Badge>}
            {query.data.updated_at && (
              <span className="text-xs text-stone-500">Last changed {formatDate(query.data.updated_at)}</span>
            )}
          </div>
          <p className="text-sm text-stone-600">
            {required
              ? 'New shops and restaurants, hosts and taxi drivers wait until an admin approves them.'
              : 'New shops and restaurants, hosts and taxi drivers are approved at once, so people can test the system.'}
          </p>
          <p className="text-xs text-stone-500">Withdrawals always wait for an admin.</p>

          {isOwner ? (
            <Button
              variant={required ? 'secondary' : 'primary'}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(!required)}
            >
              {mutation.isPending ? 'Saving…' : required ? 'Turn approval off' : 'Turn approval on'}
            </Button>
          ) : (
            <Badge>Only the owner can change this</Badge>
          )}
          {mutation.error && <ErrorNote error={mutation.error} />}
          {released && (
            <p className="text-sm text-emerald-700">
              {releasedTotal === 0 ? 'Nothing was waiting.' : `Approved ${releasedTotal} waiting.`}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
