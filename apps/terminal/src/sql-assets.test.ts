import { expect, test } from 'vite-plus/test';
import { sql_assets } from '../sql-assets.ts';

test('a sibling .sql URL is rewritten to a path unique per package and recorded', () => {
	const { plugin, found } = sql_assets('/repo');

	const transform = plugin.transform as (
		code: string,
		id: string,
	) => { code: string } | undefined;

	const out = transform(
		"readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')",
		'/repo/packages/history/src/store.ts',
	);

	expect(out?.code).toBe(
		"readFileSync(new URL('./sql/packages/history/src/schema.sql', import.meta.url), 'utf8')",
	);
	expect([...found]).toEqual([
		[
			'sql/packages/history/src/schema.sql',
			'/repo/packages/history/src/schema.sql',
		],
	]);
	expect(transform('x', '/repo/packages/a.ts')).toBeUndefined();
});
