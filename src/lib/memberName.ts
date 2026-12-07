const IGNORED_FAMILY_WORDS = new Set([
  "the",
  "family",
  "familia",
  "los",
  "las",
  "del",
  "de",
  "my",
  "mi",
  "our",
  "nuestra",
  "home",
  "house",
  "casa",
  "hub",
]);

function capitalizeWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function stripFamilySurnameSuffix(
  rawToken: string,
  familyName?: string | null,
  extraSurnames?: string[]
): string {
  let candidate = rawToken;
  if (candidate.length <= 4) return candidate;

  // CamelCase split (e.g. "jenniferRosenberg" -> "jennifer")
  const camelMatch = candidate.match(/^([a-z\u00C0-\u024F]{2,})[A-Z\u00C0-\u00DE]/);
  if (camelMatch && camelMatch[1]) {
    candidate = camelMatch[1];
  }

  const lowerCand = candidate.toLowerCase();
  const surnameTokens = new Set<string>();

  if (familyName) {
    for (const tok of familyName
      .toLowerCase()
      .split(/[^a-z\u00C0-\u024F]+/)) {
      if (tok.length >= 3 && !IGNORED_FAMILY_WORDS.has(tok)) {
        surnameTokens.add(tok);
      }
    }
  }

  if (extraSurnames) {
    for (const s of extraSurnames) {
      const tok = s.toLowerCase().trim();
      if (tok.length >= 3 && !IGNORED_FAMILY_WORDS.has(tok)) {
        surnameTokens.add(tok);
      }
    }
  }

  // Sort longer surname tokens first so we strip full surname matches cleanly
  const orderedTokens = Array.from(surnameTokens).sort(
    (a, b) => b.length - a.length
  );

  for (const token of orderedTokens) {
    const idx = lowerCand.indexOf(token);
    if (idx >= 2) {
      return candidate.slice(0, idx);
    }
  }

  return candidate;
}

/**
 * Extracts a clean human first name for member switcher pills and headings,
 * preferring multi-word profiles.full_name and cleanly stripping digits,
 * separators, and concatenated family surnames from single-token handles
 * (e.g. "jenniferrosenberg2407" -> "Jennifer", "emilia.osses.rosenberg" -> "Emilia").
 */
export function extractMemberFirstName(
  fullName?: string | null,
  email?: string | null,
  familyName?: string | null,
  fallback = "Member",
  extraSurnames?: string[]
): string {
  const trimmedName = (fullName ?? "").trim();

  // 1. Real multi-word display name (e.g. "Jennifer Rosenberg" -> "Jennifer")
  if (trimmedName && !trimmedName.includes("@")) {
    const words = trimmedName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const cleanFirst = words[0].replace(/[^a-zA-Z\u00C0-\u024F'-]/g, "");
      if (cleanFirst.length >= 2) return capitalizeWord(cleanFirst);
    }

    // Single-word handle stored in full_name (e.g. "jenniferrosenberg2407" or "emilia.osses")
    const firstWord = words[0] ?? "";
    const sepToken =
      firstWord
        .split(/[._\-+]+/)
        .map((tok) => tok.replace(/\d+$/g, "").trim())
        .find((tok) => tok.length >= 2) ?? firstWord.replace(/\d+$/g, "");

    const stripped = stripFamilySurnameSuffix(
      sepToken,
      familyName,
      extraSurnames
    ).replace(/[^a-zA-Z\u00C0-\u024F]/g, "");

    if (stripped.length >= 2) {
      return capitalizeWord(stripped);
    }
  }

  // 2. Clean email local-part fallback
  const rawEmail = (email ?? "").trim();
  const localPart = rawEmail.includes("@") ? rawEmail.split("@")[0] : rawEmail;
  if (!localPart) return fallback;

  const sepToken =
    localPart
      .split(/[._\-+]+/)
      .map((tok) => tok.replace(/\d+$/g, "").trim())
      .find((tok) => tok.length >= 2) ?? localPart.replace(/\d+$/g, "");

  const stripped = stripFamilySurnameSuffix(
    sepToken,
    familyName,
    extraSurnames
  ).replace(/[^a-zA-Z\u00C0-\u024F]/g, "");

  return stripped ? capitalizeWord(stripped) : fallback;
}

/**
 * Collects candidate surname tokens from household members' multi-word full names
 * and separator-delimited email prefixes (e.g. "emilia.osses.rosenberg" -> ["osses", "rosenberg"])
 * so concatenated single-word handles like "jenniferrosenberg2407" cleanly strip to "Jennifer".
 */
export function collectHouseholdSurnames(
  members: Array<{
    profile?: { full_name?: string | null; email?: string | null } | null;
  }>
): string[] {
  const tokens = new Set<string>();

  for (const m of members) {
    const fullName = (m.profile?.full_name ?? "").trim();
    if (fullName && !fullName.includes("@")) {
      const words = fullName.split(/\s+/).filter(Boolean);
      for (let i = 1; i < words.length; i++) {
        const clean = words[i].replace(/[^a-zA-Z\u00C0-\u024F]/g, "").toLowerCase();
        if (clean.length >= 3 && !IGNORED_FAMILY_WORDS.has(clean)) {
          tokens.add(clean);
        }
      }
    }

    const email = (m.profile?.email ?? "").trim();
    const localPart = email.includes("@") ? email.split("@")[0] : "";
    if (localPart) {
      const parts = localPart
        .split(/[._\-+]+/)
        .map((p) => p.replace(/[^a-zA-Z\u00C0-\u024F]/g, "").toLowerCase())
        .filter((p) => p.length >= 3 && !IGNORED_FAMILY_WORDS.has(p));
      // Tokens after the first part in a dotted email are very often surnames
      for (let i = 1; i < parts.length; i++) {
        tokens.add(parts[i]);
      }
    }
  }

  return Array.from(tokens);
}

