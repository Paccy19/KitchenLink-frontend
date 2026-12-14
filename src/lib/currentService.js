import { useSyncExternalStore } from 'react';

/**
 * Which service a page belongs to when its address doesn't say (a store page
 * is a grocery shop's or a kitchen's): the page tells, the footer listens.
 */
let current = null;
const listeners = new Set();

export const setPageService = (service) => {
  if (current === service) return;
  current = service;
  listeners.forEach((listener) => listener());
};

export const usePageService = () => useSyncExternalStore(
  (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  () => current,
);
