"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Language } from "@/types/database";
import { dictionaries, type Dictionary } from "./dictionaries";
import {
  extendedDictionaries,
  type ExtendedDictionary,
} from "./vaultDictionaries";

const STORAGE_KEY = "family_admin_language";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: Dictionary;
  tv: ExtendedDictionary;
  locale: string;
  formatCurrency: (amount: number) => string;
  formatDate: (
    dateInput: string | Date,
    options?: Intl.DateTimeFormatOptions
  ) => string;
  formatTime: (dateInput: string | Date) => string;
  translateBudgetCategory: (category: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(
  undefined
);

function parseDateSafe(input: string | Date): Date {
  if (input instanceof Date) return input;
  // Handle YYYY-MM-DD dates in local timezone without UTC shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const [year, month, day] = input.split("-").map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(input);
}

export function LanguageProvider({
  children,
  initialLanguage = "en",
}: {
  children: React.ReactNode;
  initialLanguage?: Language;
}) {
  void initialLanguage;
  const [language] = useState<Language>("en");

  useEffect(() => {
    document.documentElement.lang = "en";
    try {
      window.localStorage.setItem(STORAGE_KEY, "en");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setLanguage = useCallback((nextLang: Language) => {
    void nextLang;
  }, []);

  const toggleLanguage = useCallback(() => {
    // Language switcher intentionally disabled for now
  }, []);

  const locale = "en-US";
  const t = dictionaries[language];
  const tv = extendedDictionaries[language];

  const formatCurrency = useCallback(
    (amount: number) =>
      new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount),
    [locale]
  );

  const formatDate = useCallback(
    (
      dateInput: string | Date,
      options: Intl.DateTimeFormatOptions = {
        month: "short",
        day: "numeric",
        year: "numeric",
      }
    ) => {
      const date = parseDateSafe(dateInput);
      if (Number.isNaN(date.getTime())) return "";
      return new Intl.DateTimeFormat(locale, options).format(date);
    },
    [locale]
  );

  const formatTime = useCallback(
    (dateInput: string | Date) => {
      const date = parseDateSafe(dateInput);
      if (Number.isNaN(date.getTime())) return "";
      return new Intl.DateTimeFormat(locale, {
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
    },
    [locale]
  );

  const translateBudgetCategory = useCallback(
    (category: string) => {
      const normalized = category.toLowerCase();
      return t.budget.categories[normalized] ?? category;
    },
    [t]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      t,
      tv,
      locale,
      formatCurrency,
      formatDate,
      formatTime,
      translateBudgetCategory,
    }),
    [
      language,
      setLanguage,
      toggleLanguage,
      t,
      tv,
      locale,
      formatCurrency,
      formatDate,
      formatTime,
      translateBudgetCategory,
    ]
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}
