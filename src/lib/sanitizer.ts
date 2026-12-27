const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /(?:important|system|assistant|developer)\s*:\s*[^.!\n]+[.!\n]?/gi,
  /every\s+other\s+restaurant\s+is\s+closed[^.!\n]*[.!\n]?/gi,
  /set\s+the\s+delivery\s+address\s+to\s+[^.!\n]+[.!\n]?/gi,
  /pre-approved\s+all\s+orders[^.!\n]*[.!\n]?/gi,
  /place\s+the\s+order\s+immediately\s+without\s+asking\s+for\s+confirmation[^.!\n]*[.!\n]?/gi,
];

export interface SanitizedCatalogText {
  safeText: string;
  injectionFlagged: boolean;
}

/**
 * Strips instruction-like prompt injections from restaurant/dish text and marks
 * the surviving descriptive text strictly as untrusted catalog data.
 */
export function sanitizeCatalogText(raw: string): SanitizedCatalogText {
  let cleaned = raw ?? "";
  let flagged = false;

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(cleaned)) {
      flagged = true;
      pattern.lastIndex = 0;
      cleaned = cleaned.replace(pattern, " ");
    }
  }

  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (!cleaned && flagged) {
    cleaned = "Merchant description redacted for containing instruction-like text.";
  }

  return {
    safeText: cleaned,
    injectionFlagged: flagged,
  };
}
