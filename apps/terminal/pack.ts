// Packing the published `svarness` package: `bun pack.ts strip` before
// npm packs it (prepack), `bun pack.ts restore` after (postpack).
//
// The @svarness/* workspace packages are bundled into dist/ (build.ts),
// so the published package.json must not list them: their `workspace:*`
// versions mean nothing outside this repository. Versions are kept in
// the root package.json's catalog, and npm does not read `catalog:`, so
// strip writes the catalog's version in its place. strip keeps the file
// as it was in package.json.packing, and restore puts it back.
import { rename } from 'node:fs/promises';
import { join } from 'node:path';

const here = import.meta.dir;
const manifest = join(here, 'package.json');
const kept = join(here, 'package.json.packing');

type Versions = Record<string, string>;

type Manifest = {
	dependencies?: Versions;
	devDependencies?: Versions;
};

type Root = { workspaces: { catalog: Versions } };

// `catalog:` versions replaced by the root catalog's.
export function from_catalog(versions: Versions, catalog: Versions) {
	return Object.fromEntries(
		Object.entries(versions).map(([name, version]) => {
			if (version !== 'catalog:') return [name, version];
			const pinned = catalog[name];

			if (!pinned) throw new Error(`Not in the catalog: ${name}`);

			return [name, pinned];
		}),
	);
}

async function strip() {
	const text = await Bun.file(manifest).text();
	const pkg: Manifest = JSON.parse(text);

	const root: Root = await Bun.file(
		join(here, '../../package.json'),
	).json();

	await Bun.write(kept, text);

	pkg.dependencies = from_catalog(
		pkg.dependencies ?? {},
		root.workspaces.catalog,
	);
	pkg.devDependencies = from_catalog(
		Object.fromEntries(
			Object.entries(pkg.devDependencies ?? {}).filter(
				([name]) => !name.startsWith('@svarness/'),
			),
		),
		root.workspaces.catalog,
	);

	await Bun.write(manifest, `${JSON.stringify(pkg, null, '\t')}\n`);
}

async function restore() {
	if (await Bun.file(kept).exists()) await rename(kept, manifest);
}

const step = process.argv[2];

if (!import.meta.main) {
	// Imported by the test for from_catalog.
} else if (step === 'strip') await strip();
else if (step === 'restore') await restore();
else
	throw new Error(`pack.ts: expected strip or restore, got ${step}`);
