import { dirname } from 'node:path';
import ts from 'typescript6';
import { declaration_findings } from '../../../tools/checks/declarations.ts';
import { declaration_exempt } from '../../../tools/checks/drift-policy.ts';
import { test_file } from '../../../tools/checks/files.ts';
import { prefix_group_issues } from '../../../tools/checks/layout.ts';
import {
	line_count,
	lowered,
	size_issues,
} from '../../../tools/checks/size.ts';
import {
	owners,
	siblings,
	review_source,
	type Source,
	type Sources,
} from './project.ts';

const exemptions = new Map(
	declaration_exempt.map(({ name, paths }) => [name, new Set(paths)]),
);

export function context(files: Sources, file: string, topic: string) {
	const current = files.get(file);
	const lengths = current?.sizes() ?? [];

	return [
		'Apply .agents/skills/whole-project/SKILL.md and .agents/skills/one-source/SKILL.md. Check the likely owners and their callers. A name match alone is not a shared rule. Check whether related files belong in one folder.',
		...lengths.map(
			({ label, lines, limit }) =>
				`${label}: ${lines} lines (limit ${limit}). Which responsibility belongs elsewhere?`,
		),
		`Beside ${file}: ${siblings(files, file).join(', ') || 'no siblings'}`,
		...owners(files, topic),
	].join('\n');
}

function layout(files: Sources, file: string) {
	const siblings = [...files.keys()].filter(
		(p) => p !== file && dirname(p) === dirname(file),
	);

	const existing = prefix_group_issues(siblings);

	return prefix_group_issues([...siblings, file]).flatMap(
		({ message }) =>
			existing.some((item) => item.message === message)
				? []
				: [message],
	);
}

function conflicts(
	files: Sources,
	added: ReturnType<Source['names']>,
) {
	if (!added.length) return [];
	const { file } = added[0];
	const names = new Set(added.map((item) => item.name));
	const declared = [...added];

	for (const entry of files.values()) {
		if (entry.file === file) continue;

		for (const item of entry.names()) {
			if (names.has(item.name)) declared.push(item);
		}
	}

	return declaration_findings(declared, exemptions).flatMap((item) =>
		item.file === file ? [item.message] : [],
	);
}

// Identical steps can be intentional (or mid-move). Show the source to
// inspect rather than making the author change tokens to satisfy a score.
function copied_steps(files: Sources, before: Source, next: Source) {
	const old = new Set(before.windows().map((w) => w.key));

	const added = new Map(
		next
			.windows()
			.flatMap((w) =>
				old.has(w.key) ? [] : [[w.key, w.line] as const],
			),
	);

	if (!added.size) return;

	for (const entry of files.values()) {
		if (
			entry.file === next.file ||
			test_file.test(entry.file) !== test_file.test(next.file)
		)
			continue;
		const match = entry.windows().find((w) => added.has(w.key));

		if (match)
			return `${next.file}:${added.get(match.key)} repeats code at ${entry.file}:${match.line}. Inspect that implementation before keeping both.`;
	}
}

// A retry of the rejected code with comments or whitespace removed is
// still the same proposal. Don't turn token count into a second size limit.
function proposal_tokens(text: string) {
	const scanner = ts.createScanner(
		ts.ScriptTarget.Latest,
		true,
		ts.LanguageVariant.Standard,
		text,
	);

	const parts: string[] = [];

	while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken)
		parts.push(scanner.getTokenText());

	return JSON.stringify(parts);
}

export function review(
	files: Sources,
	original: Source | undefined,
	next: Source,
	rejected?: Map<string, string>,
) {
	const { file, text } = next;
	const before = original ?? review_source(file, '');
	const previous = before.sizes();
	const sizes = next.sizes();

	const budget = Object.fromEntries(
		previous.map(({ key, lines }) => [key, lines]),
	);

	// Shrinking needs no bookkeeping mid-edit. Never write the baseline.
	const problems = size_issues(sizes, lowered(sizes, budget)).map(
		(issue) => issue.message,
	);

	// Remember rejected proposals, not changes already applied by the shell.
	if (problems.length) rejected?.set(file, proposal_tokens(text));
	else if (
		rejected?.has(file) &&
		rejected.get(file) === proposal_tokens(text)
	)
		problems.push(
			'Only comments or formatting changed since the rejected edit. Reconsider where the new behaviour belongs.',
		);

	if (!original) problems.push(...layout(files, file));

	const known = new Map(
		before.names().map((item) => [item.name, item.exported]),
	);

	const added = next
		.names()
		.filter((item) => known.get(item.name) !== item.exported);

	problems.push(...conflicts(files, added));

	if (problems.length)
		return {
			block: true,
			text: `${file}: ${problems.join('\n')}\nUse review_architecture to inspect existing owners and sibling files.`,
		};

	const notes: string[] = [];
	const copy = copied_steps(files, before, next);

	if (copy) notes.push(copy);

	for (const { name } of added) {
		const [candidate] = owners(files, name, file);

		if (!candidate) continue;
		notes.push(
			`Before keeping ${name}, compare ${candidate}. Do they own the same rule?`,
		);
		break;
	}

	if (previous.length || sizes.length) {
		const changes = sizes.flatMap(({ key, label, lines }) =>
			key !== file && budget[key] !== lines
				? [`${label} ${budget[key]} → ${lines}`]
				: [],
		);

		notes.push(
			`${file}: ${[`${line_count(before.text)} → ${line_count(text)} lines`, ...changes].join(', ')}. Check what moved and what grew at the destination.`,
		);
	}

	return { block: false, text: notes.join('\n') };
}
