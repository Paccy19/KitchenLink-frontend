import React, { useState } from 'react';
import { Puzzle, CheckCircle2, Lock } from 'lucide-react';
import { kitchenModulesApi } from '../../api/moduleApi';
import { useVendor } from '../../context/VendorContext';
import { useKitchenModules, useRefreshKitchenModules } from '../../hooks/useKitchenModules';
import { PageHeader, Card, Button, Badge, ErrorNote, Loading, Field, inputClass, useAction } from '../../components/vendor-dashboard/ops/ui';

const SETTING_LABELS = {
  programmes: {
    one_active_cohort: ['Only one running cohort per programme at a time', 'boolean'],
  },
};

/**
 * Settings → Modules: the optional parts a kitchen can add (a product store,
 * programmes & cohorts, advanced reports). Turning one off hides it and stops
 * new activity; nothing recorded is deleted. Kitchen administrators only.
 */
export default function VendorModulesPage() {
  const { isKitchenAdmin } = useVendor();
  const { data, isLoading, error } = useKitchenModules();
  const refresh = useRefreshKitchenModules();
  const action = useAction();

  const toggle = (m) =>
    action.run(m.key, async () => {
      if (m.active && !window.confirm(`Turn off ${m.label}? It disappears for staff and customers, and nothing new can be added. Everything already recorded is kept and comes back when you turn it on again.`)) return;
      await kitchenModulesApi.setModule(m.key, { enabled: !m.active });
      await refresh();
    });

  return (
    <div className="space-y-5">
      <PageHeader title="Modules" subtitle="Add what your business needs. Everything else in KitchenLink stays as it is." />
      {!isKitchenAdmin && <ErrorNote message="Only the kitchen administrator can change modules." />}
      <ErrorNote message={error?.message || action.error} />
      {isLoading ? <Loading /> : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {(data?.modules || []).map((m) => (
              <ModuleCard key={m.key} module={m} canEdit={isKitchenAdmin} busy={action.busy === m.key} onToggle={() => toggle(m)} onSaved={refresh} />
            ))}
          </div>
          <Card>
            <p className="font-black text-gray-900 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Included in every kitchen</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {(data?.core || []).map((c) => <Badge key={c} tone="brown">{c}</Badge>)}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ModuleCard({ module: m, canEdit, busy, onToggle, onSaved }) {
  const specs = SETTING_LABELS[m.key] || {};
  const [settings, setSettings] = useState(m.settings || {});
  const save = useAction();
  const changed = JSON.stringify(settings) !== JSON.stringify(m.settings || {});
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#faf6f2] border border-[#ebd7c5] flex items-center justify-center flex-shrink-0"><Puzzle className="w-5 h-5 text-[#6d391d]" /></div>
          <div>
            <p className="font-black text-gray-900">{m.label}</p>
            <p className="text-sm text-stone-500 mt-0.5">{m.description}</p>
          </div>
        </div>
        {m.available ? <Badge tone={m.active ? 'emerald' : 'stone'}>{m.active ? 'On' : 'Off'}</Badge> : <Badge tone="red"><Lock className="w-3 h-3" /> Not available</Badge>}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">{(m.areas || []).map((a) => <Badge key={a}>{a}</Badge>)}</div>
      {!m.available && <p className="text-xs text-stone-500 mt-3">KitchenLink has not enabled this module for your kitchen. Contact support to ask for it.</p>}
      {m.available && canEdit && (
        <div className="mt-4 space-y-3">
          {m.active && Object.keys(specs).length > 0 && (
            <div className="rounded-2xl border border-stone-200 p-3 space-y-2">
              {Object.entries(specs).map(([name, [label, type]]) =>
                type === 'boolean' ? (
                  <label key={name} className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={Boolean(settings[name])} onChange={(e) => setSettings({ ...settings, [name]: e.target.checked })} /> {label}
                  </label>
                ) : (
                  <Field key={name} label={label}>
                    <input className={inputClass} type="number" min="0" value={settings[name] ?? 0} onChange={(e) => setSettings({ ...settings, [name]: e.target.value })} />
                  </Field>
                )
              )}
              <ErrorNote message={save.error} />
              {changed && (
                <Button variant="soft" busy={save.busy === 's'} onClick={() => save.run('s', async () => {
                  const body = Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, specs[k]?.[1] === 'integer' ? Number(v) : v]));
                  await kitchenModulesApi.setModule(m.key, { settings: body });
                  await onSaved();
                })}>Save settings</Button>
              )}
            </div>
          )}
          <Button variant={m.active ? 'danger' : 'primary'} busy={busy} onClick={onToggle}>{m.active ? 'Turn off' : 'Turn on'}</Button>
          {!m.active && <p className="text-[11px] text-stone-400">Turning it on gives nobody new access: add its permissions to roles in Staff & roles.</p>}
        </div>
      )}
    </Card>
  );
}
