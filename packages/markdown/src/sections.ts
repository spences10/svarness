import {
	HeadingIds,
	heading_slug,
	parse_markdown_svelte,
} from '@mdsvex/parse';

// Use the site's Markdown parser and slug rules, not a heading regex: code
// examples often contain lines that look like headings.
export function markdown_sections(body: string) {
	const ids = new HeadingIds(heading_slug, () => false);

	const headings: { id: string; heading: string; start: number }[] =
		[];

	const { source } = parse_markdown_svelte(body, {
		plugins: [
			{
				heading: {
					parse(node, ctx) {
						return () => {
							const heading = ctx.text(node).trim();
							headings.push({
								id: ids.claim(heading_slug(heading), 0),
								heading,
								start: node.position!.start.offset,
							});
						};
					},
				},
			},
		],
	});

	if (!headings.length || source.slice(0, headings[0].start).trim())
		headings.unshift({ id: '', heading: '', start: 0 });

	return headings.map(({ id, heading, start }, i) => ({
		id,
		heading,
		text: source.slice(start, headings[i + 1]?.start).trim(),
	}));
}
