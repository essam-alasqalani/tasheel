import { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';

interface HelpTipProps {
  title?: string;
  text: string;
}

export function HelpTip({ title, text }: HelpTipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={text}
        aria-label={title || 'توضيح'}
        className="w-5 h-5 rounded-full bg-slate-800 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 border border-slate-700 hover:border-amber-500/40 inline-flex items-center justify-center transition shrink-0"
      >
        <HelpCircle className="w-3 h-3" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute z-50 top-7 right-0 w-64 sm:w-72 p-3 rounded-xl bg-slate-900 border border-amber-500/40 shadow-2xl text-right space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-amber-300">
                {title || 'توضيح سريع'}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-200 leading-relaxed font-normal">{text}</p>
          </div>
        </>
      )}
    </span>
  );
}
