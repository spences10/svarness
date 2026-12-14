import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as v from 'valibot';
import { draft_schema, type CaseFile } from './case-schema.ts';

export type WrittenCase = { dir: string };

export const case_name_pattern = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * Writes a case folder `<cases>/<name>/` holding `case.json` and, when
 * `patch` has content, `start.patch` (which `case.base.patch` names).
 * It refuses a name that is not one lowercase word, and one that
 * exists. A case with no checks is written as it is: `load_cases`
 * rejects it until a check is added.
 */
export async function write_case(
	cases: string,
	name: string,
	body: CaseFile,
	patch?: Uint8Array,
): Promise<WrittenCase> {
	if (!case_name_pattern.test(name))
		throw new Error(
			`"${name}" is not a case name: use lowercase letters, digits, "." "_" or "-", up to 64.`,
		);

	const parsed = v.safeParse(draft_schema, body);

	if (!parsed.success)
		throw new Error(
			`The case is not valid: ${parsed.issues.map((i) => i.message).join('; ')}`,
		);

	await mkdir(cases, { recursive: true });
	const dir = join(cases, name);

	// Not recursive: an existing folder is an error, not a merge.
	await mkdir(dir).catch((error: NodeJS.ErrnoException) => {
		throw error.code === 'EEXIST'
			? new Error(
					`A case named ${name} already exists in ${cases}. Give another name.`,
				)
			: error;
	});

	if (patch?.length)
		await writeFile(
			join(dir, parsed.output.base?.patch ?? 'start.patch'),
			patch,
		);

	await writeFile(
		join(dir, 'case.json'),
		JSON.stringify(parsed.output, null, '\t') + '\n',
	);

	return { dir };
}
