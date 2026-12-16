import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite-plus';
import { projects } from './projects.ts';

const home = mkdtempSync(join(tmpdir(), 'svarness-mutation-'));

process.once('exit', () =>
	rmSync(home, { recursive: true, force: true }),
);

Object.assign(process.env, {
	HOME: home,
	USERPROFILE: home,
	XDG_CONFIG_HOME: join(home, 'config'),
	XDG_STATE_HOME: join(home, 'state'),
	XDG_DATA_HOME: join(home, 'data'),
	XDG_CACHE_HOME: join(home, 'cache'),
});

delete process.env.SVARNESS_DB_PATH;

export default defineConfig({
	test: {
		projects: [
			...projects.map((project) => ({
				...project,
				test: { ...project.test, testTimeout: 30_000 },
			})),
			{
				extends: './apps/site/vite.config.ts',
				root: 'apps/site',
				test: {
					name: 'apps/site',
					server: { deps: { inline: ['@lucide/svelte', 'svead'] } },
				},
			},
		],
	},
});
