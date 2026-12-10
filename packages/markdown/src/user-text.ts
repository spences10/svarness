// What a person typed or pasted, made safe to show as markdown. Both apps parse
// `user_markdown(text)` and draw it with the same components as a reply.
//
// The reply parser reads more than CommonMark: `::name(...)` lines become live
// directives (a widget, a command card, a view), `{...}` and `<tag>` become
// nodes that show only their children, and a leading `---` block or an
// `import` line is dropped. Nothing a person types may do any of that, and
// nothing they type may disappear, so this escapes those spellings and leaves
// everything else, fences and code spans included, as it was.
//
// Line breaks: the parser reports a single newline as a soft break, and both
// renderers draw a soft break as a line break (terminal: `<br>`; browser: a
// newline in a pre-wrap block). A blank line starts a new paragraph.

const code_fence_start = /^ {0,3}(`{3,}|~{3,})/;
const indented_code = /^( {4}|\t)/;

// One or more list or quote markers, then two or more colons.
const directive_start = /^(\s*(?:(?:>|[-*+]|\d+[.)])\s*)*)(:{2,})/;

const code_span = /(`+)(.+?)\1(?!`)/g;

// A `{` or `<` the parser would read as markup, unless a backslash already
// escapes it. `<https://…>` stays an autolink.
function escape_markup(text: string) {
	return text.replace(
		/(\\*)([{<])(?!https?:\/\/[^\s>]*>)/g,
		(whole, slashes: string, mark: string) =>
			slashes.length % 2 ? whole : slashes + '\\' + mark,
	);
}

// Escapes outside the code spans of one line.
function escape_line(line: string) {
	const start = directive_start.exec(line);

	if (start)
		line =
			start[1] +
			start[2].replace(/:/g, '\\:') +
			line.slice(start[0].length);

	let out = '';
	let at = 0;

	for (const span of line.matchAll(code_span)) {
		out += escape_markup(line.slice(at, span.index)) + span[0];
		at = span.index + span[0].length;
	}

	return out + escape_markup(line.slice(at));
}

// An `import` line is a statement to the parser, which drops it; shown as code
// it keeps its text.
const wrap_import = (line: string) =>
	line.includes('`') ? line : '`' + line.trimEnd() + '`';

export function user_markdown(text: string): string {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	let open: { mark: string; size: number } | undefined;
	let was_blank = true;
	let was_indented = false;

	return lines
		.map((line, i) => {
			const found = code_fence_start.exec(line);

			if (open) {
				const closes =
					found &&
					found[1][0] === open.mark &&
					found[1].length >= open.size &&
					!line.slice(found[0].length).trim();

				if (closes) open = undefined;

				return line;
			}

			if (found) {
				open = { mark: found[1][0], size: found[1].length };
				was_blank = false;

				return line;
			}

			const code =
				indented_code.test(line) && (was_blank || was_indented);

			was_indented = code;
			was_blank = !line.trim();

			if (code) return line;

			if (i === 0 && /^---\s*$/.test(line)) return '\\' + line;

			if (/^import\s/.test(line)) return wrap_import(line);

			return escape_line(line);
		})
		.join('\n');
}
