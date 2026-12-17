import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const here = import.meta.dirname;
const manifest = join(here, 'package.json');
const kept = join(here, 'package.json.packing');

type PackingManifest = {
	devDependencies?: Record<string, string>;
};

async function strip() {
	const text = await readFile(manifest, 'utf8');
	const pkg: PackingManifest = JSON.parse(text);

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
