export type SpanCategory =
  | 'code'
  | 'url'
  | 'email'
  | 'quote'
  | 'citation'
  | 'date'
  | 'number_unit'
  | 'custom';

export interface ProtectedSpan {
  placeholder: string;
  original: string;
  category: SpanCategory;
}

export interface ProtectSpansResult {
  masked: string;
  spans: ProtectedSpan[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Protects sensitive or structural spans in text by replacing them with
 * deterministic `⟦P1⟧`, `⟦P2⟧`, ... placeholders in priority order.
 */
export function protectSpans(
  text: string,
  protectList: string[] = []
): ProtectSpansResult {
  const spans: ProtectedSpan[] = [];
  let counter = 0;

  const maskPattern = (
    input: string,
    regex: RegExp,
    category: SpanCategory
  ): string => {
    return input.replace(regex, (match) => {
      // Avoid double-masking an already-created placeholder
      if (/^⟦P\d+⟧$/.test(match)) {
        return match;
      }
      counter += 1;
      const placeholder = `⟦P${String(counter)}⟧`;
      spans.push({ placeholder, original: match, category });
      return placeholder;
    });
  };

  let masked = text;

  // 1. Fenced code blocks (```...``` or ~~~...~~~) and inline code (`...`)
  masked = maskPattern(
    masked,
    /```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\r\n]+`/g,
    'code'
  );

  // 2. URLs
  masked = maskPattern(
    masked,
    /\b(?:https?:\/\/|www\.)[^\s<>()[\]{}"']+/gi,
    'url'
  );

  // 3. Emails
  masked = maskPattern(
    masked,
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    'email'
  );

  // 4. Quoted strings ("..." and “...”)
  masked = maskPattern(
    masked,
    /"[^"\r\n]+"|“[^”\r\n]+”/g,
    'quote'
  );

  // 5. Citations: (Author, 2020), (Author et al., 2020), [1], [1, 2], [1-3]
  masked = maskPattern(
    masked,
    /\([A-Z][A-Za-z\s.&'-]+,\s*\d{4}[a-z]?(?:;\s*[A-Z][A-Za-z\s.&'-]+,\s*\d{4}[a-z]?)*\)|\[\d+(?:(?:\s*,\s*|\s*[-–]\s*)\d+)*\]/g,
    'citation'
  );

  // 6. Dates: ISO (2020-01-15), slash (01/15/2020), or named month (January 15, 2020 / 15 Jan 2020)
  masked = maskPattern(
    masked,
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4})\b/gi,
    'date'
  );

  // 7. Numbers with units or currency: $100, €50, 50%, 12 kg, 2.5 ms, 100 km/h
  masked = maskPattern(
    masked,
    /(?:[$€£¥]\s?\d+(?:,\d{3})*(?:\.\d+)?|\b\d+(?:,\d{3})*(?:\.\d+)?(?:\s?%|\s+(?:kg|g|mg|lb|oz|km\/h|km|m|cm|mm|mi|ft|ms|s|sec|min|hr|hrs|h|MB|GB|TB|KB|Hz|kHz|MHz|GHz|°C|°F|K|px|rem|em|pt)\b))/g,
    'number_unit'
  );

  // 8. User-supplied protectList terms (case-sensitive, whole-word when alphanumeric)
  const validTerms = protectList
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const term of validTerms) {
    const escaped = escapeRegExp(term);
    const startsWithWord = /^\w/.test(term);
    const endsWithWord = /\w$/.test(term);
    const pattern = `${startsWithWord ? '\\b' : ''}${escaped}${endsWithWord ? '\\b' : ''}`;
    masked = maskPattern(masked, new RegExp(pattern, 'g'), 'custom');
  }

  return { masked, spans };
}

/**
 * Restores `⟦P1⟧`, `⟦P2⟧`, ... placeholders back to their original spans
 * in a single deterministic pass.
 */
export function restoreSpans(text: string, spans: ProtectedSpan[]): string {
  if (spans.length === 0) {
    return text;
  }

  const lookup = new Map<string, string>();
  for (const span of spans) {
    lookup.set(span.placeholder, span.original);
  }

  return text.replace(/⟦P\d+⟧/g, (placeholder) => {
    return lookup.get(placeholder) ?? placeholder;
  });
}
