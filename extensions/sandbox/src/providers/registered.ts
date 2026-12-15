import type { ExtensionSandboxProvider } from '@svarness/domain/extension-sandbox';
import * as v from 'valibot';
import { sandbox_providers, type ProviderEntry } from './index.ts';

const provider_text = v.pipe(v.string(), v.trim(), v.nonEmpty());

const registration = v.object({
	id: v.pipe(v.string(), v.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)),
	label: provider_text,
	needs: provider_text,
	key: v.optional(v.never()),
	image: provider_text,
	image_required: v.boolean(),
	networks: v.pipe(
		v.array(v.picklist(['open', 'none', 'allow'])),
		// An image probe uses none where possible, otherwise open.
		v.check(
			(kinds) => kinds.includes('none') || kinds.includes('open'),
		),
	),
	check_sites: v.function(),
	sites_note: v.optional(provider_text),
	sizes: v.boolean(),
	load: v.function(),
});

// A file contributes all its providers or none. Snapshot the metadata so a
// later edit to the input cannot replace a built-in or enable a key.
export function validate_sandbox_providers(
	inputs: readonly ExtensionSandboxProvider[],
	existing: readonly ProviderEntry[] = sandbox_providers,
): ExtensionSandboxProvider[] {
	const taken = new Set([
		'here',
		'worktree',
		...existing.map((e) => e.id),
	]);

	return inputs.map((input) => {
		const parsed = v.safeParse(registration, input);

		if (!parsed.success)
			throw new Error(
				`Invalid sandbox provider: ${v.getDotPath(parsed.issues[0]) ?? 'entry'}.`,
			);
		const { id } = parsed.output;

		if (taken.has(id) || id in Object.prototype)
			throw new Error(
				`Sandbox provider id "${id}" is already taken.`,
			);
		taken.add(id);

		return {
			...parsed.output,
			check_sites: input.check_sites.bind(input),
			load: input.load.bind(input),
		};
	});
}
