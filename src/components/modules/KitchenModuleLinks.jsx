import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShoppingBag, GraduationCap, ChevronRight } from 'lucide-react';
import { customerModulesApi } from '../../api/moduleApi';

/**
 * On a kitchen's page: links to its product store and its programmes, shown
 * only when the kitchen has those modules on. Nothing shows otherwise.
 */
export default function KitchenModuleLinks({ vendorId }) {
  const { data } = useQuery({
    queryKey: ['kitchen-public-modules', vendorId],
    queryFn: () => customerModulesApi.kitchenModules(vendorId),
    enabled: Boolean(vendorId),
    staleTime: 5 * 60_000,
  });
  if (!data?.store && !data?.programmes) return null;
  const links = [
    data.store && { to: `/vendor/${vendorId}/store`, icon: ShoppingBag, title: 'Shop products', text: 'Beans, equipment, cakes and more from this kitchen.' },
    data.programmes && { to: `/vendor/${vendorId}/programmes`, icon: GraduationCap, title: 'Programmes & classes', text: 'Training, classes and workshops you can apply for.' },
  ].filter(Boolean);
  return (
    <div className={`mb-7 grid gap-3 ${links.length > 1 ? 'sm:grid-cols-2' : ''}`}>
      {links.map(({ to, icon: Icon, title, text }) => (
        <Link key={to} to={to} className="group flex items-center gap-4 rounded-3xl border border-[#ebd7c5] bg-white p-4 sm:p-5 shadow-sm hover:shadow-md transition">
          <div className="w-12 h-12 rounded-2xl bg-[#faf6f2] border border-[#ebd7c5] flex items-center justify-center flex-shrink-0"><Icon className="w-6 h-6 text-[#6d391d]" /></div>
          <div className="flex-1 min-w-0">
            <p className="font-extrabold text-[#2b1206]">{title}</p>
            <p className="text-xs text-stone-500">{text}</p>
          </div>
          <ChevronRight className="w-5 h-5 text-stone-400 group-hover:translate-x-0.5 transition" />
        </Link>
      ))}
    </div>
  );
}
