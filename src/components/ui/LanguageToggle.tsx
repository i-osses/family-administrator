"use client";

/**
 * Language toggle is intentionally hidden while the app is stabilized in
 * clean English. Keeping the component export preserves all callers cleanly.
 */
export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  void compact;
  return null;
}
