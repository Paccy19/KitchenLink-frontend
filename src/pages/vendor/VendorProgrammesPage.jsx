import React, { useState } from 'react';
import { GraduationCap, Plus, Pencil, Trash2, Users, CalendarDays, Search, ClipboardCheck, Award, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { kitchenModulesApi } from '../../api/moduleApi';
import { useVendor } from '../../context/VendorContext';
import { PageHeader, Card, Button, Badge, ErrorNote, Empty, Loading, Modal, Field, inputClass, useLoad, useAction, when, money } from '../../components/vendor-dashboard/ops/ui';

const COHORT_TONE = { draft: 'stone', published: 'blue', applications_open: 'emerald', applications_closed: 'amber', in_progress: 'brown', completed: 'stone', cancelled: 'red' };
const APP_TONE = { pending: 'amber', under_review: 'blue', approved: 'emerald', rejected: 'red', waitlisted: 'brown', withdrawn: 'stone' };
const PART_TONE = { enrolled: 'blue', in_progress: 'brown', completed: 'emerald', withdrawn: 'stone' };
const COHORT_STATUSES = [['draft', 'Draft'], ['published', 'Published'], ['applications_open', 'Applications open'], ['applications_closed', 'Applications closed'], ['in_progress', 'In progress'], ['completed', 'Completed'], ['cancelled', 'Cancelled']];
const today = () => new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);

/**
 * Programmes & cohorts (module): what the kitchen offers (programmes), each
 * scheduled intake (cohorts), the people who applied (applications) and the
 * people taking part (participants, with attendance and completion).
 */
export default function VendorProgrammesPage() {
  const { can } = useVendor();
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'programmes');
  const tabs = [
    ['programmes', 'Programmes & cohorts', true],
    ['applications', 'Applications', can('programmes.applications') || can('programmes.view')],
    ['participants', 'Participants', can('programmes.participants') || can('programmes.view') || can('programmes.attendance')],
    ['attendance', 'Attendance', can('programmes.attendance') || can('programmes.view')],
  ].filter(([, , ok]) => ok);
  return (
    <div className="space-y-5">
      <PageHeader title="Programmes" subtitle="Training, classes, internships and workshops: cohorts, applications and participants." />
      <div className="flex gap-2 overflow-x-auto">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-bold border ${tab === key ? 'bg-[#2b1206] text-white border-[#2b1206]' : 'bg-white text-stone-600 border-stone-200'}`}>{label}</button>
        ))}
      </div>
      {tab === 'programmes' && <ProgrammesTab />}
      {tab === 'applications' && <ApplicationsTab />}
      {tab === 'participants' && <ParticipantsTab />}
      {tab === 'attendance' && <AttendanceTab />}
    </div>
  );
}

/* ------------------------------------------------------------ programmes & cohorts */

function ProgrammesTab() {
  const { can } = useVendor();
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.programmes(), []);
  const [editing, setEditing] = useState(null);
  const [openId, setOpenId] = useState(null);
  const programmes = data?.programmes || [];
  return (
    <div className="space-y-4">
      {can('programmes.manage') && <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> New programme</Button>}
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : !programmes.length ? <Card><Empty icon={GraduationCap} title="No programmes yet">Create one (e.g. Barista Training), then open cohorts for it.</Empty></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {programmes.map((p) => (
            <Card key={p.id}>
              <div className="flex gap-3">
                {p.cover_image_url ? <img src={p.cover_image_url} alt="" className="w-16 h-16 rounded-2xl object-cover" /> : <div className="w-16 h-16 rounded-2xl bg-[#faf6f2] border border-[#ebd7c5] flex items-center justify-center"><GraduationCap className="w-6 h-6 text-[#6d391d]" /></div>}
                <div className="flex-1 min-w-0">
                  <p className="font-black">{p.title}</p>
                  <p className="text-xs text-stone-500">{[p.type, p.duration_text, p.price_rwf != null ? money(p.price_rwf) : ''].filter(Boolean).join(' · ')}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <Badge tone={p.status === 'published' ? 'emerald' : 'stone'}>{p.status_label}</Badge>
                    <Badge>{p.cohort_count} cohort{p.cohort_count === 1 ? '' : 's'}</Badge>
                    {p.open_cohorts > 0 && <Badge tone="emerald">{p.open_cohorts} taking applications</Badge>}
                  </div>
                  <p className="text-[11px] mt-1.5 text-stone-500">
                    {p.status !== 'published'
                      ? 'Hidden: customers can’t see it or apply. Edit it and choose Published.'
                      : p.open_cohorts > 0
                        ? 'Customers can apply from your kitchen page.'
                        : p.cohort_count === 0
                          ? 'Customers can apply now; their applications go to a “Next intake” you date later.'
                          : 'No cohort is taking applications: open one under Cohorts (status “Applications open”).'}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <Button variant="soft" className="flex-1 !py-1.5 !text-xs" onClick={() => setOpenId(p.id)}><CalendarDays className="w-3.5 h-3.5" /> Cohorts</Button>
                {can('programmes.manage') && <Button variant="secondary" className="!py-1.5 !text-xs" onClick={() => setEditing(p)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing && <ProgrammeForm programme={editing} types={data?.types || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {openId && <CohortsModal programmeId={openId} onClose={() => { setOpenId(null); reload(); }} />}
    </div>
  );
}

function ProgrammeForm({ programme, types, onClose, onSaved }) {
  const isNew = !programme.id;
  const [form, setForm] = useState({
    title: programme.title || '', type: programme.type || '', description: programme.description || '', duration_text: programme.duration_text || '',
    price_rwf: programme.price_rwf ?? '', application_fee_rwf: programme.application_fee_rwf || 0, instructor: programme.instructor || '', location: programme.location || '', status: programme.status || 'published',
  });
  const [questions, setQuestions] = useState(programme.questions || []);
  const [file, setFile] = useState(null);
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const setQ = (i, key, value) => setQuestions((list) => list.map((q, j) => (j === i ? { ...q, [key]: value } : q)));
  const save = () => action.run('s', async () => {
    // An empty price is sent as '' (not null) so it also clears when the form goes as multipart with a photo.
    const body = { ...form, price_rwf: form.price_rwf === '' ? '' : Number(form.price_rwf), application_fee_rwf: Number(form.application_fee_rwf || 0), questions: questions.filter((q) => String(q.label || '').trim()).map((q) => ({ ...q, options: q.kind === 'choice' ? String(q.options_text ?? (q.options || []).join(', ')).split(',').map((o) => o.trim()).filter(Boolean) : [] })) };
    if (isNew) await kitchenModulesApi.createProgramme(body, file);
    else await kitchenModulesApi.updateProgramme(programme.id, body, file);
    onSaved();
  });
  return (
    <Modal title={isNew ? 'New programme' : `Edit ${programme.title}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Title" hint="The only thing you must fill in."><input className={inputClass} value={form.title} onChange={set('title')} placeholder="Barista Training" /></Field>
          <Field label="Type (optional)" hint="Your own word for it: training, class, internship…">
            <input className={inputClass} list="programme-types" value={form.type} onChange={set('type')} />
            <datalist id="programme-types">{types.map((t) => <option key={t} value={t} />)}</datalist>
          </Field>
          <Field label="Duration (optional)"><input className={inputClass} value={form.duration_text} onChange={set('duration_text')} placeholder="6 weeks" /></Field>
          <Field label="Price (RWF, optional)"><input className={inputClass} type="number" min="0" value={form.price_rwf} onChange={set('price_rwf')} /></Field>
          <Field label="Application fee (RWF, optional)"><input className={inputClass} type="number" min="0" value={form.application_fee_rwf} onChange={set('application_fee_rwf')} /></Field>
          <Field label="Instructor (optional)"><input className={inputClass} value={form.instructor} onChange={set('instructor')} /></Field>
          <Field label="Location (optional)"><input className={inputClass} value={form.location} onChange={set('location')} /></Field>
          <Field label="Visible to customers">
            <select className={inputClass} value={form.status} onChange={set('status')}>
              <option value="published">Published: customers see it and apply</option><option value="draft">Draft (hidden)</option><option value="archived">Archived</option>
            </select>
          </Field>
        </div>
        <Field label="Description (optional)"><textarea className={inputClass} rows={3} value={form.description} onChange={set('description')} /></Field>
        <Field label="Cover photo (optional)"><input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" /></Field>
        <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-bold text-sm">Extra application questions (optional)</p>
            <Button variant="soft" className="!py-1 !text-xs" onClick={() => setQuestions([...questions, { label: '', kind: 'text', required: false, options: [] }])}><Plus className="w-3.5 h-3.5" /> Add</Button>
          </div>
          <p className="text-[11px] text-stone-400">Applicants always give their name, phone or email, location and notes. A question left empty is not asked.</p>
          {questions.map((q, i) => (
            <div key={q.id || i} className="grid sm:grid-cols-[2fr_1fr_auto_auto] gap-2 items-end">
              <Field label="Question"><input className={inputClass} value={q.label} onChange={(e) => setQ(i, 'label', e.target.value)} /></Field>
              <Field label="Answer">
                <select className={inputClass} value={q.kind} onChange={(e) => setQ(i, 'kind', e.target.value)}>
                  <option value="text">Short text</option><option value="long_text">Long text</option><option value="yes_no">Yes / no</option><option value="choice">Choice</option>
                </select>
              </Field>
              <label className="flex items-center gap-1 text-xs font-semibold pb-3"><input type="checkbox" checked={q.required} onChange={(e) => setQ(i, 'required', e.target.checked)} /> Required</label>
              <Button variant="danger" className="!py-2 !px-2.5" onClick={() => setQuestions(questions.filter((_, j) => j !== i))}><Minus className="w-3.5 h-3.5" /></Button>
              {q.kind === 'choice' && <div className="sm:col-span-4"><Field label="Options (comma separated)"><input className={inputClass} value={q.options_text ?? (q.options || []).join(', ')} onChange={(e) => setQ(i, 'options_text', e.target.value)} /></Field></div>}
            </div>
          ))}
        </div>
        <ErrorNote message={action.error} />
        <div className="flex gap-2">
          <Button className="flex-1" busy={action.busy === 's'} onClick={save}>Save</Button>
          {!isNew && <Button variant="danger" busy={action.busy === 'd'} onClick={() => window.confirm(`Archive ${programme.title}? Its cohorts, applications and participants are kept.`) && action.run('d', async () => { await kitchenModulesApi.deleteProgramme(programme.id); onSaved(); })}><Trash2 className="w-4 h-4" /> Archive</Button>}
        </div>
      </div>
    </Modal>
  );
}

function CohortsModal({ programmeId, onClose }) {
  const { can } = useVendor();
  const { data: p, error, reload } = useLoad(() => kitchenModulesApi.programme(programmeId), [programmeId]);
  const [editing, setEditing] = useState(null);
  return (
    <Modal title={p ? `${p.title}: cohorts` : 'Cohorts'} onClose={onClose} wide>
      <ErrorNote message={error} />
      {!p ? <Loading /> : (
        <div className="space-y-3">
          {can('programmes.cohorts') && <Button onClick={() => setEditing({})}><Plus className="w-4 h-4" /> New cohort</Button>}
          {!p.cohorts.length && <Empty icon={CalendarDays} title="No cohorts yet">A cohort is one intake: dates, capacity and its own applications.</Empty>}
          {p.cohorts.map((c) => (
            <div key={c.id} className="rounded-2xl border border-stone-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-black">{c.title}</p>
                  <p className="text-xs text-stone-500">{[c.start_date && `Starts ${c.start_date}`, c.end_date && `ends ${c.end_date}`, c.location, c.instructor].filter(Boolean).join(' · ')}</p>
                </div>
                <Badge tone={COHORT_TONE[c.status]}>{c.status_label}</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                <Badge>{c.capacity ? `${c.enrolled_count}/${c.capacity} enrolled` : `${c.enrolled_count} enrolled · no limit`}</Badge>
                {c.fee_rwf != null && <Badge>{money(c.fee_rwf)}</Badge>}
                {c.accepting_applications && <Badge tone="emerald">Taking applications</Badge>}
              </div>
              {can('programmes.cohorts') && <Button variant="secondary" className="mt-2 !py-1.5 !text-xs" onClick={() => setEditing(c)}><Pencil className="w-3.5 h-3.5" /> Edit</Button>}
            </div>
          ))}
        </div>
      )}
      {editing && <CohortForm cohort={editing} programmeId={programmeId} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </Modal>
  );
}

const localDateTime = (d) => (d ? new Date(new Date(d).getTime() + 2 * 3600000).toISOString().slice(0, 16) : '');
const fromLocalDateTime = (v) => (v ? new Date(`${v}:00+02:00`).toISOString() : null);

function CohortForm({ cohort, programmeId, onClose, onSaved }) {
  const isNew = !cohort.id;
  const [form, setForm] = useState({
    title: cohort.title || '', description: cohort.description || '', start_date: cohort.start_date || '', end_date: cohort.end_date || '',
    applications_open_at: localDateTime(cohort.applications_open_at), applications_close_at: localDateTime(cohort.applications_close_at),
    capacity: cohort.capacity ?? '', fee_rwf: cohort.fee_rwf ?? '', instructor: cohort.instructor || '', location: cohort.location || '', status: cohort.status || 'applications_open',
  });
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = () => action.run('s', async () => {
    const body = { ...form, capacity: form.capacity === '' ? null : Number(form.capacity), fee_rwf: form.fee_rwf === '' ? null : Number(form.fee_rwf), start_date: form.start_date || null, end_date: form.end_date || null, applications_open_at: fromLocalDateTime(form.applications_open_at), applications_close_at: fromLocalDateTime(form.applications_close_at) };
    if (isNew) await kitchenModulesApi.createCohort({ ...body, programme_id: programmeId });
    else await kitchenModulesApi.updateCohort(cohort.id, body);
    onSaved();
  });
  return (
    <Modal title={isNew ? 'New cohort' : `Edit ${cohort.title}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name (optional)" hint="Empty: named after its start date."><input className={inputClass} value={form.title} onChange={set('title')} placeholder="January 2027" /></Field>
          <Field label="Status">
            <select className={inputClass} value={form.status} onChange={set('status')}>{COHORT_STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
          <Field label="Starts (optional)"><input className={inputClass} type="date" value={form.start_date} onChange={set('start_date')} /></Field>
          <Field label="Ends (optional)"><input className={inputClass} type="date" value={form.end_date} onChange={set('end_date')} /></Field>
          <Field label="Applications open (optional)"><input className={inputClass} type="datetime-local" value={form.applications_open_at} onChange={set('applications_open_at')} /></Field>
          <Field label="Applications close (optional)"><input className={inputClass} type="datetime-local" value={form.applications_close_at} onChange={set('applications_close_at')} /></Field>
          <Field label="Places (optional)" hint="Empty: no limit."><input className={inputClass} type="number" min="1" value={form.capacity} onChange={set('capacity')} /></Field>
          <Field label="Fee (RWF, optional)" hint="Empty: the programme price."><input className={inputClass} type="number" min="0" value={form.fee_rwf} onChange={set('fee_rwf')} /></Field>
          <Field label="Instructor (optional)"><input className={inputClass} value={form.instructor} onChange={set('instructor')} /></Field>
          <Field label="Location (optional)"><input className={inputClass} value={form.location} onChange={set('location')} /></Field>
        </div>
        <Field label="Description (optional)"><textarea className={inputClass} rows={2} value={form.description} onChange={set('description')} /></Field>
        {!isNew && <p className="text-[11px] text-stone-400">Changing dates or the location, or cancelling, tells every participant.</p>}
        <ErrorNote message={action.error} />
        <div className="flex gap-2">
          <Button className="flex-1" busy={action.busy === 's'} onClick={save}>Save</Button>
          {!isNew && <Button variant="danger" busy={action.busy === 'd'} onClick={() => window.confirm(`Delete ${cohort.title}? Only possible while nobody applied; otherwise cancel it.`) && action.run('d', async () => { await kitchenModulesApi.deleteCohort(cohort.id); onSaved(); })}><Trash2 className="w-4 h-4" /></Button>}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ applications */

function ApplicationsTab() {
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.applications({ status, search, limit: 100 }), [status, search]);
  const rows = data?.applications || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <select className={`${inputClass} sm:w-48`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          {Object.keys(APP_TONE).map((s) => <option key={s} value={s}>{s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())}</option>)}
        </select>
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
          <input className={`${inputClass} pl-9`} placeholder="Name, phone, email or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : !rows.length ? <Card><Empty icon={ClipboardCheck} title="No applications here" /></Card> : (
        <Card className="!p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#faf6f2] text-left text-xs text-stone-500"><tr><th className="p-3">Applicant</th><th className="p-3">Programme / cohort</th><th className="p-3">Applied</th><th className="p-3">Status</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-stone-100 hover:bg-[#faf6f2]/50 cursor-pointer" onClick={() => setOpen(a.id)}>
                  <td className="p-3"><p className="font-bold">{a.full_name}</p><p className="text-[11px] text-stone-400">{[a.phone, a.email].filter(Boolean).join(' · ')}</p></td>
                  <td className="p-3">{a.programme_title}<p className="text-[11px] text-stone-400">{a.cohort_title}</p></td>
                  <td className="p-3 text-xs">{when(a.created_at)}<p className="text-stone-400">{a.reference}</p></td>
                  <td className="p-3"><Badge tone={APP_TONE[a.status]}>{a.status_label}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {open && <ApplicationModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

function ApplicationModal({ id, onClose, onChanged }) {
  const { can } = useVendor();
  const { data: a, error, reload } = useLoad(() => kitchenModulesApi.application(id), [id], { intervalMs: 60000 });
  const [note, setNote] = useState('');
  const action = useAction();
  const decide = (status) => action.run(status, async () => {
    await kitchenModulesApi.decideApplication(id, { status, note });
    await reload();
    onChanged();
  });
  return (
    <Modal title={a ? a.full_name : 'Application'} onClose={onClose} wide>
      <ErrorNote message={error || action.error} />
      {!a ? <Loading /> : (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2"><Badge tone={APP_TONE[a.status]}>{a.status_label}</Badge><Badge>{a.reference}</Badge></div>
          <p><b>{a.programme_title}</b> · {a.cohort_title}</p>
          <p>{[a.phone, a.email, a.location].filter(Boolean).join(' · ')}</p>
          {a.notes && <p className="rounded-xl bg-stone-50 p-3">{a.notes}</p>}
          {a.answers.map((x) => <p key={x.question_id}><span className="text-stone-500">{x.label}</span><br /><b>{x.answer || '—'}</b></p>)}
          {a.fee_rwf > 0 && <FeeBill label="Application fee" fee={a.fee_rwf} paid={a.amount_paid_rwf} invoiceId={a.invoice_id} />}
          {can('programmes.applications') && a.allowed_next_statuses.length > 0 && (
            <>
              <Field label="Note (optional; kept with the decision)"><input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-2">
                {a.allowed_next_statuses.map((s) => <Button key={s.id} variant={s.id === 'approved' ? 'success' : s.id === 'rejected' ? 'danger' : 'secondary'} busy={action.busy === s.id} onClick={() => decide(s.id)}>{s.label}</Button>)}
              </div>
              <p className="text-[11px] text-stone-400">Approving takes a place in the cohort and makes them a participant. The applicant is told by SMS{a.email ? ' or in the app' : ''}.</p>
            </>
          )}
          <div className="text-[11px] text-stone-400 space-y-0.5">{a.history.map((h, i) => <p key={i}>{when(h.at)} · {h.label}{h.by ? ` · ${h.by}` : ''}{h.note ? ` · ${h.note}` : ''}</p>)}</div>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------ participants */

function ParticipantsTab() {
  const cohorts = useLoad(() => kitchenModulesApi.cohorts(), []);
  const [cohortId, setCohortId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.participants({ cohort_id: cohortId, status, search, limit: 200 }), [cohortId, status, search]);
  const rows = data?.participants || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <select className={`${inputClass} sm:w-64`} value={cohortId} onChange={(e) => setCohortId(e.target.value)}>
          <option value="">Every cohort</option>
          {(cohorts.data?.cohorts || []).map((c) => <option key={c.id} value={c.id}>{c.programme_title}: {c.title}</option>)}
        </select>
        <select className={`${inputClass} sm:w-40`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>{Object.keys(PART_TONE).map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
        </select>
        <input className={inputClass} placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <ErrorNote message={error} />
      {loading && !data ? <Loading /> : !rows.length ? <Card><Empty icon={Users} title="No participants yet">Approve applications to enrol people.</Empty></Card> : (
        <Card className="!p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#faf6f2] text-left text-xs text-stone-500"><tr><th className="p-3">Name</th><th className="p-3">Cohort</th><th className="p-3">Progress</th><th className="p-3">Fee</th><th className="p-3">Status</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-stone-100 hover:bg-[#faf6f2]/50 cursor-pointer" onClick={() => setOpen(p.id)}>
                  <td className="p-3 font-bold">{p.full_name}<p className="text-[11px] text-stone-400 font-normal">{p.phone || p.email}</p></td>
                  <td className="p-3">{p.programme_title}<p className="text-[11px] text-stone-400">{p.cohort_title}</p></td>
                  <td className="p-3"><div className="w-24 h-2 rounded-full bg-stone-100"><div className="h-2 rounded-full bg-[#c07a45]" style={{ width: `${p.progress_percent}%` }} /></div></td>
                  <td className="p-3 text-xs">{p.fee_rwf ? `${money(p.amount_paid_rwf)} / ${money(p.fee_rwf)}` : 'Free'}</td>
                  <td className="p-3"><Badge tone={PART_TONE[p.status]}>{p.status_label}</Badge>{p.certificate && <Award className="inline w-4 h-4 ml-1 text-amber-600" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {open && <ParticipantModal id={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

function ParticipantModal({ id, onClose, onChanged }) {
  const { can } = useVendor();
  const { data: p, error, reload } = useLoad(() => kitchenModulesApi.participant(id), [id], { intervalMs: 60000 });
  const action = useAction();
  const [progress, setProgress] = useState(null);
  const update = (body, key = 'u') => action.run(key, async () => { await kitchenModulesApi.updateParticipant(id, body); await reload(); onChanged(); });
  const pct = progress ?? p?.progress_percent ?? 0;
  return (
    <Modal title={p ? p.full_name : 'Participant'} onClose={onClose} wide>
      <ErrorNote message={error || action.error} />
      {!p ? <Loading /> : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2"><Badge tone={PART_TONE[p.status]}>{p.status_label}</Badge><Badge>{p.programme_title} · {p.cohort_title}</Badge>{p.certificate && <Badge tone="amber"><Award className="w-3 h-3" /> {p.certificate.number}</Badge>}</div>
          <p>{[p.phone, p.email, p.location].filter(Boolean).join(' · ')} · enrolled {when(p.enrolled_at)}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {['present', 'late', 'absent', 'excused'].map((k) => <div key={k} className="rounded-xl bg-stone-50 p-2"><p className="text-lg font-black">{p.attendance_summary[k]}</p><p className="text-[11px] text-stone-500 capitalize">{k}</p></div>)}
          </div>
          {can('programmes.participants') && p.status !== 'withdrawn' && (
            <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
              <Field label={`Progress: ${pct}%`}><input type="range" min="0" max="100" step="5" value={pct} onChange={(e) => setProgress(Number(e.target.value))} className="w-full" /></Field>
              <div className="flex flex-wrap gap-2">
                {progress !== null && <Button variant="soft" busy={action.busy === 'u'} onClick={() => update({ progress_percent: pct })}>Save progress</Button>}
                {p.status !== 'completed' && <Button variant="success" busy={action.busy === 'c'} onClick={() => update({ status: 'completed' }, 'c')}>Mark completed</Button>}
                {p.status === 'completed' && !p.certificate && <Button busy={action.busy === 'cert'} onClick={() => { const title = window.prompt('Certificate title (optional)', p.programme_title) ?? ''; update({ issue_certificate: true, certificate_title: title }, 'cert'); }}><Award className="w-4 h-4" /> Issue certificate</Button>}
                <Button variant="danger" busy={action.busy === 'w'} onClick={() => { const note = window.prompt('Why are they leaving? Their place is freed.'); if (note) update({ status: 'withdrawn', note }, 'w'); }}>Withdraw</Button>
              </div>
            </div>
          )}
          {p.fee_rwf > 0 ? <FeeBill label="Programme fee" fee={p.fee_rwf} paid={p.amount_paid_rwf} refunded={p.refunded_rwf} invoiceId={p.invoice_id} /> : <p className="text-xs text-stone-500">No fee for this participant.</p>}
          {p.attendance.length > 0 && (
            <div>
              <p className="font-bold mb-1">Attendance</p>
              <div className="flex flex-wrap gap-1.5">{p.attendance.map((r) => <Badge key={r.date} tone={r.status === 'present' ? 'emerald' : r.status === 'late' ? 'amber' : r.status === 'absent' ? 'red' : 'stone'}>{r.date} {r.status}{r.edits.length ? ' (edited)' : ''}</Badge>)}</div>
            </div>
          )}
          {p.other_enrolments.length > 0 && <p className="text-xs text-stone-500">Also: {p.other_enrolments.map((o) => `${o.cohort_title} (${o.status_label})`).join(', ')}</p>}
          <div className="text-[11px] text-stone-400 space-y-0.5">{p.history.map((h, i) => <p key={i}>{when(h.at)} · {h.label}{h.by ? ` · ${h.by}` : ''}{h.note ? ` · ${h.note}` : ''}</p>)}</div>
        </div>
      )}
    </Modal>
  );
}

/**
 * A programme fee is an ordinary bill at the till (Invoices): paid, refunded
 * and receipted there like any other bill.
 */
function FeeBill({ label, fee, paid, refunded = 0, invoiceId }) {
  const due = Math.max(0, fee - paid);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 p-3">
      <span>{label} <b>{money(fee)}</b> · paid {money(paid)}{refunded ? ` · refunded ${money(refunded)}` : ''}{due ? ` · ${money(due)} due` : ''}</span>
      {invoiceId && <Link to={`/vendor-dashboard/invoices?invoice=${invoiceId}`} className="px-3 py-1.5 rounded-xl bg-[#faf6f2] border border-[#ebd7c5] text-[#542813] text-xs font-bold">{due ? 'Take payment on the bill' : 'Open the bill'}</Link>}
    </div>
  );
}

/* ------------------------------------------------------------ attendance */

function AttendanceTab() {
  const { can } = useVendor();
  const cohorts = useLoad(() => kitchenModulesApi.cohorts(), []);
  const live = (cohorts.data?.cohorts || []).filter((c) => !['draft', 'cancelled'].includes(c.status));
  const [cohortId, setCohortId] = useState('');
  const [date, setDate] = useState(today());
  const chosen = cohortId || live[0]?.id || '';
  const { data, error, reload } = useLoad(() => (chosen ? kitchenModulesApi.cohortAttendance(chosen, date) : Promise.resolve(null)), [chosen, date], { intervalMs: 60000 });
  const [marks, setMarks] = useState({});
  const [reason, setReason] = useState('');
  const action = useAction();
  const rows = data?.rows || [];
  const changed = Object.keys(marks).length > 0;
  const editingRecorded = rows.some((r) => marks[r.participant_id] && r.status && marks[r.participant_id] !== r.status);
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-2">
        <select className={`${inputClass} sm:w-72`} value={chosen} onChange={(e) => { setCohortId(e.target.value); setMarks({}); }}>
          {!live.length && <option value="">No cohorts yet</option>}
          {live.map((c) => <option key={c.id} value={c.id}>{c.programme_title}: {c.title}</option>)}
        </select>
        <input className={`${inputClass} sm:w-44`} type="date" max={today()} value={date} onChange={(e) => { setDate(e.target.value); setMarks({}); }} />
      </div>
      <ErrorNote message={error || action.error} />
      {chosen && (!rows.length ? <Card><Empty icon={Users} title="Nobody enrolled in this cohort yet" /></Card> : (
        <Card className="!p-0 divide-y divide-stone-100">
          {rows.map((r) => {
            const value = marks[r.participant_id] || r.status;
            return (
              <div key={r.participant_id} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3">
                <p className="flex-1 font-bold">{r.full_name}{r.edited && <span className="text-[11px] text-stone-400 font-normal"> · edited</span>}</p>
                <div className="flex gap-1.5">
                  {['present', 'late', 'absent', 'excused'].map((s) => (
                    <button key={s} type="button" disabled={!can('programmes.attendance')} onClick={() => setMarks({ ...marks, [r.participant_id]: s })} className={`px-3 py-1.5 rounded-full text-xs font-bold border capitalize ${value === s ? (s === 'present' ? 'bg-emerald-600 text-white border-emerald-600' : s === 'late' ? 'bg-amber-500 text-white border-amber-500' : s === 'absent' ? 'bg-red-600 text-white border-red-600' : 'bg-stone-600 text-white border-stone-600') : 'bg-white border-stone-200 text-stone-600'}`}>{s}</button>
                  ))}
                </div>
              </div>
            );
          })}
        </Card>
      ))}
      {changed && can('programmes.attendance') && (
        <div className="space-y-2">
          {editingRecorded && <Field label="Why are you changing a recorded mark?"><input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
          <Button busy={action.busy === 's'} onClick={() => action.run('s', async () => {
            await kitchenModulesApi.recordCohortAttendance(chosen, { date, reason, entries: Object.entries(marks).map(([participant_id, status]) => ({ participant_id, status })) });
            setMarks({});
            setReason('');
            reload();
          })}>Save attendance</Button>
        </div>
      )}
    </div>
  );
}
