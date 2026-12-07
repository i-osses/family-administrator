"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
  /** Lock mobile body overflow & touchmove for compact zero-scroll forms */
  compactLockScroll?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = "sm:max-w-lg",
  compactLockScroll = false,
}: ModalProps) {
  const { t } = useLanguage();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);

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

    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const handleViewportScroll = () => {
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
      }
    };
    vv?.addEventListener("scroll", handleViewportScroll);

    const preventTouchMove = (e: TouchEvent) => {
      if (typeof window !== "undefined" && window.innerWidth < 640) {
        e.preventDefault();
      }
    };

    const wrapperEl = wrapperRef.current;
    const headerEl = headerRef.current;

    if (compactLockScroll && wrapperEl) {
      wrapperEl.addEventListener("touchmove", preventTouchMove, {
        passive: false,
      });
    } else if (headerEl) {
      headerEl.addEventListener("touchmove", preventTouchMove, {
        passive: false,
      });
    }

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      vv?.removeEventListener("scroll", handleViewportScroll);
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      if (compactLockScroll && wrapperEl) {
        wrapperEl.removeEventListener("touchmove", preventTouchMove);
      } else if (headerEl) {
        headerEl.removeEventListener("touchmove", preventTouchMove);
      }
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open, onClose, compactLockScroll]);

  if (!open) return null;

  const handleFocusCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = window.setTimeout(() => {
          window.scrollTo(0, 0);
          focusTimerRef.current = null;
        }, 60);
      }
    }
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      if (typeof window !== "undefined") {
        window.scrollTo(0, 0);
      }
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="fixed inset-0 z-50 flex w-full flex-col overflow-hidden overscroll-none bg-[#FAF8F5] p-0 sm:items-center sm:justify-center sm:bg-[#18241E]/55 sm:p-4 sm:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`box-border flex h-full w-full max-w-full flex-col overflow-hidden bg-[#FAF8F5] ${maxWidthClass} sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl sm:border sm:border-[#E7E1D8] sm:bg-white sm:shadow-2xl`}
      >
        {/* Static Sticky Single-Row Header: Cancel left + Title centered on mobile; Title left + X right on desktop */}
        <div
          ref={headerRef}
          className="relative flex h-12 shrink-0 items-center justify-between border-b border-black/[0.08] bg-[#FAF8F5] px-3 sm:h-auto sm:border-[#EFEAE2] sm:bg-white sm:px-5 sm:py-3.5"
        >
          {/* Mobile Cancel button (left) */}
          <button
            type="button"
            onClick={onClose}
            className="z-10 inline-flex shrink-0 items-center rounded-lg px-2 py-1.5 text-sm font-semibold text-[#2C4C3B] sm:hidden cursor-pointer"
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
            className="hidden shrink-0 rounded-lg p-1.5 text-[#78716C] hover:bg-[#F3EFE9] hover:text-[#1A1816] sm:inline-flex cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>

          {/* Right visual balance spacer on mobile */}
          <span className="w-12 shrink-0 sm:hidden" aria-hidden="true" />
        </div>

        {/* Top-Anchored Body: overflow-hidden on compact zero-scroll mobile forms */}
        <div
          className={`min-h-0 min-w-0 max-w-full flex-1 overflow-x-hidden overscroll-contain px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+16px)] sm:overflow-y-auto sm:px-5 sm:pt-4 sm:pb-4 ${
            compactLockScroll ? "overflow-hidden" : "overflow-y-auto"
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
