import cell_width from 'string-width';

/**
 * Terminal cells a string takes: wide (CJK, emoji) characters count 2,
 * combining marks and ANSI escapes 0. OpenTUI draws with its native
 * measure, not this package; `string-width` 9 agrees with it on every
 * non-ASCII character in the source, where 7.2.0 counts ⚠ ▶ ↗ as 2.
 */
export const string_width = (text: string) => cell_width(text);
