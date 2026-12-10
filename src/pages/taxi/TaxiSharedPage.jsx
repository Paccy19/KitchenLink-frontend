import React, { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CarFront, Phone } from 'lucide-react';
import TaxiRouteMap from '../../components/taxi/TaxiRouteMap';
import { ErrorState } from '../../components/common/EmptyState';
import { taxiApi } from '../../api/taxiApi';

/** A shared ride (public link): who drives, which car, where it is now. */
export default function TaxiSharedPage() {
  const { token } = useParams();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['taxi', 'shared', token], queryFn: () => taxiApi.shared(token), refetchInterval: 15000 });
  const routes = useMemo(() => (data?.route?.length ? [{ id: 'ride', coords: data.route, highlighted: true }] : []), [data]);
  const points = useMemo(() => (data ? [
    ...(data.driver_location ? [{ lat: data.driver_location.latitude, lng: data.driver_location.longitude, emoji: '🚗', color: '#1d4ed8', label: 'The car now' }] : []),
    ...(data.dropoff ? [{ lat: data.dropoff.latitude, lng: data.dropoff.longitude, emoji: 'B', color: '#b5652b', label: 'Destination' }] : []),
  ] : []), [data]);
  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
      <h1 className="font-display text-3xl text-[#2b1206]">A ride shared with you</h1>
      {error ? <ErrorState title="This ride is not shared any more" message={error.message} onRetry={refetch} /> : isPending ? <div className="h-64 rounded-3xl bg-stone-100 animate-pulse" /> : (
        <>
          <div className="rounded-3xl bg-white border border-stone-200 p-5 space-y-2">
            <p className="inline-flex rounded-full bg-[#fbeee0] px-2.5 py-1 text-xs font-black text-[#6d391d]">{data.status_label}</p>
            <p className="flex items-center gap-2 font-extrabold text-gray-900">
              <CarFront className="w-5 h-5 text-[#b5652b]" /> {[data.vehicle?.colour, data.vehicle?.make, data.vehicle?.model].filter(Boolean).join(' ')} · {data.vehicle?.plate_number}
            </p>
            <p className="flex items-center gap-1.5 text-sm text-stone-600">Driver: {data.driver.name}{data.driver.verified && <BadgeCheck className="w-4 h-4 text-emerald-600" aria-label="Verified" />}</p>
            {data.dropoff?.label && <p className="text-sm text-stone-600">Going to: {data.dropoff.label}</p>}
            {data.driver_location && <p className="text-xs text-stone-500">Position updated {new Date(data.driver_location.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
            <a href="tel:112" className="inline-flex items-center gap-1.5 text-sm font-bold text-red-600"><Phone className="w-4 h-4" /> Emergency: call 112</a>
          </div>
          <TaxiRouteMap routes={routes} points={points} className="h-[380px]" fitKey={`${data.driver_location?.at}`} />
        </>
      )}
    </div>
  );
}
