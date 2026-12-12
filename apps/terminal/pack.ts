// Packing the published `svarness` package: `node pack.ts strip` before
// pnpm packs it (prepack), `node pack.ts restore` after (postpack).
//
// The @svarness/* workspace packages are bundled into dist/ (build.ts),
// so the published package.json must not list them: their `workspace:*`
// versions mean nothing outside this repository, and pnpm cannot
// resolve them (the packages have no version). pnpm resolves
// `catalog:` itself. strip keeps the file as it was in
// package.json.packing, and restore puts it back.
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const here = import.meta.dirname;
const manifest = join(here, 'package.json');
const kept = join(here, 'package.json.packing');

type PackageManifest = {
	devDependencies?: Record<string, string>;
};

async function strip() {
	const text = await readFile(manifest, 'utf8');
	const pkg: PackageManifest = JSON.parse(text);

	await writeFile(kept, text);

	pkg.devDependencies = Object.fromEntries(
		Object.entries(pkg.devDependencies ?? {}).filter(
			([name]) => !name.startsWith('@svarness/'),
		),
	);

	await writeFile(manifest, `${JSON.stringify(pkg, null, '\t')}\n`);
}

async function restore() {
	if (existsSync(kept)) await rename(kept, manifest);
}

const step = process.argv[2];

if (step === 'strip') await strip();
else if (step === 'restore') await restore();
else
	throw new Error(`pack.ts: expected strip or restore, got ${step}`);
