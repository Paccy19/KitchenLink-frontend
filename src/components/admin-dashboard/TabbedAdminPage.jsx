import React from 'react';
import { NavLink, Navigate, useLocation, useParams } from 'react-router-dom';
import { useAdmin } from '../../context/AdminContext';
import { allowed } from './adminNav';

/**
 * Several admin pages shown as tabs of one menu item (`/admin-dashboard/<base>/<tab>`),
 * so related lists sit together. Each tab keeps its own permission: an admin
 * only sees the tabs their role allows. The tab lives in the path, so the
 * pages keep their own `?` parameters.
 */
export default function TabbedAdminPage({ base, tabs }) {
  const { tab } = useParams();
  const { search } = useLocation();
  const { can, isOwner } = useAdmin();
  const visible = tabs.filter((t) => allowed(t, { can, isOwner }));
  if (!visible.length) return <Navigate to="/admin-dashboard" replace />;
  const current = visible.find((t) => t.key === tab);
  if (!current) return <Navigate to={`/admin-dashboard/${base}/${visible[0].key}${search}`} replace />;
  return (
    <div className="space-y-4">
      {visible.length > 1 && (
        <nav className="flex gap-2 overflow-x-auto" aria-label="Sections">
          {visible.map((t) => (
            <NavLink
              key={t.key}
              to={`/admin-dashboard/${base}/${t.key}`}
              className={({ isActive }) => `flex-shrink-0 px-4 py-2 rounded-full text-sm font-bold border transition ${isActive ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'}`}
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
      )}
      {current.element}
    </div>
  );
}
