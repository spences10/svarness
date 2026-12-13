import { site } from '#lib/site.ts';
import { render_html } from 'mdsvex/runtime';

/** Leave the change first and turn its Changesets prefix into a commit link. */
function changes_html(markdown: string) {
	const html = render_html(
		markdown.replace(
			/^- ([a-f0-9]{7,40}): (.+(?:\r?\n  .+)*)/gm,
			`- $2 [$1](${site.repository}/commit/$1)`,
		),
	);

	// mdsvex preserves raw HTML. Only publish plain formatting and HTTPS links.
	const unsupported =
		/<(?!\/?(?:h3|ul|ol|li|p|code|pre|strong|em|del)>|a href="https:\/\/[^"<>]+">|\/a>)/;

	if (unsupported.test(html))
		throw new Error(
			'Unsupported markup in apps/terminal/CHANGELOG.md',
		);

	return html;
}

/** Changesets prepends releases, newest first. No tag means no date. */
export function release_notes(source: string, tags: string) {
	const dates = new Map(
		[...tags.matchAll(/^svarness@(\S+) (\d{4}-\d{2}-\d{2})$/gm)].map(
			([, version, date]) => [version, date],
		),
	);

	const headings = [
		...source.matchAll(/^## (\d+\.\d+\.\d+\S*)\s*$/gm),
	];

	return headings.map((heading, i) => {
		const version = heading[1];
		const start = heading.index + heading[0].length;
		const end = headings[i + 1]?.index;

		return {
			version,
			date: dates.get(version),
			html: changes_html(source.slice(start, end)),
		};
	});
}
