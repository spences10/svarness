import { strict as assert } from 'node:assert';
import * as v from 'valibot';

const properties = v.array(
	v.object({ name: v.string(), value: v.string() }),
);

const component = v.object({
	name: v.string(),
	version: v.string(),
	properties,
});

const report = v.object({
	bomFormat: v.literal('CycloneDX'),
	specVersion: v.literal('1.5'),
	metadata: v.object({
		component: v.object({
			...component.entries,
			hashes: v.tuple([
				v.object({ alg: v.literal('SHA-512'), content: v.string() }),
			]),
		}),
		properties,
	}),
	components: v.array(component),
});

// Both the recorder and the site read the same fields from the report.
export function inventory_summary(text: string) {
	const { metadata, components } = v.parse(report, JSON.parse(text));
	const { name, version, hashes } = metadata.component;

	const fields = new Map(
		metadata.properties.map((p) => [p.name, p.value]),
	);

	const archive = fields.get('svarness:archive');
	const platform = fields.get('svarness:platform');
	const revision = fields.get('svarness:revision');
	const integrity = fields.get('svarness:integrity');

	const modified =
		v.parse(
			v.picklist(['true', 'false']),
			fields.get('svarness:modified'),
		) === 'true';

	const digest = hashes[0].content;

	assert(
		archive && archive === `${name.replace('/', '-')}-${version}.tgz`,
	);
	assert(
		!archive.includes('/') && platform && /^[\w-]+$/.test(platform),
	);
	assert(revision && /^[0-9a-f]{40}$/.test(revision));
	assert.match(digest, /^[0-9a-f]{128}$/);
	assert.equal(
		integrity,
		`sha512-${Buffer.from(digest, 'hex').toString('base64')}`,
	);

	const review = [metadata.component, ...components].flatMap((c) =>
		c.properties
			.filter((p) => p.name === 'svarness:review')
			.map((p) => `${c.name}@${c.version}: ${p.value}`),
	);

	return {
		name,
		version,
		archive,
		platform,
		revision,
		integrity,
		file: `${archive.slice(0, -4)}-${platform}.cdx.json`,
		modified,
		count: components.length,
		review,
	};
}
