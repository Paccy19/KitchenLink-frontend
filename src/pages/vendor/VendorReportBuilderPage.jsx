import React, { useMemo, useState } from 'react';
import { FileBarChart, Download, FileSpreadsheet, Save, Search, Trash2, ChevronLeft, ChevronRight, History } from 'lucide-react';
import { kitchenModulesApi } from '../../api/moduleApi';
import { saveBlob } from '../../api/kitchenApi';
import { PageHeader, Card, Button, Badge, ErrorNote, Empty, Loading, Modal, Field, inputClass, useLoad, useAction, when } from '../../components/vendor-dashboard/ops/ui';

const today = () => new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
const PALETTE = ['#8a4b26', '#c07a45', '#e3b27e', '#6d391d', '#b5483a', '#4f7a5a', '#5a6f8f', '#a07c5b', '#d9a066', '#7a6f68'];

function format(value, kind) {
  if (value === null || value === undefined || value === '') return '—';
  switch (kind) {
    case 'rwf': return `RWF ${Math.round(Number(value) || 0).toLocaleString('en-US')}`;
    case 'count': return Math.round(Number(value) || 0).toLocaleString('en-US');
    case 'number': return Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
    case 'percent': return `${value}%`;
    case 'datetime': return when(value);
    case 'date': return new Date(value).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric' });
    default: return String(value);
  }
}
const numeric = (kind) => ['rwf', 'count', 'number', 'percent'].includes(kind);

/**
 * Report builder: pick a report and a period, review the whole report
 * (summary, charts, breakdowns, every record), then download exactly that
 * as a PDF or Excel file, or save it as a snapshot that never changes.
 * The everyday Reports page is still there, unchanged.
 */
export default function VendorReportBuilderPage() {
  const catalogue = useLoad(() => kitchenModulesApi.reportCatalogue(), [], { intervalMs: 300000 });
  const [form, setForm] = useState({ category: '', period: 'this_month', date: today(), from: today(), to: today() });
  const [query, setQuery] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showSaved, setShowSaved] = useState(false);
  const action = useAction();
  const categories = (catalogue.data?.categories || []).filter((c) => c.available);
  const category = form.category || categories[0]?.key || '';

  const params = useMemo(() => {
    if (!query) return null;
    const p = { category: query.category, period: query.period };
    if (query.period === 'date') p.date = query.date;
    if (query.period === 'range') Object.assign(p, { from: query.from, to: query.to });
    if (search) p.search = search;
    return p;
  }, [query, search]);
  const preview = useLoad(() => (params ? kitchenModulesApi.reportPreview({ ...params, page, limit: 25 }) : Promise.resolve(null)), [JSON.stringify(params), page], { intervalMs: 600000 });
  const report = preview.data;

  const generate = () => {
    setPage(1);
    setQuery({ ...form, category });
  };
  const download = (kind) => action.run(kind, async () => {
    const blob = kind === 'pdf' ? await kitchenModulesApi.reportExportPdf(params) : await kitchenModulesApi.reportExportExcel(params);
    saveBlob(blob, `${report.title.replace(/[^A-Za-z0-9]+/g, '-')}-${report.period.from || 'all'}-${report.period.to}.${kind === 'pdf' ? 'pdf' : 'xlsx'}`);
  });
  const save = () => action.run('save', async () => {
    const title = window.prompt('Name this saved report', `${report.title}: ${report.period.label}`);
    if (title === null) return;
    await kitchenModulesApi.saveReport({ ...params, title });
    window.alert('Saved. It will not change when new sales come in.');
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Report builder"
        subtitle="Preview a full report, then download exactly what you see."
        actions={catalogue.data?.can_view_saved && <Button variant="secondary" onClick={() => setShowSaved(true)}><History className="w-4 h-4" /> Saved reports</Button>}
      />
      <ErrorNote message={catalogue.error} />
      <Card>
        <div className="grid gap-3 md:grid-cols-[2fr_1.5fr_2fr_auto] items-end">
          <Field label="Report">
            <select className={inputClass} value={category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Period">
            <select className={inputClass} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })}>
              {(catalogue.data?.periods || []).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </Field>
          <div>
            {form.period === 'date' && <Field label="Day"><input className={inputClass} type="date" max={today()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>}
            {form.period === 'range' && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="From"><input className={inputClass} type="date" max={today()} value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
                <Field label="To"><input className={inputClass} type="date" max={today()} min={form.from} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
              </div>
            )}
          </div>
          <Button onClick={generate} disabled={!category}><FileBarChart className="w-4 h-4" /> Generate preview</Button>
        </div>
        {(catalogue.data?.categories || []).some((c) => !c.available) && (
          <p className="text-[11px] text-stone-400 mt-2">Not available to you: {(catalogue.data.categories || []).filter((c) => !c.available).map((c) => `${c.label} (${c.reason})`).join(' · ')}</p>
        )}
      </Card>

      <ErrorNote message={preview.error || action.error} />
      {!query ? <Card><Empty icon={FileBarChart} title="Choose a report and a period">Nothing is downloaded until you have seen it.</Empty></Card> : preview.loading && !report ? <Loading /> : report && (
        <>
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-stone-500">{report.kitchen.name}</p>
                <h3 className="font-display text-2xl text-[#2b1206]">{report.title}</h3>
                <p className="text-sm text-stone-500">{report.period.label} · generated {when(report.generated_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {catalogue.data?.can_export_pdf && <Button variant="secondary" busy={action.busy === 'pdf'} onClick={() => download('pdf')}><Download className="w-4 h-4" /> PDF</Button>}
                {catalogue.data?.can_export_excel && <Button variant="secondary" busy={action.busy === 'excel'} onClick={() => download('excel')}><FileSpreadsheet className="w-4 h-4" /> Excel</Button>}
                {catalogue.data?.can_save && <Button variant="soft" busy={action.busy === 'save'} onClick={save}><Save className="w-4 h-4" /> Save</Button>}
              </div>
            </div>
          </Card>
          <ReportBody report={report} search={search} onSearch={(v) => { setSearch(v); setPage(1); }} page={page} onPage={setPage} />
        </>
      )}
      {showSaved && <SavedReports onClose={() => setShowSaved(false)} canDelete={catalogue.data?.can_save} />}
    </div>
  );
}

export function ReportBody({ report, search, onSearch, page, onPage }) {
  const records = report.records;
  const pages = Math.max(1, Math.ceil(records.total / (records.limit || records.total || 1)));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {report.summary.map((s) => (
          <div key={s.key} className="rounded-2xl border border-stone-200/80 bg-white p-4">
            <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wide">{s.label}</p>
            <p className={`text-xl font-black mt-1 ${s.format === 'rwf' && s.value < 0 ? 'text-red-600' : 'text-gray-900'}`}>{format(s.value, s.format)}</p>
            {s.hint && <p className="text-[11px] text-stone-400 mt-0.5">{s.hint}</p>}
          </div>
        ))}
      </div>
      {report.charts.some((c) => c.series.length) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {report.charts.filter((c) => c.series.length).map((c) => <ChartCard key={c.key} chart={c} />)}
        </div>
      )}
      {report.sections.filter((s) => s.rows.length).map((s) => (
        <Card key={s.key} className="!p-0 overflow-hidden">
          <p className="font-black text-gray-900 px-5 pt-4 pb-2">{s.title}</p>
          <Table columns={s.columns} rows={s.rows} />
        </Card>
      ))}
      <Card className="!p-0 overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 pt-4 pb-2">
          <p className="font-black text-gray-900">{records.title} <span className="text-stone-400 font-bold">({records.total}{records.unfiltered_total !== records.total ? ` of ${records.unfiltered_total}` : ''})</span></p>
          {onSearch && (
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-3 text-stone-400" />
              <input className={`${inputClass} pl-9`} placeholder="Search the records" defaultValue={search} onKeyDown={(e) => e.key === 'Enter' && onSearch(e.currentTarget.value.trim())} onBlur={(e) => e.currentTarget.value.trim() !== search && onSearch(e.currentTarget.value.trim())} />
            </div>
          )}
        </div>
        {records.rows.length ? <Table columns={records.columns} rows={records.rows} totals={records.totals} /> : <Empty title="Nothing in this period" />}
        {onPage && pages > 1 && (
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-stone-100 text-sm">
            <Button variant="secondary" className="!py-1.5" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="w-4 h-4" /></Button>
            <span>Page {page} of {pages}</span>
            <Button variant="secondary" className="!py-1.5" disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="w-4 h-4" /></Button>
          </div>
        )}
        {records.truncated && <p className="text-[11px] text-amber-700 px-5 pb-3">This period has more records than one report holds; narrow the dates for every row.</p>}
      </Card>
      {report.notes.length > 0 && <div className="text-xs text-stone-500 space-y-1">{report.notes.map((n) => <p key={n}>• {n}</p>)}</div>}
    </div>
  );
}

function Table({ columns, rows, totals }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-[#faf6f2] text-xs text-stone-500">
          <tr>{columns.map((c) => <th key={c.key} className={`p-3 whitespace-nowrap ${numeric(c.format) ? 'text-right' : 'text-left'}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-stone-100">
              {columns.map((c) => <td key={c.key} className={`p-3 ${numeric(c.format) ? 'text-right tabular-nums' : ''} ${c.format === 'datetime' ? 'whitespace-nowrap' : ''}`}>{format(r[c.key], c.format)}</td>)}
            </tr>
          ))}
        </tbody>
        {totals && Object.keys(totals).length > 0 && (
          <tfoot className="bg-[#faf6f2] font-black">
            <tr>{columns.map((c, i) => <td key={c.key} className={`p-3 ${numeric(c.format) ? 'text-right' : ''}`}>{i === 0 ? 'Total (all records)' : c.key in totals ? format(totals[c.key], c.format) : ''}</td>)}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function ChartCard({ chart }) {
  const data = chart.series.slice(0, 16);
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const total = data.reduce((s, d) => s + Math.max(0, d.value), 0);
  return (
    <Card>
      <p className="font-black text-gray-900 mb-3">{chart.title}</p>
      {chart.type === 'pie' ? (
        <>
          <div className="flex h-4 rounded-full overflow-hidden bg-stone-100" role="img" aria-label={chart.title}>
            {data.filter((d) => d.value > 0).map((d, i) => <div key={d.label} style={{ width: `${(d.value / total) * 100}%`, background: PALETTE[i % PALETTE.length] }} title={`${d.label}: ${format(d.value, chart.format)}`} />)}
          </div>
          <div className="mt-3 space-y-1.5">
            {data.map((d, i) => (
              <div key={d.label} className="flex items-center gap-2 text-sm">
                <span className="w-3 h-3 rounded-sm flex-shrink-0" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="flex-1 truncate">{d.label}</span>
                <span className="tabular-nums font-bold">{format(d.value, chart.format)}</span>
                <span className="w-10 text-right text-stone-400 text-xs">{total ? Math.round((d.value / total) * 100) : 0}%</span>
              </div>
            ))}
          </div>
        </>
      ) : chart.type === 'line' || data.length > 8 ? (
        <div className="flex items-end gap-1 h-40" role="img" aria-label={chart.title}>
          {data.map((d) => (
            <div key={d.label} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${d.label}: ${format(d.value, chart.format)}`}>
              <div className="w-full rounded-t-md bg-[#c07a45]" style={{ height: `${Math.max(2, (Math.abs(d.value) / max) * 100)}%` }} />
              <span className="text-[9px] text-stone-400 mt-1 truncate w-full text-center">{d.label}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {data.map((d) => (
            <div key={d.label} className="text-sm">
              <div className="flex justify-between gap-2"><span className="truncate">{d.label}</span><span className="tabular-nums font-bold">{format(d.value, chart.format)}</span></div>
              <div className="h-2 rounded-full bg-stone-100 mt-1"><div className={`h-2 rounded-full ${d.value < 0 ? 'bg-red-500' : 'bg-[#c07a45]'}`} style={{ width: `${(Math.abs(d.value) / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SavedReports({ onClose, canDelete }) {
  const { data, error, loading, reload } = useLoad(() => kitchenModulesApi.savedReports(), []);
  const [open, setOpen] = useState(null);
  const action = useAction();
  const opened = useLoad(() => (open ? kitchenModulesApi.savedReport(open) : Promise.resolve(null)), [open], { intervalMs: 600000 });
  return (
    <Modal title={opened.data ? opened.data.title : 'Saved reports'} onClose={onClose} wide>
      <ErrorNote message={error || action.error || opened.error} />
      {open ? (
        !opened.data ? <Loading /> : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setOpen(null)}><ChevronLeft className="w-4 h-4" /> All saved reports</Button>
              <Button variant="secondary" busy={action.busy === 'pdf'} onClick={() => action.run('pdf', async () => saveBlob(await kitchenModulesApi.savedReportPdf(open), `${opened.data.title.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`))}><Download className="w-4 h-4" /> PDF</Button>
              <Button variant="secondary" busy={action.busy === 'xlsx'} onClick={() => action.run('xlsx', async () => saveBlob(await kitchenModulesApi.savedReportExcel(open), `${opened.data.title.replace(/[^A-Za-z0-9]+/g, '-')}.xlsx`))}><FileSpreadsheet className="w-4 h-4" /> Excel</Button>
            </div>
            <p className="text-xs text-stone-500">Saved {when(opened.data.generated_at)}{opened.data.generated_by ? ` by ${opened.data.generated_by}` : ''}. The numbers are as they were then.</p>
            <ReportBody report={{ ...opened.data.report, records: { ...opened.data.report.records, limit: opened.data.report.records.total } }} />
          </div>
        )
      ) : loading && !data ? <Loading /> : !(data?.reports || []).length ? <Empty icon={History} title="No saved reports yet" /> : (
        <div className="divide-y divide-stone-100">
          {data.reports.map((r) => (
            <div key={r.id} className="flex items-center gap-3 py-3">
              <button type="button" className="flex-1 text-left" onClick={() => setOpen(r.id)}>
                <p className="font-bold">{r.title}</p>
                <p className="text-xs text-stone-500">{r.category_label} · {r.period.label} · saved {when(r.generated_at)}{r.generated_by ? ` by ${r.generated_by}` : ''}</p>
              </button>
              <Badge>{r.category_label}</Badge>
              {canDelete && <Button variant="danger" className="!py-1.5 !px-2.5" aria-label={`Delete ${r.title}`} onClick={() => window.confirm(`Delete "${r.title}"?`) && action.run(r.id, async () => { await kitchenModulesApi.deleteSavedReport(r.id); reload(); })}><Trash2 className="w-3.5 h-3.5" /></Button>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
