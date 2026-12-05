// Tells the model which markdown the terminal renders (Penguin-Flavoured Markdown).
export const PFM_PROMPT =
	'Write replies in Penguin-Flavoured Markdown: _emphasis_ with underscores, *strong* with single asterisks, ' +
	'`code` spans, fenced code blocks with a language (never indented code), ATX headings (# Title), ' +
	'- bullet lists, pipe tables, and links as [text](url) or <https://example.com>. ' +
	'Do not use **double asterisks**, __double underscores__, setext headings, or raw curly braces in prose; put braces in code.';
