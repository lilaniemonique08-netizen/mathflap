import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Heart, MessageCircle, X } from 'lucide-react';

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FB_PAGE_URL = 'https://www.facebook.com/deac12';
const GCASH_NUMBER = '09060061602';

export const SupportModal: React.FC<SupportModalProps> = ({ isOpen, onClose }) => {
  const [copiedGcash, setCopiedGcash] = useState(false);
  const [copiedFb, setCopiedFb] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCopiedGcash(false);
    setCopiedFb(false);

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const copyText = async (text: string, target: 'gcash' | 'fb') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'gcash') {
        setCopiedGcash(true);
        window.setTimeout(() => setCopiedGcash(false), 2000);
      } else {
        setCopiedFb(true);
        window.setTimeout(() => setCopiedFb(false), 2000);
      }
    } catch {
      // Clipboard API unavailable; text remains visible for manual copy
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Heart className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2
                id="support-title"
                className="font-display text-xl font-bold text-white whitespace-nowrap"
              >
                Feedback &amp; Support
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Created by Engr. Caed Mark
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback and support dialog"
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-6">
          {/* Feedback Section */}
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Send Feedback
            </h3>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed">
              Found a bug or have an idea for new math modes? Message Engr. Caed Mark directly on Facebook.
            </p>

            <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
              <a
                href={FB_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm rounded-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Message on Facebook
                <ExternalLink className="w-3.5 h-3.5" />
              </a>

              <button
                type="button"
                onClick={() => void copyText(FB_PAGE_URL, 'fb')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap"
              >
                {copiedFb ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Link
                  </>
                )}
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-400 select-all break-all">
              {FB_PAGE_URL}
            </p>
          </div>

          {/* Support / GCash Section */}
          <div className="pt-5 border-t border-slate-800">
            <h3 className="font-display text-base font-semibold text-white">
              Support Continuous Development
            </h3>
            <p className="mt-1 text-sm text-slate-300 leading-relaxed">
              If you enjoy playing Math Flap, you can support Engr. Caed Mark&apos;s ongoing updates by sending any amount via GCash.
            </p>

            <div className="mt-3.5 flex items-center justify-between gap-3 py-2.5 px-3.5 bg-slate-950 rounded-lg">
              <div className="min-w-0">
                <div className="text-xs text-slate-400 font-medium">
                  GCash Number
                </div>
                <div className="font-math text-lg font-extrabold text-amber-400 tracking-wide select-all tabular-nums">
                  {GCASH_NUMBER}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void copyText(GCASH_NUMBER, 'gcash')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedGcash ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Number
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
