import { useEffect, useRef, useState } from 'react';
import { buildUrl } from '../api/client';
import { authFetch } from '../api/authSession';

/** Window event every live message is re-broadcast as: `detail` is { type, order_ids?, at }. */
export const VENDOR_LIVE_EVENT = 'kl:vendor-live';

/**
 * The kitchen dashboard's live channel: GET /vendor/events (server-sent
 * events), read with fetch so the sign-in token travels in a header and never
 * in a URL (where it would end up in logs).
 *
 * Each event — { type: 'ticket', order_ids } or { type: 'notification' } — is
 * passed to `onEvent` and re-broadcast as a window event (VENDOR_LIVE_EVENT),
 * so any screen can refresh what it shows. Reconnects with back-off. Where
 * the server has no live channel (demo mode, older backends) `mode` becomes
 * 'polling' and screens keep refreshing on their timers.
 *
 * @param {{enabled?: boolean, onEvent?: (event: object) => void}} options
 * @returns {{connected: boolean, mode: 'connecting'|'live'|'polling', lastEventAt: string|null}}
 */
export default function useVendorRealtime({ enabled = true, onEvent } = {}) {
  const [state, setState] = useState({ connected: false, mode: 'connecting', lastEventAt: null });
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    if (!enabled) {
      setState({ connected: false, mode: 'connecting', lastEventAt: null });
      return undefined;
    }
    let stopped = false;
    let controller = null;
    let retry = 0;
    let timer = null;

    const dispatch = (block) => {
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (!data) return;
      let event;
      try {
        event = JSON.parse(data);
      } catch {
        return;
      }
      if (!event || event.type === 'hello') return;
      setState((s) => ({ ...s, lastEventAt: new Date().toISOString() }));
      window.dispatchEvent(new CustomEvent(VENDOR_LIVE_EVENT, { detail: event }));
      handler.current?.(event);
    };

    const connect = async () => {
      controller = new AbortController();
      try {
        // The kitchen's token, renewed from its cookie when it has expired.
        const response = await authFetch('vendor', buildUrl('/vendor/events'), {
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
          cache: 'no-store',
        });
        const isStream = (response.headers.get('content-type') || '').includes('text/event-stream');
        if (!response.ok || !isStream || !response.body) {
          // No live channel on this server: keep refreshing on timers instead.
          if (response.ok || [404, 405, 501].includes(response.status)) {
            setState((s) => ({ ...s, connected: false, mode: 'polling' }));
            return;
          }
          throw new Error(`Live channel answered ${response.status}`);
        }
        retry = 0;
        setState({ connected: true, mode: 'live', lastEventAt: new Date().toISOString() });
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let end = buffer.indexOf('\n\n');
          while (end >= 0) {
            dispatch(buffer.slice(0, end));
            buffer = buffer.slice(end + 2);
            end = buffer.indexOf('\n\n');
          }
        }
      } catch (error) {
        if (stopped || error?.name === 'AbortError') return;
      }
      if (stopped) return;
      // Dropped (network, server restart): try again, waiting longer each time.
      setState((s) => ({ ...s, connected: false, mode: 'connecting' }));
      retry += 1;
      timer = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(retry, 5)));
    };

    connect();
    return () => {
      stopped = true;
      controller?.abort();
      clearTimeout(timer);
    };
  }, [enabled]);

  return state;
}

/** Runs `callback(event)` for live events of these types ('ticket', 'notification'). */
export function useVendorLiveEvent(types, callback) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  }, [callback]);
  const key = [].concat(types).join(',');
  useEffect(() => {
    const wanted = new Set(key.split(','));
    const listener = (event) => {
      if (wanted.has(event.detail?.type)) saved.current?.(event.detail);
    };
    window.addEventListener(VENDOR_LIVE_EVENT, listener);
    return () => window.removeEventListener(VENDOR_LIVE_EVENT, listener);
  }, [key]);
}
