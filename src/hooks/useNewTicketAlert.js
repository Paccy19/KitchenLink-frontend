import { useEffect, useRef } from 'react';
import { playTicketSound } from '../utils/ticketSound';

// Stages where a ticket ARRIVES for someone (not their own next step, like
// "Mark ready" right after they accepted it).
const ARRIVING = { new: 'accept', ready: 'pick_up', picked_up: 'serve', declined: 'reopen' };
const TITLE_BADGE = /^\(\d+\) /;

/**
 * Dashboard-wide: a chime when a ticket arrives that this person has to act
 * on, and "(3) …" in the tab title while tickets wait for them. The first
 * load doesn't chime (those tickets were already there).
 */
export default function useNewTicketAlert(queue) {
  const seen = useRef(null);
  const needsAction = queue?.counts?.needsAction ?? 0;

  useEffect(() => {
    if (!queue) return;
    const arriving = Object.values(queue.groups)
      .flat()
      .filter((ticket) => ARRIVING[ticket.status] && ticket.actions.includes(ARRIVING[ticket.status]))
      .map((ticket) => `${ticket.id}:${ticket.status}`);
    if (seen.current === null) {
      seen.current = new Set(arriving);
      return;
    }
    const fresh = arriving.some((key) => !seen.current.has(key));
    seen.current = new Set(arriving);
    if (fresh) playTicketSound();
  }, [queue]);

  useEffect(() => {
    const base = document.title.replace(TITLE_BADGE, '');
    document.title = needsAction > 0 ? `(${needsAction}) ${base}` : base;
  }, [needsAction]);

  useEffect(() => () => {
    document.title = document.title.replace(TITLE_BADGE, '');
  }, []);
}
