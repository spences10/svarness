import { expect, test } from 'vite-plus/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql_assets } from '../sql-assets.ts';

function setup() {
	const root = mkdtempSync(join(tmpdir(), 'svarness-sql-assets-'));
	mkdirSync(join(root, 'packages/history/src/migrations'), {
		recursive: true,
	});

	for (const name of ['schema.sql', 'migrations/004-pins.sql'])
		writeFileSync(
			join(root, 'packages/history/src', name),
			'SELECT 1;',
		);

	const { plugin, found } = sql_assets(root);

	// SAFETY: the plugin's transform hook is a plain function here; the test calls it with a code string and an id.
	const transform = plugin.transform as (
		code: string,
		id: string,
	) => { code: string } | undefined;

	return {
		root,
		found,
		transform: (code: string) =>
			transform(code, join(root, 'packages/history/src/store.ts')),
	};
}

test('a sibling .sql URL is rewritten to a path unique per package and recorded', () => {
	const { root, found, transform } = setup();

	const out = transform(
		"readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')",
	);

	expect(out?.code).toBe(
		"readFileSync(new URL('./sql/packages/history/src/schema.sql', import.meta.url), 'utf8')",
	);
	expect([...found]).toEqual([
		[
			'sql/packages/history/src/schema.sql',
			join(root, 'packages/history/src/schema.sql'),
		],
	]);
	expect(transform('x')).toBeUndefined();
});

test('a URL split over lines, in a migrations folder, is rewritten too', () => {
	const { found, transform } = setup();

	const out = transform(
		"read_sql(\n\tnew URL(\n\t\t'./migrations/004-pins.sql',\n\t\timport.meta.url,\n\t),\n)",
	);

	expect(out?.code).toContain(
		"new URL('./sql/packages/history/src/migrations/004-pins.sql', import.meta.url)",
	);
	expect([...found.keys()]).toEqual([
		'sql/packages/history/src/migrations/004-pins.sql',
	]);
});

test('a file that does not exist, such as one named in a comment, is left alone', () => {
	const { found, transform } = setup();

	expect(
		transform("// new URL('./missing.sql', import.meta.url)"),
	).toBeUndefined();
	expect(found.size).toBe(0);
});
