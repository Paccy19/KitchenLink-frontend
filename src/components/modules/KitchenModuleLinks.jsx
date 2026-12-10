import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag, GraduationCap, ChevronRight } from 'lucide-react';
import { customerModulesApi } from '../../api/moduleApi';

/**
 * On a kitchen's page: links to its product store and its programmes, shown
 * only when the kitchen has those modules on. Nothing shows otherwise (not
 * even the wrapper, so the page's column for it disappears too).
 */
export default function KitchenModuleLinks({ vendorId, className = '' }) {
  const { data } = useQuery({
    queryKey: ['kitchen-public-modules', vendorId],
    queryFn: () => customerModulesApi.kitchenModules(vendorId),
    enabled: Boolean(vendorId),
    staleTime: 5 * 60_000,
  });
  if (!data?.store && !data?.programmes) return null;
  const links = [
    data.store && { to: `/vendor/${vendorId}/store`, icon: ShoppingBag, title: 'Shop products', text: 'Beans, equipment, cakes and more' },
    data.programmes && { to: `/vendor/${vendorId}/programmes`, icon: GraduationCap, title: 'Programmes & classes', text: 'Training, classes and workshops' },
  ].filter(Boolean);
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {links.map(({ to, icon: Icon, title, text }) => (
        <Link key={to} to={to} className="group flex items-center gap-3 rounded-2xl border border-[#ebd7c5] bg-white px-3.5 py-3 hover:shadow-md transition">
          <div className="w-10 h-10 rounded-xl bg-[#faf6f2] border border-[#ebd7c5] flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-[#6d391d]" /></div>
          <div className="flex-1 min-w-0">
            <p className="font-extrabold text-sm text-[#2b1206]">{title}</p>
            <p className="text-xs text-stone-500 truncate">{text}</p>
          </div>
          <ChevronRight className="w-4 h-4 text-stone-400 group-hover:translate-x-0.5 transition shrink-0" />
        </Link>
      ))}
    </div>
  );
}
