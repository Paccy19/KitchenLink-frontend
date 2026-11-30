import React, { useMemo, useState } from 'react';
import { Clock, LogIn, LogOut, Pencil, Trash2, Plus, Search, ArrowUpDown, CalendarDays, Users } from 'lucide-react';
import { kitchenApi } from '../../../api/kitchenApi';
import { Card, Button, Badge, ErrorNote, Empty, Loading, Modal, Field, Stat, inputClass, useLoad, useAction } from '../ops/ui';

/**
 * Time management for whoever manages attendance:
 *  - Today: everyone with when they were expected, their clock in and out
 *    (on time, late, early, left early, overtime) and buttons to clock them
 *    in or out (for staff without a phone).
 *  - Register: every clocking, filtered and sorted, with add, edit and delete.
 *  - Regular hours: each person's weekly hours, the basis for "on time".
 * The server decides every status; this page only shows it. Times are Rwanda time.
 */
const TZ = 'Africa/Kigali';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const hm = (v) => (v ? new Date(v).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '');
const ymd = (v = Date.now()) => new Date(new Date(v).getTime() + 2 * 3600000).toISOString().slice(0, 10);
const dayLabel = (v) => new Date(v).toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const kigali = (date, time) => new Date(`${date}T${time}:00+02:00`).toISOString();
const hours = (minutes) => (minutes == null ? '—' : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`);

const IN_TONE = { on_time: 'emerald', late: 'red', early: 'blue', unscheduled: 'stone' };
const OUT_TONE = { on_time: 'emerald', left_early: 'amber', overtime: 'blue', unscheduled: 'stone' };
const STATUS_TONE = { working: 'emerald', done: 'stone', due: 'blue', missing: 'red', absent: 'red', off: 'stone' };
const STATUS_ORDER = { missing: 0, working: 1, due: 2, absent: 3, done: 4, off: 5 };

function InBadge({ entry }) {
  if (!entry) return null;
  const extra = entry.in_status === 'late' ? ` ${entry.late_minutes} min` : entry.in_status === 'early' ? ` ${entry.early_minutes} min` : '';
  return <Badge tone={IN_TONE[entry.in_status] || 'stone'}>{entry.in_status_label}{extra}</Badge>;
}

function OutBadge({ entry }) {
  if (!entry?.out_status) return null;
  const extra = entry.out_status === 'left_early' ? ` ${entry.left_early_minutes} min` : entry.out_status === 'overtime' ? ` ${entry.overtime_minutes} min` : '';
  return <Badge tone={OUT_TONE[entry.out_status] || 'stone'}>{entry.out_status_label}{extra}</Badge>;
}

const Scheduled = ({ start, end, source }) =>
  start ? (
    <span className="whitespace-nowrap">
      {hm(start)}–{hm(end)} <span className="text-[10px] text-stone-400">{source === 'shift' ? 'shift' : 'regular'}</span>
    </span>
  ) : (
    <span className="text-stone-400">Not scheduled</span>
  );

export default function AttendanceTab({ canSchedule = false }) {
  const [view, setView] = useState('today');
  const views = [['today', 'Today', Clock], ['register', 'Register', CalendarDays], ...(canSchedule ? [['hours', 'Regular hours', Users]] : [])];
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl bg-stone-100 p-1 gap-1" role="tablist">
        {views.map(([id, label, Icon]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold ${view === id ? 'bg-white shadow-sm text-gray-900' : 'text-stone-500'}`}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>
      {view === 'today' && <TodayBoard />}
      {view === 'register' && <Register />}
      {view === 'hours' && <RegularHours />}
    </div>
  );
}

// ---------------------------------------------------------------- today

function TodayBoard() {
  const [date, setDate] = useState(ymd());
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useLoad(() => kitchenApi.attendanceBoard({ date }), [date], { intervalMs: 30000 });
  const action = useAction();
  const clock = (row, how) =>
    action.run(`${row.staff_id}:${how}`, async () => {
      await (how === 'in' ? kitchenApi.clockInFor(row.staff_id) : kitchenApi.clockOutFor(row.staff_id));
      reload();
    });
  const rows = useMemo(() => {
    const list = (data?.staff || []).filter((r) => (filter === 'all' || r.status === filter || (filter === 'absent' && r.status === 'missing')) && r.name.toLowerCase().includes(q.toLowerCase()));
    return list.sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || a.name.localeCompare(b.name));
  }, [data, filter, q]);
  const c = data?.counts || {};

  return (
    <div className="space-y-4">
      <ErrorNote message={error || action.error} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Scheduled" value={c.scheduled ?? '—'} />
        <Stat label="Working now" value={c.working ?? '—'} />
        <Stat label="Came late" value={c.late ?? '—'} tone={c.late ? 'warn' : undefined} />
        <Stat label="Not in / absent" value={c.absent ?? '—'} tone={c.absent ? 'warn' : undefined} />
        <Stat label="Done" value={c.done ?? '—'} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" aria-label="Day" className={`${inputClass} !w-auto`} value={date} max={ymd()} onChange={(e) => setDate(e.target.value || ymd())} />
        <label className="relative flex-1 min-w-[10rem]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input className={`${inputClass} !pl-9`} placeholder="Find someone" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1">
          {[['all', 'All'], ['working', 'Working'], ['absent', 'Not in'], ['due', 'Due'], ['done', 'Done'], ['off', 'Off']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setFilter(id)} className={`px-3 py-1.5 rounded-full text-xs font-bold border ${filter === id ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'border-stone-200 text-stone-600'}`}>{label}</button>
          ))}
        </div>
      </div>
      <Card className="!p-0 overflow-hidden">
        {loading && !data ? <Loading /> : rows.length === 0 ? <Empty icon={Clock} title="Nobody here">Set regular hours or shifts to see who is expected.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase text-stone-500 bg-stone-50 text-left">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Scheduled</th>
                  <th className="px-3 py-2.5">Clock in</th>
                  <th className="px-3 py-2.5">Clock out</th>
                  <th className="px-3 py-2.5 text-right">Worked</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">{data?.today ? 'Action' : ''}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((r) => {
                  const last = r.entries[r.entries.length - 1];
                  return (
                    <tr key={r.staff_id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-bold text-gray-900">{r.name}</p>
                        <p className="text-[11px] text-stone-500">{r.roles.join(', ') || r.job_title || '—'}</p>
                      </td>
                      <td className="px-3 py-3"><Scheduled {...(r.expected || {})} /></td>
                      <td className="px-3 py-3">
                        {r.entries.length ? r.entries.map((e) => <div key={e.id} className="flex items-center gap-1.5 whitespace-nowrap"><b>{hm(e.clock_in_at)}</b> <InBadge entry={e} /></div>) : <span className="text-stone-400">—</span>}
                      </td>
                      <td className="px-3 py-3">
                        {r.entries.length ? r.entries.map((e) => <div key={e.id} className="flex items-center gap-1.5 whitespace-nowrap">{e.clock_out_at ? <><b>{hm(e.clock_out_at)}</b> <OutBadge entry={e} /></> : <span className="text-emerald-700 font-bold">Working</span>}</div>) : <span className="text-stone-400">—</span>}
                      </td>
                      <td className="px-3 py-3 text-right font-bold whitespace-nowrap">{r.worked_minutes ? hours(r.worked_minutes) : '—'}</td>
                      <td className="px-3 py-3"><Badge tone={STATUS_TONE[r.status]}>{r.status_label}</Badge>{last?.clocked_in_by && last.clocked_in_by !== r.name && <p className="text-[10px] text-stone-400 mt-1">By {last.clocked_in_by}</p>}</td>
                      <td className="px-4 py-3 text-right">
                        {r.can_clock_out ? (
                          <Button variant="secondary" className="!py-1.5 !text-xs" busy={action.busy === `${r.staff_id}:out`} onClick={() => clock(r, 'out')}><LogOut className="w-3.5 h-3.5" /> Clock out</Button>
                        ) : r.can_clock_in ? (
                          <Button className="!py-1.5 !text-xs" busy={action.busy === `${r.staff_id}:in`} onClick={() => clock(r, 'in')}><LogIn className="w-3.5 h-3.5" /> Clock in</Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-[11px] text-stone-500">Late is more than 10 minutes after the start; early is more than 30 minutes before. Leaving more than 5 minutes before the end is "left early"; staying 15 minutes past it is overtime.</p>
    </div>
  );
}

// ---------------------------------------------------------------- register

function Register() {
  const [from, setFrom] = useState(ymd(Date.now() - 6 * 86400000));
  const [to, setTo] = useState(ymd());
  const [staffId, setStaffId] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ key: 'clock_in_at', dir: -1 });
  const [editing, setEditing] = useState(null);
  const params = { from: kigali(from, '00:00'), to: kigali(to, '23:59'), staff_id: staffId || undefined, status: status || undefined };
  const { data, error, loading, reload } = useLoad(() => kitchenApi.attendance(params), [from, to, staffId, status]);
  const { data: people } = useLoad(() => kitchenApi.attendanceBoard({}), [], { intervalMs: 120000 });
  const action = useAction();
  const entries = useMemo(() => {
    const list = (data?.entries || []).filter((e) => e.staff_name.toLowerCase().includes(q.toLowerCase()) || (e.note || '').toLowerCase().includes(q.toLowerCase()));
    const value = (e) => (sort.key === 'minutes' ? e.minutes ?? -1 : sort.key === 'staff_name' ? e.staff_name.toLowerCase() : e.clock_in_at);
    return list.sort((a, b) => (value(a) > value(b) ? 1 : value(a) < value(b) ? -1 : 0) * sort.dir);
  }, [data, q, sort]);
  const sortBy = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : key === 'staff_name' ? 1 : -1 }));
  const remove = (e) => {
    if (window.confirm(`Delete ${e.staff_name}'s clocking of ${dayLabel(e.clock_in_at)}?`)) action.run(`del:${e.id}`, async () => { await kitchenApi.deleteAttendance(e.id); reload(); });
  };
  const Th = ({ k, children, className = '' }) => (
    <th className={`px-3 py-2.5 ${className}`}>
      <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => sortBy(k)}>{children} <ArrowUpDown className="w-3 h-3" /></button>
    </th>
  );

  return (
    <div className="space-y-4">
      <ErrorNote message={error || action.error} />
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From"><input type="date" className={inputClass} value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" className={inputClass} value={to} max={ymd()} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Employee">
          <select className={inputClass} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">Everyone</option>
            {(people?.staff || []).map((p) => <option key={p.staff_id} value={p.staff_id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Showing">
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Everything</option>
            <option value="late">Came late</option>
            <option value="early">Came early</option>
            <option value="on_time">On time</option>
            <option value="left_early">Left early</option>
            <option value="overtime">Overtime</option>
            <option value="unscheduled">Not scheduled</option>
          </select>
        </Field>
        <label className="relative flex-1 min-w-[10rem]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input className={`${inputClass} !pl-9`} placeholder="Search name or note" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> Add clocking</Button>
      </div>

      {(data?.totals || []).length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.totals.map((t) => (
            <Card key={t.staff_id} className="!p-4">
              <p className="font-black text-sm">{t.staff_name}</p>
              <p className="text-xs text-stone-500">{hours(t.minutes)} · {t.days} day{t.days === 1 ? '' : 's'}</p>
              <div className="flex flex-wrap gap-1 mt-2">
                {t.late > 0 && <Badge tone="red">{t.late} late</Badge>}
                {t.left_early > 0 && <Badge tone="amber">{t.left_early} left early</Badge>}
                {t.overtime_minutes > 0 && <Badge tone="sky">{hours(t.overtime_minutes)} overtime</Badge>}
                {!t.late && !t.left_early && <Badge tone="emerald">Always on time</Badge>}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="!p-0 overflow-hidden">
        {loading && !data ? <Loading /> : entries.length === 0 ? <Empty icon={Clock} title="No clockings in these days" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] text-stone-500 bg-stone-50 text-left">
                <tr>
                  <Th k="clock_in_at">Day</Th>
                  <Th k="staff_name">Employee</Th>
                  <th className="px-3 py-2.5 uppercase">Scheduled</th>
                  <th className="px-3 py-2.5 uppercase">In</th>
                  <th className="px-3 py-2.5 uppercase">Out</th>
                  <Th k="minutes" className="text-right">Worked</Th>
                  <th className="px-3 py-2.5 uppercase">Note</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {entries.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className="px-3 py-3 whitespace-nowrap font-semibold">{dayLabel(e.clock_in_at)}</td>
                    <td className="px-3 py-3 font-bold">{e.staff_name}</td>
                    <td className="px-3 py-3"><Scheduled start={e.expected_start} end={e.expected_end} source={e.schedule_source} /></td>
                    <td className="px-3 py-3 whitespace-nowrap"><b>{hm(e.clock_in_at)}</b> <InBadge entry={e} /></td>
                    <td className="px-3 py-3 whitespace-nowrap">{e.clock_out_at ? <><b>{hm(e.clock_out_at)}</b> <OutBadge entry={e} /></> : <span className="text-emerald-700 font-bold">Working</span>}</td>
                    <td className="px-3 py-3 text-right font-bold whitespace-nowrap">{hours(e.minutes)}</td>
                    <td className="px-3 py-3 text-xs text-stone-500 max-w-[12rem]">{e.note}{e.edited_by && <span className="block text-[10px] text-stone-400">Corrected by {e.edited_by}</span>}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button type="button" aria-label="Edit" className="p-1.5 text-stone-600 hover:text-gray-900" onClick={() => setEditing(e)}><Pencil className="w-4 h-4" /></button>
                      <button type="button" aria-label="Delete" className="p-1.5 text-red-600" disabled={action.busy === `del:${e.id}`} onClick={() => remove(e)}><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <EntryForm entry={editing.id ? editing : null} people={people?.staff || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function EntryForm({ entry, people, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    staff_id: entry?.staff_id || '',
    date: ymd(entry?.clock_in_at || Date.now()),
    in: entry ? hm(entry.clock_in_at) : '',
    out_date: ymd(entry?.clock_out_at || entry?.clock_in_at || Date.now()),
    out: entry?.clock_out_at ? hm(entry.clock_out_at) : '',
    note: entry?.note || '',
  }));
  const action = useAction();
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const save = () =>
    action.run('save', async () => {
      const body = { clock_in_at: kigali(form.date, form.in), clock_out_at: form.out ? kigali(form.out_date, form.out) : null, note: form.note };
      if (entry) await kitchenApi.editAttendance(entry.id, body);
      else await kitchenApi.addAttendance({ ...body, staff_id: form.staff_id });
      onSaved();
    });
  return (
    <Modal title={entry ? `Correct ${entry.staff_name}'s clocking` : 'Add a clocking'} onClose={onClose}>
      <div className="space-y-3">
        <ErrorNote message={action.error} />
        {!entry && (
          <Field label="Employee">
            <select className={inputClass} value={form.staff_id} onChange={(e) => set({ staff_id: e.target.value })}>
              <option value="">Choose…</option>
              {people.map((p) => <option key={p.staff_id} value={p.staff_id}>{p.name}</option>)}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day"><input type="date" className={inputClass} value={form.date} max={ymd()} onChange={(e) => set({ date: e.target.value, out_date: e.target.value })} /></Field>
          <Field label="Clocked in"><input type="time" className={inputClass} value={form.in} onChange={(e) => set({ in: e.target.value })} /></Field>
          <Field label="Out day"><input type="date" className={inputClass} value={form.out_date} max={ymd()} onChange={(e) => set({ out_date: e.target.value })} /></Field>
          <Field label="Clocked out" hint="Empty: still working"><input type="time" className={inputClass} value={form.out} onChange={(e) => set({ out: e.target.value })} /></Field>
        </div>
        <Field label="Note"><input className={inputClass} maxLength={140} value={form.note} placeholder="e.g. Forgot to clock in" onChange={(e) => set({ note: e.target.value })} /></Field>
        <p className="text-[11px] text-stone-500">On time, late or overtime is worked out again from their schedule.</p>
        <Button className="w-full" busy={action.busy === 'save'} disabled={!form.in || (!entry && !form.staff_id)} onClick={save}>Save</Button>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- regular hours

function RegularHours() {
  const { data, error, loading, reload } = useLoad(() => kitchenApi.workHours(), [], { intervalMs: 120000 });
  const [editing, setEditing] = useState(null);
  return (
    <div className="space-y-4">
      <ErrorNote message={error} />
      <p className="text-sm text-stone-600">Each person's usual week. Clocking in is compared with these hours, or with a dated shift (Schedules) on days that have one.</p>
      <Card className="!p-0 overflow-hidden">
        {loading && !data ? <Loading /> : (data?.staff || []).length === 0 ? <Empty icon={Users} title="No employees yet" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase text-stone-500 bg-stone-50 text-left">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  {WEEK.map((d) => <th key={d} className="px-2 py-2.5 text-center">{DAYS[d].slice(0, 3)}</th>)}
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.staff.map((m) => (
                  <tr key={m.staff_id}>
                    <td className="px-4 py-3"><p className="font-bold">{m.name}</p>{!m.is_active && <Badge tone="stone">Switched off</Badge>}</td>
                    {WEEK.map((d) => {
                      const h = m.work_hours.find((x) => x.day === d);
                      return <td key={d} className="px-2 py-3 text-center text-xs whitespace-nowrap">{h ? <span className="font-semibold">{h.start}<br />{h.end}</span> : <span className="text-stone-300">—</span>}</td>;
                    })}
                    <td className="px-4 py-3 text-right"><button type="button" aria-label={`Edit ${m.name}'s hours`} className="p-1.5 text-stone-600 hover:text-gray-900" onClick={() => setEditing(m)}><Pencil className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing && <HoursForm member={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function HoursForm({ member, onClose, onSaved }) {
  const [rows, setRows] = useState(() => WEEK.map((day) => {
    const h = member.work_hours.find((x) => x.day === day);
    return { day, on: Boolean(h), start: h?.start || '07:00', end: h?.end || '15:00' };
  }));
  const action = useAction();
  const set = (day, patch) => setRows((list) => list.map((r) => (r.day === day ? { ...r, ...patch } : r)));
  const copyMonday = () => {
    const mon = rows.find((r) => r.day === 1);
    setRows((list) => list.map((r) => ([2, 3, 4, 5].includes(r.day) ? { ...r, on: mon.on, start: mon.start, end: mon.end } : r)));
  };
  const save = (list) => action.run('save', async () => { await kitchenApi.setWorkHours(member.staff_id, list); onSaved(); });
  return (
    <Modal title={`${member.name}'s regular hours`} onClose={onClose}>
      <div className="space-y-3">
        <ErrorNote message={action.error} />
        <div className="space-y-2">
          {rows.map((r) => (
            <div key={r.day} className="flex items-center gap-2">
              <label className="flex items-center gap-2 w-32 text-sm font-bold">
                <input type="checkbox" checked={r.on} onChange={(e) => set(r.day, { on: e.target.checked })} /> {DAYS[r.day]}
              </label>
              <input type="time" aria-label={`${DAYS[r.day]} start`} className={`${inputClass} !py-1.5`} disabled={!r.on} value={r.start} onChange={(e) => set(r.day, { start: e.target.value })} />
              <span className="text-stone-400">–</span>
              <input type="time" aria-label={`${DAYS[r.day]} end`} className={`${inputClass} !py-1.5`} disabled={!r.on} value={r.end} onChange={(e) => set(r.day, { end: e.target.value })} />
            </div>
          ))}
        </div>
        <button type="button" className="text-xs font-bold text-[#6d391d] underline" onClick={copyMonday}>Same as Monday for Tuesday to Friday</button>
        <p className="text-[11px] text-stone-500">An end before the start runs past midnight (a night shift).</p>
        <div className="flex gap-2">
          <Button className="flex-1" busy={action.busy === 'save'} onClick={() => save(rows.filter((r) => r.on).map(({ day, start, end }) => ({ day, start, end })))}>Save hours</Button>
          <Button variant="secondary" onClick={() => window.confirm(`Clear ${member.name}'s regular hours?`) && save([])}>Clear</Button>
        </div>
      </div>
    </Modal>
  );
}
