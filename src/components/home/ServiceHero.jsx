import React from 'react';
import useParallax from '../../hooks/useParallax';
import HeroAdverts from './HeroAdverts';

/**
 * The hero banner every service opens with (Food, Groceries, Taxi): a serif
 * question and an italic answer on cream, what to do first (a search or a few
 * buttons), and a photo in an arch that drifts slowly as you scroll, with a
 * small badge (and an optional round picture) floating on it.
 *
 * Photos are self-hosted in public/images/home (`photo` and a smaller
 * `photoSmall` for narrow screens).
 *
 * With `service` (food, grocery, taxi, marketplace) the hero is also the
 * service's advert space: the question, the search and the buttons on top,
 * then the adverts (HeroAdverts: a picture with its description under it,
 * turning every 5 seconds) in place of the photo.
 */
export default function ServiceHero({
  label,
  question,
  answer,
  intro,
  children,
  photo,
  photoSmall,
  photoAlt,
  photoPosition = 'object-[55%_25%]',
  round,
  badge,
  tone = 'cream',
  service,
}) {
  const arch = useParallax(0.08);
  const plate = useParallax(-0.14);
  const tones = {
    cream: { section: 'bg-[#f6ecdf] border-[#ecdcc8]', glow: 'bg-[radial-gradient(circle,rgba(232,133,50,0.22),transparent_65%)]', ring: 'border-[#f6ecdf]' },
    green: { section: 'bg-[#eef6ee] border-[#d6e8d4]', glow: 'bg-[radial-gradient(circle,rgba(83,150,70,0.22),transparent_65%)]', ring: 'border-[#eef6ee]' },
    night: { section: 'bg-[#f1ece6] border-[#e3d9cd]', glow: 'bg-[radial-gradient(circle,rgba(242,140,24,0.25),transparent_65%)]', ring: 'border-[#f1ece6]' },
  }[tone];
  return (
    <section aria-label={label} className={`relative overflow-hidden rounded-[2.25rem] border ${tones.section}`}>
      <div aria-hidden="true" className={`absolute -left-24 -top-24 w-80 h-80 rounded-full ${tones.glow}`} />
      <div className={`relative grid ${photo && !service ? 'md:grid-cols-[1.05fr_1fr]' : ''} items-center ${service ? 'gap-4 sm:gap-5 px-4 sm:px-8 lg:px-10 py-4 sm:py-6' : 'gap-6 px-5 sm:px-10 lg:px-14 py-6 md:py-14'}`}>
        <div className="kl-rise min-w-0 relative z-10">
          {/* An advert hero leads with its search: the words stay for screen readers only. */}
          <h1 className={service ? 'sr-only' : 'font-display text-[32px] leading-[1.05] sm:text-6xl lg:text-[68px] text-[#2b1206]'}>
            {question}
            <br />
            <span className="italic text-[#b5652b] kl-swash">{answer}</span>
          </h1>
          {intro && !service && <p className="mt-3 max-w-lg text-sm sm:text-base text-stone-600">{intro}</p>}
          {children}
        </div>

        {/* The service's adverts, under the search. */}
        {service && <HeroAdverts service={service} className="min-w-0" />}

        {/* The picture only where there is room for it (not on phones: the action first). */}
        {photo && !service && <div className="relative min-w-0 hidden md:block h-[480px]">
          <div ref={arch} className="absolute inset-x-6 sm:inset-x-10 md:inset-x-4 top-0 bottom-0 will-change-transform">
            <div className="h-full rounded-t-[999px] rounded-b-[2.5rem] overflow-hidden bg-[#2b1206] shadow-[0_40px_80px_-40px_rgba(43,18,6,0.6)]">
              <picture>
                <source media="(min-width: 768px)" srcSet={photo} />
                <img src={photoSmall || photo} alt={photoAlt} fetchpriority="high" decoding="async" className={`w-full h-full object-cover ${photoPosition}`} />
              </picture>
            </div>
          </div>
          {round && (
            <div ref={plate} className="absolute -left-2 sm:left-0 bottom-8 w-28 h-28 sm:w-36 sm:h-36 will-change-transform">
              <img src={round} alt="" className={`w-full h-full object-cover rounded-full border-[6px] ${tones.ring} shadow-xl kl-spin-slow`} />
            </div>
          )}
          {badge && (
            <div className="absolute right-0 sm:right-2 top-10 kl-float">
              <HeroBadge {...badge} />
            </div>
          )}
        </div>}
      </div>
    </section>
  );
}

export function HeroBadge({ icon: Icon, title, text }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl bg-white/95 backdrop-blur px-3.5 py-2.5 shadow-lg">
      <span className="w-9 h-9 rounded-full bg-[#fbeee0] flex items-center justify-center"><Icon className="w-4.5 h-4.5 text-[#b5652b]" /></span>
      <span>
        <span className="block text-xs font-black text-[#2b1206]">{title}</span>
        <span className="block text-[11px] text-stone-500">{text}</span>
      </span>
    </div>
  );
}

/** The hero's buttons: a dark main one and light ones, all the same height. */
export function HeroActions({ children }) {
  // One line; on a narrow screen it scrolls sideways instead of wrapping.
  return <div className="mt-3 sm:mt-4 flex gap-2 sm:gap-2.5 overflow-x-auto -mx-1 px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 [&>*]:whitespace-nowrap">{children}</div>;
}

export const heroButton = {
  main: 'inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl bg-[#2b1206] text-white font-bold text-sm shadow-md hover:bg-[#3d1b0c] transition active:scale-95',
  light: 'inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 rounded-2xl bg-white border border-stone-200 text-[#2b1206] font-bold text-sm shadow-sm hover:shadow-md transition active:scale-95',
};
