import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createTranslator } from './domTranslator';
import { phrases, patterns } from './rw';

/**
 * The person's language: English (the website as written) or Kinyarwanda.
 * Chosen with the switch in the header, remembered on this device.
 * In Kinyarwanda the page's words are translated on screen from `rw.js`.
 * `t('English')` gives the Kinyarwanda for text built in code (a toast, a
 * confirm box) that never sits on the page as plain text.
 */
const KEY = 'kl_language';
const LanguageContext = createContext({ language: 'en', setLanguage: () => {}, t: (s) => s });

const missing = new Set();

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      return localStorage.getItem(KEY) === 'rw' ? 'rw' : 'en';
    } catch {
      return 'en';
    }
  });
  const translator = useRef(null);
  if (!translator.current) {
    translator.current = createTranslator({
      phrases,
      patterns,
      // In development, `window.__klMissing()` lists the English still without Kinyarwanda.
      onMissing: import.meta.env.DEV ? (text) => text.length < 300 && missing.add(text) : null,
    });
    if (import.meta.env.DEV && typeof window !== 'undefined') window.__klMissing = () => [...missing];
  }

  useEffect(() => {
    document.documentElement.lang = language === 'rw' ? 'rw' : 'en';
    if (language !== 'rw') return undefined;
    translator.current.start(document.body);
    return () => translator.current.stop(document.body);
  }, [language]);

  const setLanguage = useCallback((next) => {
    const value = next === 'rw' ? 'rw' : 'en';
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* private mode: this visit only */
    }
    setLanguageState(value);
  }, []);

  const t = useCallback((text) => (language === 'rw' ? translator.current.translate(String(text)) ?? text : text), [language]);
  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);

/** English / Kinyarwanda switch. */
export function LanguageSwitch({ className = '', compact = false }) {
  const { language, setLanguage } = useLanguage();
  return (
    <div role="group" aria-label="Language" data-no-translate className={`inline-flex rounded-full border border-[#ebd7c5] bg-[#faf6f2] p-0.5 text-xs font-bold ${className}`}>
      {[
        ['en', compact ? 'EN' : 'English'],
        ['rw', compact ? 'RW' : 'Kinyarwanda'],
      ].map(([code, label]) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          onClick={() => setLanguage(code)}
          className={`px-2.5 py-1.5 rounded-full transition ${language === code ? 'bg-[#2b1206] text-white' : 'text-[#542813] hover:bg-white'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
