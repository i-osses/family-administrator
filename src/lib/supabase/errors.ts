export interface ParsedSupabaseError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

/**
 * Extracts the real Supabase PostgrestError / AuthError message even when the
 * thrown value is a plain object (not `instanceof Error`), avoiding generic
 * fallback alerts.
 */
export function extractSupabaseError(
  err: unknown,
  fallback = "An unexpected error occurred."
): ParsedSupabaseError {
  if (err && typeof err === "object") {
    const rec = err as {
      message?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
      error_description?: unknown;
    };
    const rawMsg =
      typeof rec.message === "string" && rec.message.trim().length > 0
        ? rec.message.trim()
        : typeof rec.error_description === "string" &&
            rec.error_description.trim().length > 0
          ? rec.error_description.trim()
          : null;
    const code = typeof rec.code === "string" ? rec.code : undefined;
    const details =
      typeof rec.details === "string" && rec.details.trim().length > 0
        ? rec.details.trim()
        : undefined;
    const hint =
      typeof rec.hint === "string" && rec.hint.trim().length > 0
        ? rec.hint.trim()
        : undefined;

    if (rawMsg) {
      return { message: rawMsg, code, details, hint };
    }
  }

  if (err instanceof Error && err.message.trim().length > 0) {
    return { message: err.message.trim() };
  }

  if (typeof err === "string" && err.trim().length > 0) {
    return { message: err.trim() };
  }

  return { message: fallback };
}

export function isMissingColumnError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    Boolean(
      err.message &&
        /column .* does not exist|could not find .* column/i.test(err.message)
    )
  );
}

export function isCheckConstraintError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  return (
    err.code === "23514" ||
    Boolean(err.message && /violates check constraint/i.test(err.message))
  );
}
