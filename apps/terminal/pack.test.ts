import { expect, test } from 'bun:test';
import { from_catalog } from './pack';

test('catalog versions are written in, other versions are kept', () => {
	expect(
		from_catalog(
			{ svelte: 'catalog:', local: 'file:../x', pinned: '1.0.0' },
			{ svelte: '5.60.2' },
		),
	).toEqual({
		svelte: '5.60.2',
		local: 'file:../x',
		pinned: '1.0.0',
	});
});

test('a catalog: version missing from the catalog is an error', () => {
	expect(() => from_catalog({ gone: 'catalog:' }, {})).toThrow(
		'Not in the catalog: gone',
	);
});
