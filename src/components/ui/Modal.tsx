"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "sm:max-w-lg",
}: ModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);

    // Lock body overflow cleanly without position:fixed (prevents iOS WebKit viewport jitter on keyboard input)
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;

    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-hidden overscroll-none bg-[#18241E]/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`box-border flex w-full max-w-full flex-col ${maxWidthClass} max-h-[85dvh] sm:max-h-[90dvh] overflow-hidden rounded-t-3xl border border-[#E7E1D8] bg-white shadow-2xl sm:rounded-2xl pb-[env(safe-area-inset-bottom)]`}
      >
        {/* Subtle Sheet Grab Handle on Mobile */}
        <div className="flex shrink-0 justify-center pt-2 pb-0.5 sm:hidden">
          <span className="h-1 w-9 rounded-full bg-[#DDD6CA]" />
        </div>

        {/* Fixed Compact Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#EFEAE2] px-4 pt-2 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3">
          <div className="min-w-0 flex-1">
            <h2
              id="modal-title"
              className="truncate font-display text-base font-bold tracking-tight text-[#1A1816] sm:text-lg"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 line-clamp-1 text-xs text-[#6B655E]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#F3EFE9] hover:text-[#1A1816] cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Keyboard-Safe Scrollable Sheet Body */}
        <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-3 pb-3 sm:px-5 sm:pt-4 sm:pb-4">
          {children}
        </div>
      </div>
    </div>
  );
}
