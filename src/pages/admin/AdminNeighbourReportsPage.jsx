import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { adminApi } from '../../api/adminApi';
import { useAdmin } from '../../context/AdminContext';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
  formatDate,
} from '../../components/admin-dashboard/ui';

const REASON = { spam: 'Spam', harassment: 'Harassment', scam: 'Scam', inappropriate: 'Inappropriate', other: 'Other' };
const ACTION = { none: 'Dismissed', warned: 'Warned', restricted: 'Stopped from sending' };

/**
 * Support: My Neighbour reports. Admins see only what was reported (a copy of
 * that one message), never the rest of the private chat. Every decision is
 * written to the audit log.
 */
export default function AdminNeighbourReportsPage() {
  const { can } = useAdmin();
  const canWrite = can('neighbour:write');
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [handling, setHandling] = useState(null);
  const query = useQuery({
    queryKey: ['admin', 'neighbour-reports', status, page],
    queryFn: () => adminApi.neighbourReports({ status: status || undefined, page, limit: 20 }),
    refetchInterval: 30000,
  });
  const lift = useMutation({
    mutationFn: (id) => adminApi.liftNeighbourRestriction(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'neighbour-reports'] }),
  });
  const items = query.data?.items || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Neighbour reports"
        description="People reported in direct messages. You see only the reported message, never the whole conversation."
      />
      <Card bodyClassName="p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {[['open', 'Open'], ['actioned', 'Acted on'], ['dismissed', 'Dismissed'], ['', 'All']].map(([key, label]) => (
            <Button key={key || 'all'} size="sm" variant={status === key ? 'primary' : 'secondary'} onClick={() => { setStatus(key); setPage(1); }}>
              {label}
            </Button>
          ))}
        </div>
        {query.error ? (
          <ErrorNote error={query.error} />
        ) : query.isLoading ? (
          <LoadingBlock />
        ) : items.length === 0 ? (
          <EmptyState icon={Flag} title="No reports" description="Nothing to look at here." />
        ) : (
          <ul className="space-y-3">
            {items.map((report) => (
              <li key={report.id} className="rounded-2xl border border-stone-200 p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="red">{REASON[report.reason] || report.reason}</Badge>
                  <span className="text-sm font-bold text-gray-900" data-no-translate>{report.reported_name}</span>
                  {report.reported_username && <span className="text-xs text-stone-500" data-no-translate>@{report.reported_username}</span>}
                  {report.reports_against_person > 1 && <Badge tone="amber">{`${report.reports_against_person} reports`}</Badge>}
                  {report.reported_restricted_until && <Badge tone="slate">{`Can't send until ${formatDate(report.reported_restricted_until, { withTime: false })}`}</Badge>}
                  <span className="ml-auto text-xs text-stone-400">{formatDate(report.created_at)}</span>
                </div>
                <p className="text-xs text-stone-500">Reported by <span data-no-translate>{report.reporter_name || 'someone'}</span></p>
                {report.message && (
                  <blockquote className="text-sm bg-stone-50 border-l-4 border-stone-300 rounded-r-xl px-3 py-2 whitespace-pre-wrap break-words" data-no-translate>
                    {report.message.body || (report.message.attachment_name ? `[${report.message.attachment_name}]` : '')}
                  </blockquote>
                )}
                {report.details && <p className="text-sm text-stone-700" data-no-translate>“{report.details}”</p>}
                {report.status !== 'open' && (
                  <p className="text-xs text-stone-500">
                    {ACTION[report.action] || report.status} · {formatDate(report.resolved_at)}
                    {report.admin_note && <span data-no-translate> · {report.admin_note}</span>}
                  </p>
                )}
                {canWrite && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {report.status === 'open' && <Button size="sm" onClick={() => setHandling(report)}>Handle</Button>}
                    {report.reported_restricted_until && (
                      <Button size="sm" variant="secondary" disabled={lift.isPending} onClick={() => lift.mutate(report.id)}>Let them send again</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {query.data?.meta && <Pagination page={page} limit={query.data.meta.limit} total={query.data.meta.total} onPage={setPage} />}
      </Card>
      {handling && <HandleReport report={handling} onClose={() => setHandling(null)} />}
    </div>
  );
}

function HandleReport({ report, onClose }) {
  const queryClient = useQueryClient();
  const [action, setAction] = useState('warn');
  const [days, setDays] = useState('7');
  const [note, setNote] = useState('');
  const mutation = useMutation({
    mutationFn: () => adminApi.resolveNeighbourReport(report.id, { action, days: action === 'restrict' ? Number(days) : undefined, note: note.trim() || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'neighbour-reports'] });
      onClose();
    },
  });
  return (
    <Modal
      open
      title="Handle report"
      onClose={onClose}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save'}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <Field label="What to do">
          <Select value={action} onChange={(event) => setAction(event.target.value)}>
            <option value="warn">Warn them</option>
            <option value="restrict">Stop them sending messages for a while</option>
            <option value="dismiss">Nothing wrong: dismiss</option>
          </Select>
        </Field>
        {action === 'restrict' && (
          <Field label="For how many days (1–90)">
            <Input inputMode="numeric" value={days} onChange={(event) => setDays(event.target.value.replace(/\D/g, '').slice(0, 2))} />
          </Field>
        )}
        <Field label="Note for the team (optional)">
          <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value.slice(0, 500))} />
        </Field>
        {mutation.error && <ErrorNote error={mutation.error} />}
      </div>
    </Modal>
  );
}
