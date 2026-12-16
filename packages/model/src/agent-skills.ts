import type { AgentInfo } from '@svarness/domain';
import ignore, { type Ignore } from 'ignore';
import {
	readdirSync,
	readFileSync,
	statSync,
	type Dirent,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import * as v from 'valibot';
import { parse } from 'yaml';
import { canonical_path, path_key } from './context-paths.ts';

type SkillScope = AgentInfo['skills'][number]['scope'];

// All patterns share a matcher so a nested rule can negate an earlier
// one. Its path is relative to the skills folder, with forward slashes.
function ignore_rules(rules: Ignore, dir: string, prefix: string) {
	for (const name of ['.gitignore', '.ignore', '.fdignore']) {
		const path = join(dir, name);

		try {
			if (!statSync(path, { throwIfNoEntry: false })?.isFile())
				continue;

			for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
				if (!line.trim() || line.trimStart().startsWith('#'))
					continue;
				const negation = line.startsWith('!') ? '!' : '';

				const pattern = line
					.replace(/^!|^\\(?=!)/, '')
					.replace(/^\//, '');

				rules.add(negation + prefix + pattern);
			}
		} catch {
			// Ignore files are optional.
		}
	}
}

function skill_entry(dir: string, entry: Dirent) {
	if (!entry.isSymbolicLink()) return entry;

	try {
		return statSync(join(dir, entry.name));
	} catch {
		// Broken or cyclic link.
		return undefined;
	}
}

function* skill_files(root: string) {
	const rules = ignore();
	const parents = new Set<string>();

	function* visit(dir: string, prefix: string): Generator<string> {
		const real = canonical_path(dir);

		if (parents.has(real)) return;
		let entries: Dirent[];

		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}

		ignore_rules(rules, dir, prefix);
		const main = entries.find((entry) => entry.name === 'SKILL.md');

		// A declared skill owns the whole folder, including its support files.
		if (
			main &&
			skill_entry(dir, main)?.isFile() &&
			!rules.ignores(prefix + main.name)
		) {
			yield join(dir, main.name);

			return;
		}

		parents.add(real);

		for (const entry of entries) {
			const { name } = entry;

			if (name.startsWith('.') || name === 'node_modules') continue;
			const kind = skill_entry(dir, entry);
			const path = prefix + name;

			if (kind?.isDirectory()) {
				if (!rules.ignores(`${path}/`))
					yield* visit(join(dir, name), `${path}/`);
			} else if (
				!prefix &&
				kind?.isFile() &&
				name.endsWith('.md') &&
				!rules.ignores(path)
			) {
				yield join(dir, name);
			}
		}

		parents.delete(real);
	}

	yield* visit(root, '');
}

const skill_header = v.object({
	name: v.optional(v.fallback(v.string(), '')),
	description: v.optional(v.fallback(v.string(), '')),
	'disable-model-invocation': v.optional(
		v.fallback(v.boolean(), false),
	),
});

function skill_parts(text: string) {
	const normalized = text
		.replace(/^\uFEFF/, '')
		.replace(/\r\n?/g, '\n');

	if (!normalized.startsWith('---')) return;
	const end = normalized.indexOf('\n---', 3);

	if (end < 0) return;

	return {
		header: normalized.slice(4, end),
		body: normalized.slice(end + 4),
	};
}

export function skill_body(path: string) {
	return skill_parts(readFileSync(path, 'utf8'))?.body.trim();
}

function skill_metadata(
	text: string,
): v.InferOutput<typeof skill_header> {
	const parts = skill_parts(text);

	if (!parts) return {};
	const result = v.safeParse(skill_header, parse(parts.header));

	return result.success ? result.output : {};
}

function read_skill(
	path: string,
	scope: SkillScope,
	warnings: string[],
) {
	const declared = basename(path) === 'SKILL.md';

	const warn = (message: string) =>
		warnings.push(`${path}: ${message}`);

	let text: string;

	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		warn(error instanceof Error ? error.message : String(error));

		return;
	}

	let fields: v.InferOutput<typeof skill_header>;

	try {
		fields = skill_metadata(text);
	} catch (error) {
		if (declared)
			warn(error instanceof Error ? error.message : String(error));

		return;
	}

	const { description = '' } = fields;
	const valid = description.trim().length > 0;

	// Loose Markdown without skill metadata may simply be documentation.
	if (!declared && !valid) return;

	if (!valid) warn('description is required');
	else if (description.length > 1024)
		warn(
			`description exceeds 1024 characters (${description.length})`,
		);
	const dir = dirname(path);
	const name = fields.name || basename(dir);

	if (name.length > 64)
		warn(`name exceeds 64 characters (${name.length})`);

	if (!/^[a-z0-9-]+$/.test(name))
		warn(
			'name contains invalid characters (must be lowercase a-z, 0-9, hyphens only)',
		);

	if (/^-|-$/.test(name))
		warn('name must not start or end with a hyphen');

	if (name.includes('--'))
		warn('name must not contain consecutive hyphens');

	if (!valid) return;

	return {
		name,
		description,
		filePath: path,
		baseDir: dir,
		sourceInfo: { scope },
		disableModelInvocation:
			fields['disable-model-invocation'] === true,
	};
}

export type AgentSkill = NonNullable<ReturnType<typeof read_skill>>;

export function discover_skills(
	user_dir: string,
	project_dirs: string[],
	extension_dirs: string[] = [],
) {
	const warnings: string[] = [];
	const found = new Map<string, AgentSkill>();
	const seen = new Set<string>();

	// Search in priority order. A second path to the same file isn't a conflict.
	function add(dir: string, scope: SkillScope) {
		for (const path of skill_files(dir)) {
			const key = path_key(canonical_path(path));

			if (seen.has(key)) continue;
			seen.add(key);
			const skill = read_skill(path, scope, warnings);

			if (!skill) continue;
			const winner = found.get(skill.name);

			if (winner)
				warnings.push(
					`${winner.filePath}: replaces the ${scope} skill ${skill.name} (${path})`,
				);
			else found.set(skill.name, skill);
		}
	}

	for (const dir of project_dirs)
		if (path_key(dir) !== path_key(user_dir)) add(dir, 'project');
	add(user_dir, 'user');

	for (const dir of extension_dirs) add(dir, 'extension');

	return { skills: [...found.values()], warnings };
}
