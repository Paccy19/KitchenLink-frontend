import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, GraduationCap, CalendarDays, MapPin, Users, X, CheckCircle2 } from 'lucide-react';
import { customerModulesApi } from '../api/moduleApi';
import { useAuth } from '../context/AuthContext';
import ModalPortal from '../components/common/ModalPortal';
import EmptyState, { ErrorState } from '../components/common/EmptyState';
import { formatRwf } from '../api/normalize';

const day = (d) => (d ? new Date(`${d}T12:00:00+02:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const input = 'mt-1 w-full px-3 py-2.5 rounded-xl border border-stone-200 bg-white text-sm';

/** A kitchen's programmes (training, classes, internships) and their cohorts; anyone can apply. */
export default function ProgrammesPage() {
  const { vendorId } = useParams();
  const { data, error, isLoading, refetch } = useQuery({ queryKey: ['public-programmes', vendorId], queryFn: () => customerModulesApi.programmes(vendorId) });
  const [applying, setApplying] = useState(null);
  if (error) return <div className="max-w-5xl mx-auto px-4 py-10"><ErrorState message={error.message} onRetry={refetch} /></div>;
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <Link to={`/vendor/${vendorId}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-[#6d391d]"><ArrowLeft className="w-4 h-4" /> Back to the kitchen</Link>
      <h1 className="font-display text-3xl text-[#2b1206]">Programmes & classes</h1>
      {isLoading ? <div className="h-60 rounded-3xl bg-stone-100 animate-pulse" /> : !(data?.programmes || []).length ? <EmptyState icon={GraduationCap} title="No programmes open right now" message="Check back soon." /> : data.programmes.map((p) => (
        <section key={p.id} className="rounded-3xl bg-white border border-stone-200/80 shadow-sm overflow-hidden">
          <div className="sm:flex">
            {p.cover_image_url && <img src={p.cover_image_url} alt="" className="sm:w-64 h-48 sm:h-auto w-full object-cover" />}
            <div className="p-5 flex-1 space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wide text-[#8a4b26]">{p.type || 'Programme'}</p>
              <h2 className="text-xl font-extrabold text-gray-900">{p.title}</h2>
              <p className="text-xs text-stone-500">{[p.duration_text, p.instructor && `with ${p.instructor}`, p.location].filter(Boolean).join(' · ')}</p>
              {p.description && <p className="text-sm text-stone-600 whitespace-pre-line">{p.description}</p>}
              <p className="text-sm font-black text-[#6d391d]">{p.price_rwf != null ? formatRwf(p.price_rwf) : 'Free'}{p.application_fee_rwf ? ` · application fee ${formatRwf(p.application_fee_rwf)}` : ''}</p>
            </div>
          </div>
          <div className="border-t border-stone-100 divide-y divide-stone-100">
            {p.open_intake && (
              <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <p className="flex-1 text-sm text-stone-600">{p.cohorts.length ? 'Earlier dates are over.' : 'No dates announced yet.'} Apply now and the kitchen will tell you when the next intake starts.</p>
                <button type="button" onClick={() => setApplying({ programme: p, cohort: null })} className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm">Apply</button>
              </div>
            )}
            {p.cohorts.map((c) => (
              <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1">
                  <p className="font-extrabold">{c.title}</p>
                  <p className="text-xs text-stone-500 flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
                    {c.start_date && <span className="inline-flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> {day(c.start_date)}{c.end_date ? ` – ${day(c.end_date)}` : ''}</span>}
                    {c.location && <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {c.location}</span>}
                    <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" /> {c.seats_left == null ? 'Places open' : c.seats_left > 0 ? `${c.seats_left} place${c.seats_left === 1 ? '' : 's'} left` : 'Full: waiting list'}</span>
                    {c.fee_rwf != null && c.fee_rwf !== p.price_rwf && <span>{formatRwf(c.fee_rwf)}</span>}
                  </p>
                </div>
                {c.accepting_applications ? (
                  <button type="button" onClick={() => setApplying({ programme: p, cohort: c })} className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold text-sm">{c.seats_left == null || c.seats_left > 0 ? 'Apply' : 'Join the waiting list'}</button>
                ) : (
                  <span className="text-xs font-bold text-stone-400">{c.status_label}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
      {applying && <ApplyModal vendorId={vendorId} {...applying} onClose={() => setApplying(null)} />}
    </div>
  );
}

function ApplyModal({ vendorId, programme, cohort, onClose }) {
  const { user, isAuthenticated } = useAuth();
  const [form, setForm] = useState({ full_name: user?.name || '', phone: user?.phone_number || user?.phone || '', email: user?.email || '', location: '', notes: '' });
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setDone(await customerModulesApi.apply(vendorId, { ...form, ...(cohort ? { cohort_id: cohort.id } : { programme_id: programme.id }), answers }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={`Apply to ${programme.title}`}>
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
        <div className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 sm:p-6">
          <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center"><X className="w-5 h-5" /></button>
          {done ? (
            <div className="text-center space-y-3 py-6">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <p className="text-xl font-extrabold">{done.status === 'waitlisted' ? "You're on the waiting list" : 'Application sent'}</p>
              <p className="text-sm text-stone-600">Reference <b>{done.reference}</b>. {done.phone ? 'You will get an SMS' : 'You will hear back'} once the kitchen reviews it.</p>
              {isAuthenticated && <Link to="/my-programmes" className="inline-block text-sm font-bold text-[#6d391d]">See my applications</Link>}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wide text-[#8a4b26]">Apply</p>
                <h3 className="text-lg font-extrabold">{programme.title}</h3>
                <p className="text-xs text-stone-500">{cohort ? `${cohort.title}${cohort.start_date ? ` · starts ${day(cohort.start_date)}` : ''}` : 'Next intake: dates to be announced'}</p>
              </div>
              <label className="block text-xs font-bold text-stone-500">Full name<input required className={input} value={form.full_name} onChange={set('full_name')} /></label>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block text-xs font-bold text-stone-500">Phone<input className={input} inputMode="tel" placeholder="07XXXXXXXX" value={form.phone} onChange={set('phone')} /></label>
                <label className="block text-xs font-bold text-stone-500">Email<input className={input} type="email" value={form.email} onChange={set('email')} /></label>
              </div>
              <label className="block text-xs font-bold text-stone-500">Where you live<input className={input} value={form.location} onChange={set('location')} /></label>
              {(programme.questions || []).map((q) => (
                <label key={q.id} className="block text-xs font-bold text-stone-500">{q.label}{q.required ? ' *' : ''}
                  {q.kind === 'long_text' ? <textarea className={input} rows={3} required={q.required} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                    : q.kind === 'choice' ? <select className={input} required={q.required} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}><option value="">Choose…</option>{q.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                    : q.kind === 'yes_no' ? <select className={input} required={q.required} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}><option value="">Choose…</option><option value="yes">Yes</option><option value="no">No</option></select>
                    : <input className={input} required={q.required} value={answers[q.id] || ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />}
                </label>
              ))}
              <label className="block text-xs font-bold text-stone-500">Anything else (optional)<textarea className={input} rows={3} value={form.notes} onChange={set('notes')} /></label>
              {error && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-3 py-2">{error}</p>}
              {programme.application_fee_rwf > 0 && <p className="text-xs text-stone-500">Application fee {formatRwf(programme.application_fee_rwf)}, paid to the kitchen.</p>}
              <button type="submit" disabled={busy} className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#2b1206] via-[#481f0d] to-[#200d05] text-white font-bold disabled:opacity-50">{busy ? 'Sending…' : 'Send application'}</button>
            </form>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
