// Packing the published `svarness` package: `bun pack.ts strip` before
// npm packs it (prepack), `bun pack.ts restore` after (postpack).
//
// The @svarness/* workspace packages are bundled into dist/ (build.ts),
// so the published package.json must not list them: their `workspace:*`
// versions mean nothing outside this repository. strip keeps the file
// as it was in package.json.packing, and restore puts it back.
import { rename } from 'node:fs/promises';
import { join } from 'node:path';

const here = import.meta.dir;
const manifest = join(here, 'package.json');
const kept = join(here, 'package.json.packing');

type Manifest = { devDependencies?: Record<string, string> };

async function strip() {
	const text = await Bun.file(manifest).text();
	const pkg: Manifest = JSON.parse(text);

	await Bun.write(kept, text);

	pkg.devDependencies = Object.fromEntries(
		Object.entries(pkg.devDependencies ?? {}).filter(
			([name]) => !name.startsWith('@svarness/'),
		),
	);

	await Bun.write(manifest, `${JSON.stringify(pkg, null, '\t')}\n`);
}

async function restore() {
	if (await Bun.file(kept).exists()) await rename(kept, manifest);
}

const step = process.argv[2];

if (step === 'strip') await strip();
else if (step === 'restore') await restore();
else
	throw new Error(`pack.ts: expected strip or restore, got ${step}`);
