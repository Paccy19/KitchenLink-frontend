import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Leaf } from 'lucide-react';
import SearchBar from './SearchBar';
import useParallax from '../../hooks/useParallax';

/**
 * Homepage hero, warm and quiet: a serif headline on cream, the search, two
 * actions, and the chef photo in an arch that drifts slowly as you scroll.
 * The small facts under the headline come from the live feed (no made-up numbers).
 *
 * Photo: Emediong Umoh on Unsplash (Unsplash License), self-hosted in public/images/home.
 */
export default function HomeHero({ query, onQueryChange, onSubmit, kitchens = 0, dishes = 0 }) {
  const photo = useParallax(0.08);
  const plate = useParallax(-0.14);
  return (
    <section aria-label="Welcome" className="relative overflow-hidden rounded-[2.25rem] bg-[#f6ecdf] border border-[#ecdcc8]">
      <div aria-hidden="true" className="absolute -left-24 -top-24 w-80 h-80 rounded-full bg-[radial-gradient(circle,rgba(232,133,50,0.22),transparent_65%)]" />
      <div className="relative grid md:grid-cols-[1.05fr_1fr] items-center gap-6 px-5 sm:px-10 lg:px-14 py-6 md:py-14">
        <div className="kl-rise min-w-0">
          <h1 className="font-display text-[32px] leading-[1.05] sm:text-6xl lg:text-[68px] text-[#2b1206]">
            Hungry?
            <br />
            <span className="italic text-[#b5652b] kl-swash">Get food near you</span>
          </h1>
          <SearchBar
            variant="hero"
            inputId="hero-search"
            value={query}
            onChange={onQueryChange}
            onSubmit={onSubmit}
            placeholder="What do you want to eat?"
            className="mt-4 w-full max-w-lg"
          />
        </div>

        {/* The picture only where there is room for it (not on phones: food first). */}
        <div className="relative min-w-0 hidden md:block h-[480px]">
          <div ref={photo} className="absolute inset-x-6 sm:inset-x-10 md:inset-x-4 top-0 bottom-0 will-change-transform">
            <div className="h-full rounded-t-[999px] rounded-b-[2.5rem] overflow-hidden bg-[#2b1206] shadow-[0_40px_80px_-40px_rgba(43,18,6,0.6)]">
              <picture>
                <source media="(min-width: 768px)" srcSet="/images/home/hero-chef.jpg" />
                <img src="/images/home/hero-chef-sm.jpg" alt="A smiling chef preparing desserts" fetchpriority="high" decoding="async" className="w-full h-full object-cover object-[55%_25%]" />
              </picture>
            </div>
          </div>
          <div ref={plate} className="absolute -left-2 sm:left-0 bottom-8 w-28 h-28 sm:w-36 sm:h-36 will-change-transform">
            <img src="/images/home/food/spread.jpg" alt="" className="w-full h-full object-cover rounded-full border-[6px] border-[#f6ecdf] shadow-xl kl-spin-slow" />
          </div>
          <div className="absolute right-0 sm:right-2 top-10 kl-float">
            <Badge icon={Leaf} title="Fresh daily" text="Cooked to order" />
          </div>

        </div>
      </div>
    </section>
  );
}

function Badge({ icon: Icon, title, text }) {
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
