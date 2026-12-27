import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import AccountTypeChooser from './AccountTypeChooser';
import ModalPortal from './ModalPortal';

/**
 * A "Switch account" button that is easy to see: it opens the same chooser as
 * My account → My accounts (AccountTypeChooser) in a popup, so the person
 * stays where they are (the account menu, My Neighbour) until they pick one.
 */
export function SwitchAccountDialog({ onClose }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Switch account"
          className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-lg font-black text-gray-900">Switch account</h2>
              <p className="mt-1 text-xs text-stone-600">Choose an account. One you have opens; one you don't have lets you sign up with your number.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 -mr-2 rounded-xl hover:bg-stone-100 text-stone-600">
              <X className="w-5 h-5" />
            </button>
          </div>
          <AccountTypeChooser onDone={onClose} />
        </div>
      </div>
    </ModalPortal>
  );
}

/** The button itself; with onClick the caller shows SwitchAccountDialog. */
export default function SwitchAccountButton({ className = '', label = 'Switch account', onClick }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        onClick={() => (onClick ? onClick() : setOpen(true))}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#2b1206] to-[#542813] text-white text-xs font-bold shadow-md active:scale-95 transition ${className}`}
      >
        <ArrowLeftRight className="w-4 h-4 flex-shrink-0" /> <span className="truncate">{label}</span>
      </button>
      {open && <SwitchAccountDialog onClose={close} />}
    </>
  );
}
