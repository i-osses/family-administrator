function capitalizeWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Extracts a clean human first name for member switcher pills and headings,
 * preferring profiles.full_name and gracefully cleaning raw email prefixes
 * (e.g. "emilia.osses.rosenberg" -> "Emilia", "jenniferrosenberg2407" -> "Jennifer").
 */
export function extractMemberFirstName(
  fullName?: string | null,
  email?: string | null,
  familyName?: string | null,
  fallback = "Member"
): string {
  const trimmedName = (fullName ?? "").trim();

  // 1. Prefer real display name when present and not a raw email address
  if (trimmedName && !trimmedName.includes("@")) {
    const firstWord = trimmedName.split(/\s+/)[0] ?? "";
    const cleaned = firstWord.split(/[._\-+]/)[0]?.replace(/\d+$/g, "") ?? "";
    if (cleaned.length >= 2) {
      return capitalizeWord(cleaned);
    }
    if (firstWord) return capitalizeWord(firstWord);
  }

  // 2. Clean email local-part fallback
  const rawEmail = (email ?? "").trim();
  const localPart = rawEmail.includes("@") ? rawEmail.split("@")[0] : rawEmail;
  if (!localPart) return fallback;

  // Split on common email separators first (e.g. emilia.osses.rosenberg -> emilia)
  const sepTokens = localPart
    .split(/[._\-+]+/)
    .map((tok) => tok.replace(/\d+$/g, "").trim())
    .filter((tok) => tok.length >= 2);

  let candidate = sepTokens[0] ?? localPart.replace(/\d+$/g, "");

  // If camelCase (e.g. jenniferRosenberg), take the first camel segment
  const camelMatch = candidate.match(/^([a-z]{2,})[A-Z]/);
  if (camelMatch && camelMatch[1]) {
    candidate = camelMatch[1];
  }

  // If concatenated with a family surname token (e.g. "jenniferrosenberg" in "Osses Rosenberg"),
  // strip the family surname suffix dynamically so only the first name remains.
  if (familyName && candidate.length > 5) {
    const lowerCand = candidate.toLowerCase();
    const familyTokens = familyName
      .toLowerCase()
      .split(/[^a-z\u00C0-\u024F]+/)
      .filter((tok) => tok.length >= 3);

    for (const token of familyTokens) {
      const idx = lowerCand.indexOf(token);
      if (idx >= 2) {
        candidate = candidate.slice(0, idx);
        break;
      }
    }
  }

  candidate = candidate.replace(/[^a-zA-Z\u00C0-\u024F]/g, "");
  return candidate ? capitalizeWord(candidate) : fallback;
}
