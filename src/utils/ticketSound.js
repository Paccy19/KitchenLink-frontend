/**
 * The short chime when a new ticket arrives for this person, and its mute
 * switch (remembered on this device). Played with Web Audio, so there is no
 * sound file to load. Browsers only allow sound after the person has touched
 * the page once; until then the chime is skipped (the tab title still shows it).
 */
const MUTE_KEY = 'kl_team_queue_muted';
const listeners = new Set();
let context = null;

export function isTicketSoundMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTicketSoundMuted(muted) {
  try {
    if (muted) localStorage.setItem(MUTE_KEY, '1');
    else localStorage.removeItem(MUTE_KEY);
  } catch {
    /* private mode or storage full: the choice lasts until the page closes */
  }
  listeners.forEach((listener) => listener(Boolean(muted)));
}

/** Calls `listener(muted)` whenever the switch changes; returns the unsubscribe. */
export function onTicketSoundMutedChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Two quick rising tones. Never throws. */
export function playTicketSound() {
  if (isTicketSoundMuted() || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    context = context || new AudioCtx();
    if (context.state === 'suspended') context.resume().catch(() => null);
    [[880, 0], [1175, 0.16]].forEach(([frequency, delay]) => {
      const start = context.currentTime + delay;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + 0.32);
    });
  } catch {
    /* no audio on this device */
  }
}
