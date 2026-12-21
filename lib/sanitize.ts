/**
 * Text hygiene for values that come from a request body and are then stored or
 * shown back to other people.
 *
 * React escapes everything it renders, so this is not an XSS boundary — it is
 * about the classes of input that escaping does not fix:
 *
 * - C0/C1 control characters, which corrupt terminal output, CSV exports and
 *   log lines;
 * - Unicode bidirectional override characters (U+202A-U+202E, U+2066-U+2069),
 *   which can visually reverse a string so "evil.example" reads as
 *   "example.evil";
 * - zero-width joiners and soft hyphens, used to make two accounts look
 *   identical;
 * - unbounded strings, which are a storage and rendering problem long before
 *   they are a security one.
 *
 * Every helper is lossless for ordinary text: it never reorders, re-encodes or
 * HTML-encodes anything the caller supplied.
 */

// C0 controls (except tab and newline, which are legitimate in multi-line
// fields), DEL, and the C1 range.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

// Directional formatting characters and invisible joiners/space characters.
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Remove control and invisible formatting characters, then trim the ends. */
export function stripUnsafeChars(value: string): string {
  return value.replace(CONTROL_CHARS, "").replace(INVISIBLE_CHARS, "").trim();
}

/**
 * Normalise a single-line value: no control or invisible characters, internal
 * runs of whitespace collapsed to one space, capped at `max` characters.
 * Returns "" for anything that is not a string.
 */
export function cleanSingleLine(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return stripUnsafeChars(value.replace(/\s+/g, " ")).slice(0, max);
}

/**
 * Normalise a multi-line value: keeps line breaks and tabs, collapses every
 * other whitespace run, strips control and invisible characters, capped at
 * `max` characters.
 */
export function cleanMultiline(value: unknown, max = 5000): string {
  if (typeof value !== "string") return "";
  return stripUnsafeChars(value.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n"))
    .slice(0, max);
}
