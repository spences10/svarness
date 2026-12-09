import cell_width from 'string-width';

/**
 * Terminal cells a string takes: wide (CJK, emoji) characters count 2,
 * combining marks and ANSI escapes 0. The same `string-width` OpenTUI
 * measures with, so a cut that fits here fits the screen.
 */
export const string_width = (text: string) => cell_width(text);
