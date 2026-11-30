import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { GraduationCap } from 'lucide-react';
import { customerModulesApi } from '../api/moduleApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import EmptyState from '../components/common/EmptyState';

const TONE = { pending: 'bg-amber-50 text-amber-800', under_review: 'bg-sky-50 text-sky-700', approved: 'bg-emerald-50 text-emerald-700', rejected: 'bg-red-50 text-red-700', waitlisted: 'bg-[#faf6f2] text-[#6d391d]', withdrawn: 'bg-stone-100 text-stone-600' };

/** The signed-in customer's programme applications, and withdrawing one still open. */
export default function MyProgrammesPage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ['my-applications'], queryFn: () => customerModulesApi.myApplications(), enabled: isAuthenticated });
  if (!isAuthenticated) return <div className="max-w-3xl mx-auto px-4 py-12 text-center"><EmptyState title="Sign in to see your applications" /><button type="button" onClick={openAuthModal} className="mt-4 px-5 py-3 rounded-2xl bg-[#2b1206] text-white font-bold">Sign in</button></div>;
  const rows = data?.applications || [];
  const withdraw = async (a) => {
    if (!window.confirm(`Withdraw your application to ${a.programme_title}?`)) return;
    try {
      await customerModulesApi.withdrawApplication(a.id);
      await client.invalidateQueries({ queryKey: ['my-applications'] });
      toast.success('Application withdrawn.');
    } catch (error) {
      toast.error(error.message);
    }
  };
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
      <h1 className="font-display text-3xl text-[#2b1206]">My programme applications</h1>
      {isLoading ? <div className="h-40 rounded-3xl bg-stone-100 animate-pulse" /> : !rows.length ? <EmptyState icon={GraduationCap} title="No applications yet" message="Apply from a kitchen's Programmes page." /> : rows.map((a) => (
        <div key={a.id} className="rounded-3xl bg-white border border-stone-200/80 shadow-sm p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Link to={`/vendor/${a.vendor_id}/programmes`} className="font-extrabold hover:underline">{a.programme_title}</Link>
              <p className="text-xs text-stone-500">{a.vendor_name} · {a.cohort_title} · {a.reference}</p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-black ${TONE[a.status]}`}>{a.status_label}</span>
          </div>
          {a.balance_rwf > 0 && <p className="text-xs text-stone-500 mt-2">Application fee due at the kitchen: RWF {a.balance_rwf.toLocaleString('en-US')}</p>}
          {a.can_withdraw && <button type="button" className="mt-3 text-sm font-bold text-red-600" onClick={() => withdraw(a)}>Withdraw</button>}
        </div>
      ))}
    </div>
  );
}
