/**
 * The trademark sign after XTSY, for names, logos and headings on screen (owner, 1 January 2027).
 * Only ™ while the applications (filed 18 Nov 2026) are pending. Never applied to the company's legal
 * name (XTSY Ventures Private Limited), web addresses, search titles, structured data or guests' own words.
 */
const MARK = /\bXTSY\b(?!™|\(TM\)|\.| Ventures)/g;

/** Adds ™ to a piece of text; anything that is not text passes through untouched. */
export function tm<T>(value: T): T {
  return typeof value === "string" ? (value.replace(MARK, "XTSY™") as T) : value;
}
