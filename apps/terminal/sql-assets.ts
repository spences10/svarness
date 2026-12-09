// `.sql` files a package reads at run time with
// `readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')`. In the
// bundle `import.meta.url` is main.js, so the same name from two packages
// would collide. This plugin rewrites each such URL to
// `./sql/<path from the repository root>` and records the file, and build.ts
// copies the recorded files to those paths inside dist/.
import { existsSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

const sql_url =
	/new URL\(\s*(['"])(\.{1,2}\/[^'"]*\.sql)\1\s*,\s*import\.meta\.url\s*,?\s*\)/g;

export function sql_assets(root: string) {
	// Path inside dist/ to the file it is copied from.
	const found = new Map<string, string>();

	const plugin: Plugin = {
		name: 'sql-assets',
		enforce: 'pre',
		transform(code, id) {
			const path = id.split('?')[0]!;

			if (path.includes('node_modules') || !code.includes('.sql'))
				return;

			const out = code.replace(sql_url, (match, _quote, name) => {
				const source = resolve(dirname(path), name);

				// A comment or doc example can name a file that is not there.
				if (!existsSync(source)) return match;

				const target = `sql/${relative(root, source).replaceAll('\\', '/')}`;

				found.set(target, source);

				return `new URL('./${target}', import.meta.url)`;
			});

			return out === code ? undefined : { code: out, map: null };
		},
	};

	return { plugin, found };
}
