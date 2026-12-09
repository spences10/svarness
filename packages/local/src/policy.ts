// The guardrails policy, from three files merged in order:
//
// - default: guardrails.default.json, shipped next to this module (next
//   to main.js in the published package). Holds every default list.
// - user: $XDG_CONFIG_HOME/svarness/guardrails.json (~/.config when unset).
//   Adds entries; `!entry` removes one; review_outside replaces the
//   default.
// - project: .svarness/guardrails.json in the workspace. Add-only: it
//   adds denylist entries and rules, and can set review_outside to true.
//   No `!entry`, no allow or hard_link_reads entries.
//
// Coding rules (`rules`, see rules.ts) from every file add up: a file
// adds rules and never removes one.
//
// A file that is not valid stops the tools that need the policy, with an
// error naming the file and line. A missing user or project file is fine.
import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import * as v from 'valibot';
import {
	guardrails_from,
	type Guardrails,
	type GuardrailsLists,
} from './guardrails.ts';
import { JsonError, parse_json } from './policy-json.ts';
import { rule_targets, type SourcedRule } from './rules.ts';

export type PolicySource = 'default' | 'user' | 'project';

export type PolicyFiles = Record<PolicySource, string>;

// A value and the file it came from.
export type Sourced<T> = { value: T; source: PolicySource };

export type Policy = {
	deny: Sourced<string>[];
	allow: Sourced<string>[];
	review_outside: Sourced<boolean>;
	hard_link_reads: Sourced<string>[];
	rules: SourcedRule[];
};

export type LoadedPolicy =
	| {
			files: PolicyFiles;
			// The files that exist, read for this policy.
			found: PolicySource[];
			policy: Policy;
			guardrails: Guardrails;
			error?: undefined;
	  }
	| { files: PolicyFiles; error: string };

export const default_policy_path = join(
	import.meta.dirname,
	'guardrails.default.json',
);

export const user_policy_path = (
	env: Readonly<Record<string, string | undefined>> = process.env,
) =>
	join(
		env.XDG_CONFIG_HOME || join(homedir(), '.config'),
		'svarness',
		'guardrails.json',
	);

export const project_policy_path = (root: string) =>
	join(root, '.svarness', 'guardrails.json');

export const policy_files = (
	root: string,
	env?: Readonly<Record<string, string | undefined>>,
): PolicyFiles => ({
	default: default_policy_path,
	user: user_policy_path(env),
	project: project_policy_path(root),
});

const policy_entry = v.pipe(
	v.string(),
	v.trim(),
	v.minLength(1, 'An entry cannot be empty.'),
);

const policy_entries = v.optional(v.array(policy_entry));

// A JavaScript regular expression; checked by compiling it.
const regex = v.pipe(
	v.string(),
	v.minLength(1, 'A pattern cannot be empty.'),
	v.check((source) => {
		try {
			new RegExp(source);

			return true;
		} catch {
			return false;
		}
	}, 'Not a valid JavaScript regular expression.'),
);

const required_text = (message: string) =>
	v.pipe(v.string(), v.trim(), v.minLength(1, message));

const rule_schema = v.strictObject({
	name: required_text('A rule needs a name.'),
	target: v.picklist(rule_targets),
	pattern: regex,
	files: v.optional(regex),
	reason: required_text('A rule needs a reason.'),
});

export const policy_schema = v.strictObject({
	deny: policy_entries,
	allow: policy_entries,
	review_outside: v.optional(v.boolean()),
	hard_link_reads: policy_entries,
	rules: v.optional(v.array(rule_schema)),
});

export type PolicyLayer = v.InferInput<typeof policy_schema>;

type Problem = { message: string; path: readonly unknown[] };

// What a project file may not do: it only adds, so nothing in it can
// loosen the policy.
function loosening(layer: PolicyLayer): Problem | undefined {
	const removal =
		layer.deny?.findIndex((e) => e.startsWith('!')) ?? -1;

	if (removal >= 0)
		return {
			message:
				'A project policy can only add: !entry is not allowed in it.',
			path: ['deny', removal],
		};

	for (const key of ['allow', 'hard_link_reads'] as const)
		if (layer[key]?.length)
			return {
				message: `A project policy can only add denylist entries and rules: ${key} is not allowed in it.`,
				path: [key, 0],
			};

	if (layer.review_outside === false)
		return {
			message:
				'A project policy can only add: review_outside can only be true.',
			path: ['review_outside'],
		};
}

const project_problem = (layer: PolicyLayer, source: PolicySource) =>
	source === 'project' ? loosening(layer) : undefined;

// The file's layer, or undefined when an optional file does not exist.
// Throws an Error naming the file and line when it is not valid.
export function read_layer(
	file: string,
	source: PolicySource,
): PolicyLayer | undefined {
	if (source !== 'default' && (!file || !existsSync(file)))
		return undefined;
	let text: string;

	try {
		text = readFileSync(file, 'utf8');
	} catch {
		throw new Error(`Cannot read the policy file ${file}.`);
	}

	const fail = (line: number, message: string) =>
		new Error(`${file}:${line}: ${message}`);

	let json: ReturnType<typeof parse_json>;

	try {
		json = parse_json(text);
	} catch (error) {
		if (error instanceof JsonError)
			throw fail(error.line, error.message);
		throw error;
	}

	const result = v.safeParse(policy_schema, json.value);

	if (!result.success) {
		const [issue] = result.issues;
		const path = (issue.path ?? []).map((item) => item.key);
		throw fail(json.line(path), issue.message);
	}

	const problem = project_problem(result.output, source);

	if (problem) throw fail(json.line(problem.path), problem.message);

	return result.output;
}

// Sets keys in the user file for a change the user made themselves, in
// settings: written directly, since the user's own choice needs no
// review. The model's writes to the file still wait in the review panel
// (load_policy). Throws when the file is not valid, leaving it alone.
export function update_user_layer(file: string, patch: PolicyLayer) {
	const layer = { ...read_layer(file, 'user'), ...patch };
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(layer, null, '\t') + '\n');
}

// Applies one layer's list: entries add, `!entry` removes.
function apply(
	list: Sourced<string>[],
	layer: readonly string[] | undefined,
	source: PolicySource,
) {
	for (const item of layer ?? []) {
		if (item.startsWith('!')) {
			const name = item.slice(1).trim();

			for (let i = list.length - 1; i >= 0; i--)
				if (list[i].value === name) list.splice(i, 1);
		} else if (!list.some((e) => e.value === item))
			list.push({ value: item, source });
	}
}

export function merge_layers(
	layers: readonly (readonly [
		PolicySource,
		PolicyLayer | undefined,
	])[],
): Policy {
	const policy: Policy = {
		deny: [],
		allow: [],
		review_outside: { value: true, source: 'default' },
		hard_link_reads: [],
		rules: [],
	};

	for (const [source, layer] of layers) {
		if (!layer) continue;
		apply(policy.deny, layer.deny, source);
		apply(policy.allow, layer.allow, source);
		apply(policy.hard_link_reads, layer.hard_link_reads, source);

		for (const rule of layer.rules ?? [])
			policy.rules.push({ ...rule, source });

		if (layer.review_outside !== undefined)
			policy.review_outside = { value: layer.review_outside, source };
	}

	return policy;
}

const values = (policy: Policy): GuardrailsLists => ({
	deny: policy.deny.map((e) => e.value),
	allow: policy.allow.map((e) => e.value),
	review_outside: policy.review_outside.value,
	hard_link_reads: policy.hard_link_reads.map((e) => e.value),
});

// The real path the user file is written at, so a write to it through a
// symlinked ~/.config is still recognised.
function real_file(file: string) {
	try {
		return join(realpathSync(dirname(file)), basename(file));
	} catch {
		return file;
	}
}

// The policy from `files`, with every write to the user or project file
// reviewed: the policy is the user's, so the model never changes it
// unseen, whatever the edit mode.
export function load_policy(files: PolicyFiles): LoadedPolicy {
	try {
		const layers = (['default', 'user', 'project'] as const).map(
			(source) =>
				[source, read_layer(files[source], source)] as const,
		);

		const policy = merge_layers(layers);
		const base = guardrails_from(values(policy));

		const own = [files.user, files.project].flatMap((file) =>
			file ? [real_file(file)] : [],
		);

		const policy_file = (path: string) => own.includes(path);

		return {
			files,
			found: layers.flatMap(([source, layer]) =>
				layer ? [source] : [],
			),
			policy,
			guardrails: {
				...base,
				policy_file,
				always_review: (path, root) =>
					policy_file(path) || base.always_review(path, root),
			},
		};
	} catch (error) {
		return {
			files,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

// Size, change time and inode of each file, to notice an edit.
const signature = (files: PolicyFiles) =>
	Object.values(files)
		.map((file) => {
			try {
				const info = statSync(file);

				return `${info.size}:${info.mtimeMs}:${info.ino}`;
			} catch {
				return '-';
			}
		})
		.join('|');

// The policy, read again whenever one of its files changes, so an edit
// applies on the next tool call.
export function policy_source(
	files: PolicyFiles,
): () => LoadedPolicy {
	let seen = '';
	let loaded: LoadedPolicy | undefined;

	return () => {
		const now = signature(files);

		if (!loaded || now !== seen) {
			seen = now;
			loaded = load_policy(files);
		}

		return loaded;
	};
}

// The guardrails of a loaded policy; throws its error when it has one, so
// the tool that asked fails with it.
export function policy_guardrails(loaded: LoadedPolicy): Guardrails {
	if (loaded.error !== undefined)
		throw new Error(`Guardrails policy not loaded: ${loaded.error}`);

	return loaded.guardrails;
}

let default_layer: PolicyLayer | undefined;

// The shipped defaults plus `layer`, applied like a user file. For callers
// without the policy files (tests, the demo, widgets without tools).
export function create_guardrails(
	layer: PolicyLayer = {},
): Guardrails {
	default_layer ??= read_layer(default_policy_path, 'default');

	return guardrails_from(
		values(
			merge_layers([
				['default', default_layer],
				['user', layer],
			]),
		),
	);
}

// The shipped defaults alone, as a loaded policy: no user or project file.
export const shipped_policy = () =>
	load_policy({
		default: default_policy_path,
		user: '',
		project: '',
	});

let shipped: Guardrails | undefined;

// The shipped defaults alone.
export const default_guardrails = () =>
	(shipped ??= create_guardrails());
