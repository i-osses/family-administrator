"use client";

import React, { useState } from "react";
import { Home, Loader2, Plus } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { useToast } from "@/components/ui/ToastProvider";
import { DEFAULT_BANNER_URL } from "@/lib/constants";

export function NoFamilyState() {
  const { t } = useLanguage();
  const { createFamily } = useFamily();
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await createFamily(name);
      setName("");
      showToast(t.family.familyCreatedToast, "success");
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : t.errors.generic,
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-6 sm:py-10">
      <div className="surface-elevated overflow-hidden rounded-3xl">
        <div className="relative h-36 w-full bg-[#EAE4DB]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={DEFAULT_BANNER_URL}
            alt={t.overview.noFamilyTitle}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/65 via-[#1A1816]/15 to-transparent" />
          <div className="absolute bottom-3.5 left-5 flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-[#245340] shadow-md backdrop-blur-sm">
            <Home className="h-5 w-5" />
          </div>
        </div>

        <div className="p-6 sm:p-7">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1A1816]">
            {t.overview.noFamilyTitle}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#524D47]">
            {t.overview.noFamilySubtitle}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div>
              <label
                htmlFor="onboarding-family-name"
                className="mb-1 block text-xs font-semibold text-[#524D47]"
              >
                {t.family.familyNameLabel}
              </label>
              <input
                id="onboarding-family-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.overview.familyNamePlaceholder}
                className="input-base"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="btn-primary w-full py-2.5"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.common.creating}</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>{t.overview.createFirstFamily}</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
