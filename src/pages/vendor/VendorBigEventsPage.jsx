import React from 'react';
import { Link } from 'react-router-dom';
import { PartyPopper, MapPinned, Truck } from 'lucide-react';
import BigEventsCard from '../../components/vendor-dashboard/BigEventsCard';
import NationwideEventsCard from '../../components/vendor-dashboard/NationwideEventsCard';
import { PageHeader } from '../../components/vendor-dashboard/ops/ui';

/**
 * Big events (module): weddings, parties and office events. The kitchen's
 * packages and plate prices, and whether it takes event orders from anywhere
 * in Rwanda. Customers find it under "Big Events" once Big events is on and
 * at least one package has a guest range and a menu. Where the kitchen
 * delivers events, and requests outside that area, are the next two tabs.
 */
export default function VendorBigEventsPage() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Big events"
        subtitle="Weddings, parties and office events. Customers book a package, pay half now and the rest a day before."
      />
      <div className="rounded-3xl border border-[#ebd7c5] bg-[#faf6f2] p-4 sm:p-5 text-sm text-stone-700 space-y-2">
        <p className="font-black text-[#2b1206] flex items-center gap-2"><PartyPopper className="w-4 h-4" /> How customers find you</p>
        <ol className="list-decimal pl-5 space-y-1">
          <li>In the Big events card below, tick the box marked <b>Off</b> so it says On.</li>
          <li>Add a package with at least one guest range, a price per plate and a menu, and keep it on.</li>
          <li>Save. You then show in <b>Big Events</b> on the website and the app for parties your ranges cover.</li>
        </ol>
        <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
          <Link to="/vendor-dashboard/delivery-coverage" className="inline-flex items-center gap-1 font-bold text-[#6d391d]"><MapPinned className="w-4 h-4" /> Where you deliver events</Link>
          <Link to="/vendor-dashboard/special-deliveries" className="inline-flex items-center gap-1 font-bold text-[#6d391d]"><Truck className="w-4 h-4" /> Special delivery requests</Link>
        </p>
      </div>
      <NationwideEventsCard />
      <BigEventsCard />
    </div>
  );
}
