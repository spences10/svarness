import { find_spec, type ArgSpec } from './specs.ts';

export type DirectiveArgs = Record<string, string | number>;

export type DirectiveValidation =
	| { ok: true; args: DirectiveArgs }
	| { ok: false; error: string };

function typed(
	key: string,
	spec: ArgSpec,
	raw: string,
): string | number | string[] {
	if (spec.type === 'number') {
		const value = raw.trim() === '' ? NaN : Number(raw);

		if (!Number.isFinite(value))
			throw [`${key} must be a number, got "${raw}"`];

		return value;
	}

	if (spec.type === 'enum' && !spec.values?.includes(raw))
		throw [
			`${key} must be one of ${spec.values?.join(', ')}, got "${raw}"`,
		];

	return raw;
}

// Checks the raw string arguments a parser found against the directive's spec.
export function validate(
	name: unknown,
	args: Record<string, unknown> | undefined,
): DirectiveValidation {
	const spec = find_spec(name);

	if (!spec)
		return {
			ok: false,
			error: `unknown directive "${String(name)}"`,
		};
	const given = args ?? {};

	for (const key of Object.keys(given))
		if (!(key in spec.args))
			return { ok: false, error: `unknown argument "${key}"` };
	const out: DirectiveArgs = {};

	for (const [key, arg] of Object.entries(spec.args)) {
		const raw = given[key];

		if (raw === undefined || raw === '') {
			if (arg.default !== undefined) out[key] = arg.default;
			else if (arg.required)
				return {
					ok: false,
					error: `missing required argument "${key}"`,
				};
			continue;
		}

		try {
			out[key] = typed(
				key,
				arg,
				typeof raw === 'string' ? raw : JSON.stringify(raw),
			) as string | number;
		} catch (error) {
			return { ok: false, error: (error as string[])[0] };
		}
	}

	return { ok: true, args: out };
}
