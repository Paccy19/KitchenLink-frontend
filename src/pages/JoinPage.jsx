import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BriefcaseBusiness, Bike, CarFront, ShoppingBag, Store, Tag, Wrench } from 'lucide-react';

// "Join KitchenLink": one place where a person picks what they are signing up for.
// Each choice opens the sign-up that already exists for it; nothing new is created here.
const CHOICES = [
  {
    to: '/login',
    icon: ShoppingBag,
    title: 'Order food and shop',
    text: 'Order from kitchens, shops and stores, book rides and track your orders.',
  },
  {
    to: '/vendor-register',
    icon: Store,
    title: 'Restaurant or shop',
    text: 'Sell your food, groceries or products. Manage your menu, orders and earnings.',
  },
  {
    to: '/vendor-register?service=shop',
    icon: Tag,
    title: 'Shop on the Marketplace',
    text: 'Sell clothes, phones, beauty or home products in the Marketplace. No kitchen needed.',
  },
  {
    to: '/driver-register',
    icon: Bike,
    title: 'Delivery worker',
    text: 'Deliver orders from kitchens and shops near you and get paid for each trip.',
  },
  {
    to: '/taxi/drive',
    icon: CarFront,
    title: 'Taxi driver',
    text: 'Drive people or help them move with your car, rifani, pickup or truck.',
  },
  {
    to: '/neighbour/join',
    icon: Wrench,
    title: 'My Neighbour',
    text: 'Offer a service like plumbing, repairs or tailoring, or find someone who can help you. No phone needed.',
  },
  {
    to: '/host-dashboard',
    icon: BriefcaseBusiness,
    title: 'Host',
    text: 'Bring customers or events to restaurants and shops and earn a share of what they spend.',
  },
];

export default function JoinPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-10 sm:py-14">
      <h1 className="text-3xl font-black text-[#1c120b] text-center">Join KitchenLink</h1>
      <p className="mt-2 text-sm text-stone-600 text-center">What would you like to sign up for?</p>
      <p className="mt-1 text-xs text-stone-500 text-center">You can use one phone number for all of them.</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2">
        {CHOICES.map(({ to, icon: Icon, title, text }) => (
          <li key={to}>
            <Link
              to={to}
              className="group h-full flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm hover:border-[#f28c18] hover:shadow-md transition"
            >
              <span className="shrink-0 w-11 h-11 rounded-xl bg-[#fff3e4] text-[#542813] flex items-center justify-center">
                <Icon className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 font-extrabold text-[#1c120b]">
                  {title}
                  <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-[#542813]" />
                </span>
                <span className="mt-1 block text-xs text-stone-600">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-center text-xs text-stone-500">
        Already have an account?{' '}
        <Link to="/login" className="font-bold text-[#542813] underline underline-offset-2">Sign in</Link>
      </p>
    </main>
  );
}
