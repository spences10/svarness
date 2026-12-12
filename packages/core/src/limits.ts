// Size limits several packages share, so each is written once.

// Characters of code, a script or a command line the model may send.
export const max_script_chars = 16_384;

// Characters of tool or command output kept for the model and for display.
export const max_output_chars = 16_384;

// Characters an extension tool can send to the model.
export const max_extra_chars = 32_000;

// A UTF-16 offset, rounded down if it would split a surrogate pair.
export const text_boundary = (text: string, offset: number) =>
	(text.codePointAt(offset - 1) ?? 0) > 0xffff ? offset - 1 : offset;

// Keep repeated metadata short, including titles from older context stores.
export const context_title = (text: string) =>
	text.length <= 200
		? text
		: `${text.slice(0, text_boundary(text, 199))}…`;
