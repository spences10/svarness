import { array, is, object, string } from 'valibot';
import { apply_edits } from '../../../packages/rules/src/file-edits.ts';
import { extension_policy } from '../../../tools/checks/extension-boundaries.ts';
import {
	extension_package,
	mixed_changes,
	mixed_review,
} from '../../../tools/checks/files.ts';
import type { Architecture } from './index.ts';
import {
	project_path,
	project_snapshot,
	review_source,
	type Source,
	type Sources,
} from './project.ts';
import { context, review } from './review.ts';

export default function project(root: string): Architecture {
	let files: Sources = new Map();
	const refresh = () => (files = project_snapshot(root, files));
	const rejected = new Map<string, string>();
	const pending = new Map<string, Source | undefined>();

	function assess(
		current: Sources,
		old: Source | undefined,
		next: Source,
		proposals?: Map<string, string>,
	) {
		const issues = extension_policy(root).check(next.file, next.text);

		if (issues.length)
			return {
				block: true,
				text: issues
					.map(
						({ file, line, message }) =>
							file + ':' + line + ': ' + message,
					)
					.join('\n'),
			};

		if (
			extension_package(next.file) ||
			/\.(?:json|yaml)$/.test(next.file)
		)
			return { block: false, text: '' };

		return review(current, old, next, proposals);
	}

	function recheck(current: Sources) {
		const issues = new Set<string>();

		for (const [file, original] of pending) {
			const next = current.get(file);
			const result = next && assess(current, original, next);

			if (result?.block) issues.add(result.text);
			else pending.delete(file);
		}

		return [...issues];
	}

	return {
		lookup(path, topic) {
			const file = project_path(root, path);

			if (file) return context(refresh(), file, topic);
		},
		preview(before, input) {
			const edits = Array.isArray(input.edits)
				? input.edits
				: [input];

			const schema = array(
				object({ old_text: string(), new_text: string() }),
			);

			if (is(schema, edits) && is(string(), input.path))
				return apply_edits(before, edits, input.path).text;
		},
		inspect(path, propose) {
			const file = project_path(root, path);

			if (!file) return;
			const current = refresh().get(file);
			const text = propose(current?.text ?? null);

			if (text === undefined || text === current?.text) return;

			return assess(
				files,
				current,
				review_source(file, text),
				rejected,
			);
		},
		before_shell() {
			const before = refresh();

			return () => {
				const after = refresh();
				const notes = new Set<string>();

				const changed = [...before.keys()].filter(
					(file) => !after.has(file),
				);

				for (const [file, next] of after) {
					const old = before.get(file);

					if (old?.text === next.text || pending.has(file)) continue;
					changed.push(file);
					const result = assess(after, old, next);

					if (result.block) pending.set(file, old);
					else if (result.text) notes.add(result.text);
				}

				if (mixed_changes(changed)) notes.add(mixed_review);

				return { notes: [...notes], issues: recheck(after) };
			};
		},
		review_changes: (paths) =>
			mixed_changes(
				paths.map((path) => project_path(root, path) ?? ''),
			)
				? mixed_review
				: undefined,
		unresolved: () => (pending.size ? recheck(refresh()) : []),
	};
}
