import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Megaphone } from 'lucide-react';
import { formatRwf } from '../../api/normalize';
import { fetchHeroAdverts } from '../../api/endpoints';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The adverts in a service's hero (GET /home/hero-adverts?service=): a
 * picture with its title and a short description under it, turning to the
 * next every few seconds (the server's `interval_seconds`, 5). It waits while
 * the pointer or keyboard is on it and while the tab is hidden; dots and
 * arrows move by hand. With reduced motion the pictures swap without sliding.
 */
export default function HeroAdverts({ service, className = '' }) {
  const { data, isPending } = useQuery({
    queryKey: ['hero-adverts', service],
    queryFn: () => fetchHeroAdverts(service),
    staleTime: 5 * 60 * 1000,
  });
  const adverts = data?.adverts ?? [];
  const seconds = Math.max(2, Number(data?.interval_seconds) || 5);
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false);
  const count = adverts.length;
  const shown = count ? index % count : 0;

  useEffect(() => {
    if (count < 2 || held) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') setIndex((i) => (i + 1) % count);
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [count, held, seconds]);

  if (isPending) {
    return <div aria-hidden="true" className={`rounded-[1.75rem] bg-white/60 animate-pulse h-[260px] sm:h-[340px] ${className}`} />;
  }
  if (!count) return null;

  const go = (i) => setIndex((i + count) % count);
  const slide = reducedMotion() ? '' : 'transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]';

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Adverts"
      data-testid={`hero-adverts-${service}`}
      className={`relative ${className}`}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false); }}
    >
      <div className="overflow-hidden rounded-[1.75rem] bg-white shadow-[0_30px_60px_-40px_rgba(43,18,6,0.55)]">
        <div className={`flex ${slide}`} style={{ transform: `translateX(-${shown * 100}%)` }}>
          {adverts.map((ad, i) => (
            <div
              key={ad.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={i !== shown}
              className="w-full flex-shrink-0 min-w-0"
            >
              <AdvertBody ad={ad} active={i === shown} eager={i === 0} />
            </div>
          ))}
        </div>
      </div>

      {count > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <button type="button" onClick={() => go(shown - 1)} aria-label="Previous advert" className="w-8 h-8 rounded-full bg-white border border-stone-200 flex items-center justify-center text-[#2b1206] hover:shadow-md transition">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {adverts.map((ad, i) => (
              <button
                key={ad.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`Show advert ${i + 1}`}
                aria-current={i === shown ? 'true' : undefined}
                className={`h-2 rounded-full transition-all ${i === shown ? 'w-6 bg-[#2b1206]' : 'w-2 bg-stone-300 hover:bg-stone-400'}`}
              />
            ))}
          </div>
          <button type="button" onClick={() => go(shown + 1)} aria-label="Next advert" className="w-8 h-8 rounded-full bg-white border border-stone-200 flex items-center justify-center text-[#2b1206] hover:shadow-md transition">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
      <AdvertiseLink service={service} price={data?.advertise?.price_per_week_rwf} />
    </section>
  );
}

/** "Advertise here": anyone can pay to take a turn in this hero (the server's weekly price). */
function AdvertiseLink({ service, price }) {
  return (
    <p className="mt-2 text-center">
      <Link
        to={`/advertise?service=${encodeURIComponent(service)}`}
        data-testid={`advertise-link-${service}`}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#b5652b] hover:underline"
      >
        <Megaphone className="w-3.5 h-3.5" />
        <span>Advertise here</span>
        {price ? <span className="text-stone-500 font-semibold">{`· ${formatRwf(price)} a week`}</span> : null}
      </Link>
    </p>
  );
}

/** One advert: the picture, then its title and description under it. */
function AdvertBody({ ad, active, eager }) {
  const inner = (
    <>
      <div className="relative h-[170px] sm:h-[240px] lg:h-[280px] bg-[#2b1206]">
        <img
          src={ad.image_url}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="px-5 py-4 sm:px-6">
        <p className="font-extrabold text-base sm:text-lg text-[#2b1206] leading-snug">{ad.title}</p>
        {ad.text && <p className="mt-1 text-sm text-stone-600 leading-relaxed">{ad.text}</p>}
      </div>
    </>
  );
  const tab = active ? 0 : -1;
  if (!ad.link) return <div>{inner}</div>;
  if (/^https:\/\//i.test(ad.link)) {
    return <a href={ad.link} target="_blank" rel="noopener noreferrer" tabIndex={tab} className="block">{inner}</a>;
  }
  return <Link to={ad.link} tabIndex={tab} className="block">{inner}</Link>;
}
