import React from 'react';
import { Leaf } from 'lucide-react';
import SearchBar from './SearchBar';
import ServiceHero from './ServiceHero';

/**
 * FOOD's hero: "Hungry? Get food near you", the search, and the chef photo
 * in an arch (the same banner Groceries and Taxi open with, each its own).
 *
 * Photo: Emediong Umoh on Unsplash (Unsplash License), self-hosted in public/images/home.
 */
export default function HomeHero({ query, onQueryChange, onSubmit }) {
  return (
    <ServiceHero
      label="Welcome"
      service="food"
      question="Hungry?"
      answer="Get food near you"
      photo="/images/home/hero-chef.jpg"
      photoSmall="/images/home/hero-chef-sm.jpg"
      photoAlt="A smiling chef preparing desserts"
      round="/images/home/food/spread.jpg"
      badge={{ icon: Leaf, title: 'Fresh daily', text: 'Cooked to order' }}
    >
      <SearchBar
        variant="hero"
        inputId="hero-search"
        value={query}
        onChange={onQueryChange}
        onSubmit={onSubmit}
        placeholder="What do you want to eat?"
        className="w-full"
        liveService="food"
      />
    </ServiceHero>
  );
}
