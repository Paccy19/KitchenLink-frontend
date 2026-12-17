import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bike, BriefcaseBusiness, CarFront, Store, User } from 'lucide-react';
import { useIdentity } from '../../context/IdentityContext';
import { useOpenWorkspace } from './WorkspaceSwitcher';
import { taxiApi } from '../../api/taxiApi';

/**
 * "Switch account" in My account: every kind of KitchenLink account. One the
 * person already has opens its dashboard (no new code); one they don't have
 * opens its sign-up, with their phone number filled in (they may change it).
 */
const tile = 'w-full flex items-center gap-3 rounded-2xl border border-stone-200 px-3 py-3 text-left transition hover:border-[#542813] hover:bg-[#faf6f2] disabled:opacity-60';
const iconBox = 'w-9 h-9 rounded-xl bg-[#f4ede6] text-[#542813] flex items-center justify-center flex-shrink-0';
const STATUS = { pending: 'Waiting for approval', rejected: 'Not approved', suspended: 'Suspended' };

function Body({ icon: Icon, title, note, action }) {
  return (
    <>
      <span className={iconBox}><Icon className="w-4 h-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold text-stone-800 truncate">{title}</span>
        {note && <span className="block text-xs text-stone-500 truncate">{note}</span>}
      </span>
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#542813] whitespace-nowrap">
        {action} <ArrowRight className="w-3.5 h-3.5" />
      </span>
    </>
  );
}

export default function AccountTypeChooser({ onDone }) {
  const { workspaces, host, canAddBusiness, loading } = useIdentity();
  const { open, busy } = useOpenWorkspace(onDone);
  // A taxi driver is part of this same account: ask whether they already drive.
  const [taxiDriver, setTaxiDriver] = useState(null);
  useEffect(() => {
    let live = true;
    taxiApi.driver().then((result) => live && setTaxiDriver(result?.driver || null)).catch(() => {});
    return () => { live = false; };
  }, []);

  const customer = workspaces.find((w) => w.type === 'customer');
  const businesses = workspaces.filter((w) => w.type === 'vendor' && w.membership_status !== 'invited');
  const driver = workspaces.find((w) => w.type === 'driver');
  const hostSpace = workspaces.find((w) => w.type === 'host' && w.status === 'approved');

  const OpenButton = ({ workspace, icon, title, note }) => (
    <button type="button" className={tile} disabled={Boolean(busy)} onClick={() => open(workspace)}>
      <Body icon={icon} title={title} note={note} action={busy === workspace.id ? 'Opening…' : workspace.current ? 'In use now' : 'Open account'} />
    </button>
  );
  const SignUp = ({ to, icon, title, note, action = 'Sign up' }) => (
    <Link to={to} onClick={() => onDone?.()} className={tile}>
      <Body icon={icon} title={title} note={note} action={action} />
    </Link>
  );

  if (loading && !workspaces.length) return <p className="text-xs text-stone-500">Loading your accounts…</p>;

  return (
    <div className="space-y-2">
      {customer && <OpenButton workspace={customer} icon={User} title="Customer" note="Order food, groceries and rides" />}

      {businesses.map((business) => (
        <OpenButton key={business.id} workspace={business} icon={Store} title={business.name} note={business.label} />
      ))}
      <SignUp
        to={canAddBusiness ? '/vendor-register?add=1' : '/vendor-register'}
        icon={Store}
        title={businesses.length ? 'Add a restaurant or shop' : 'Restaurant or shop'}
        note="Sell your food, groceries or products"
        action={businesses.length ? 'Add' : 'Sign up'}
      />

      {driver
        ? <OpenButton workspace={driver} icon={Bike} title="Delivery worker" note={driver.name} />
        : <SignUp to="/driver-register?mine=1" icon={Bike} title="Delivery worker" note="Deliver orders and get paid for each trip" />}

      {/* A taxi driver uses this same account: the page shows their rides, or how to join. */}
      <SignUp
        to="/taxi/drive"
        icon={CarFront}
        title="Taxi driver"
        note={taxiDriver ? STATUS[taxiDriver.status] || 'Your rides and journeys' : 'Drive people or help them move'}
        action={taxiDriver ? 'Open account' : 'Sign up'}
      />

      {hostSpace
        ? <OpenButton workspace={hostSpace} icon={BriefcaseBusiness} title="Host" note={hostSpace.name} />
        : (
          <SignUp
            to="/host-dashboard"
            icon={BriefcaseBusiness}
            title="Host"
            note={host ? STATUS[host.status] || host.status : 'Bring customers to restaurants and earn'}
            action={host ? 'Open account' : 'Sign up'}
          />
        )}
    </div>
  );
}
