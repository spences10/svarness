import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { capabilities_summary, commands } from './commands';

const docs = join(import.meta.dir, '../../../docs');

// Pages for contributors, which the site leaves out.
const contributor_pages = ['releases.md', 'extensions.md'];

const pages = readdirSync(docs)
	.filter((f) => f.endsWith('.md') && !contributor_pages.includes(f))
	.map((f) => [f, readFileSync(join(docs, f), 'utf8')] as const);

test('every slash command has an entry in docs/commands.md', () => {
	const page = readFileSync(join(docs, 'commands.md'), 'utf8');

	const missing = commands.filter(
		(c) => !page.includes(`| \`${c.label}\` `),
	);

	expect(missing.map((c) => c.label)).toEqual([]);
});

test('every command with a feature page is described there', () => {
	// help, tools and codemode are documented on commands.md itself.
	const own = ['help', 'tools', 'codemode'];

	const missing = commands.filter(
		(c) =>
			!own.includes(c.id) &&
			!pages.some(
				([file, text]) =>
					file !== 'commands.md' && text.includes(c.label),
			),
	);

	expect(missing.map((c) => c.label)).toEqual([]);
});

test('every docs page has a title and description', () => {
	for (const [file, text] of pages)
		expect(text, file).toMatch(
			/^---\ntitle: .+\ndescription:\s*\S.*\n(\s+.*\n)*---\n/,
		);
});

test('the capabilities summary lists every command and stays short', () => {
	const summary = capabilities_summary();

	for (const c of commands) expect(summary).toContain(c.label);
	expect(summary.length).toBeLessThan(900);
});
