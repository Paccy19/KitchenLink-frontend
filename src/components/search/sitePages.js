/**
 * The site's own pages, so the search also finds places to go ("my orders",
 * "drive", "rent a car"). `service` says which service's search shows a page;
 * every page shows in the whole-site search.
 */
export const SITE_PAGES = [
  { title: 'Kitchens', subtitle: 'Every kitchen and restaurant', link: '/vendors', service: 'food', words: 'restaurants food eat cafe bakery bar coffee juice' },
  { title: 'Kitchens on the map', subtitle: 'Kitchens near you', link: '/vendors?view=map', service: 'food', words: 'map near nearby' },
  { title: 'Food', subtitle: 'Meals from kitchens, restaurants and home cooks', link: '/?service=food', service: 'food', words: 'meals dishes eat order home cooks' },
  { title: 'Special deliveries', subtitle: 'Big-event delivery you asked for', link: '/special-deliveries', service: 'food', words: 'event catering big events party wedding' },
  { title: 'Groceries', subtitle: 'Grocery shops near you', link: '/groceries', service: 'grocery', words: 'grocery shop supermarket market vegetables fruit milk' },
  { title: 'Marketplace', subtitle: 'Products from shops and kitchen stores', link: '/marketplace', service: 'marketplace', words: 'shop shops products buy electronics clothes phones store' },
  { title: 'Taxi', subtitle: 'A taxi, a shared ride or a vehicle to move your things', link: '/taxi', service: 'taxi', words: 'cab car transport' },
  { title: 'Get a taxi', subtitle: 'A car just for you', link: '/taxi?service=taxi', service: 'taxi', words: 'cab car hire driver' },
  { title: 'Share a ride', subtitle: 'A seat on a ride going your way', link: '/taxi?service=ride', service: 'taxi', words: 'ride seat carpool travel trip' },
  { title: 'Move in or out', subtitle: 'A rifani, pickup or truck for your things', link: '/taxi?service=move', service: 'taxi', words: 'move moving truck pickup rifani furniture house' },
  { title: 'My rides', subtitle: 'Your taxi bookings', link: '/taxi/bookings', service: 'taxi', words: 'bookings trips rides' },
  { title: 'Drive with KitchenLink', subtitle: 'Post rides or drive a taxi', link: '/taxi/drive', service: 'taxi', words: 'driver drive earn work job' },
  { title: 'Rent a car', subtitle: 'Cars for rent near you', link: '/neighbour/services?cat=car_rental', service: 'services', words: 'car rental hire vehicle' },
  { title: 'List a car', subtitle: 'Rent out your car', link: '/neighbour/services?tab=mine&mine=cars', service: 'services', words: 'car rental rent out vehicle owner' },
  { title: 'Nearby services', subtitle: 'Barbers, cleaners, tailors and more', link: '/neighbour/services', service: 'services', words: 'services barber salon hair cleaning tailor repair plumber book' },
  { title: 'My Neighbour', subtitle: 'Chats, posts and people near you', link: '/neighbour', service: 'services', words: 'neighbour neighbor chat messages posts people community' },
  { title: 'Advertise here', subtitle: 'Show your product in a hero, RWF 3,000 a week', link: '/advertise', words: 'advertise advert advertising ads promote banner my adverts' },
  { title: 'My orders', subtitle: 'Your orders and their progress', link: '/orders', words: 'orders history receipts' },
  { title: 'Track an order', subtitle: 'Where your order is', link: '/track', words: 'track tracking delivery where' },
  { title: 'My profile', subtitle: 'Your account and settings', link: '/profile', words: 'account profile settings phone email password' },
  { title: 'Saved', subtitle: 'Kitchens and dishes you saved', link: '/profile?tab=saved', words: 'saved favourites favorites wishlist hearts' },
  { title: 'Help and support', subtitle: 'Talk to KitchenLink', link: '/support', words: 'help support contact problem complaint chat' },
  { title: 'My programmes', subtitle: 'Programmes you applied to', link: '/my-programmes', words: 'programmes programs courses classes training' },
  { title: 'Host dashboard', subtitle: 'Your host codes and earnings', link: '/host-dashboard', words: 'host partner codes referral earnings' },
  { title: 'Join KitchenLink', subtitle: 'Sell, deliver or host with us', link: '/join', words: 'join sell seller vendor deliver delivery worker register business' },
  { title: 'Sign in', subtitle: 'Customer, kitchen or delivery worker', link: '/login', words: 'login log in sign in account' },
];

/** The pages matching every word typed (service: 'all' or one service). */
export function matchPages(q, service = 'all', max = 6) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || words.join('').length < 2) return [];
  return SITE_PAGES
    .filter((page) => service === 'all' || page.service === service)
    .filter((page) => {
      const text = `${page.title} ${page.subtitle} ${page.words}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, max);
}
