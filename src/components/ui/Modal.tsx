"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useVisualViewport } from "@/hooks/useVisualViewport";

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
  const { t } = useLanguage();
  const { height: viewportHeight, offsetTop, isMobile } =
    useVisualViewport(open);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;

    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const mobileViewportStyle: React.CSSProperties | undefined =
    isMobile && viewportHeight
      ? {
          height: `${viewportHeight}px`,
          top: `${offsetTop}px`,
          bottom: "auto",
        }
      : undefined;

  const mobilePanelStyle: React.CSSProperties | undefined =
    isMobile && viewportHeight
      ? { height: `${viewportHeight}px` }
      : undefined;

  return (
    <div
      style={mobileViewportStyle}
      className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden overscroll-none bg-[#FAF8F5] p-0 sm:inset-0 sm:h-auto sm:items-center sm:justify-center sm:bg-[#18241E]/55 sm:p-4 sm:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={mobilePanelStyle}
        className={`box-border flex h-full w-full max-w-full flex-col overflow-hidden bg-[#FAF8F5] ${maxWidthClass} sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl sm:border sm:border-[#E7E1D8] sm:bg-white sm:shadow-2xl`}
      >
        {/* Sticky Single-Row Header: Cancel left + Title centered on mobile; Title left + X right on desktop */}
        <div className="relative flex h-12 shrink-0 items-center justify-between border-b border-black/[0.08] bg-[#FAF8F5] px-3 sm:h-auto sm:border-[#EFEAE2] sm:bg-white sm:px-5 sm:py-3.5">
          {/* Mobile Cancel button (left) */}
          <button
            type="button"
            onClick={onClose}
            className="z-10 inline-flex shrink-0 items-center rounded-lg px-2 py-1.5 text-sm font-semibold text-[#2C4C3B] transition hover:bg-black/[0.04] sm:hidden cursor-pointer"
          >
            {t.common.cancel}
          </button>

          {/* Centered Title on mobile, left-aligned on desktop */}
          <div className="pointer-events-none absolute inset-x-20 flex flex-col items-center justify-center text-center sm:pointer-events-auto sm:static sm:inset-auto sm:min-w-0 sm:flex-1 sm:items-start sm:text-left">
            <h2
              id="modal-title"
              className="max-w-full truncate font-display text-[15px] font-bold tracking-tight text-[#1A1816] sm:text-lg"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="hidden truncate text-xs text-[#6B655E] sm:mt-0.5 sm:block">
                {subtitle}
              </p>
            )}
          </div>

          {/* Desktop Close button (right) */}
          <button
            type="button"
            onClick={onClose}
            className="hidden shrink-0 rounded-lg p-1.5 text-[#78716C] transition hover:bg-[#F3EFE9] hover:text-[#1A1816] sm:inline-flex cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>

          {/* Right visual balance spacer on mobile */}
          <span className="w-12 shrink-0 sm:hidden" aria-hidden="true" />
        </div>

        {/* Top-Anchored Scrollable Body (fits strictly above iOS keyboard) */}
        <div className="min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)] sm:px-5 sm:pt-4 sm:pb-4">
          {children}
        </div>
      </div>
    </div>
  );
}
