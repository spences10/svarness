import { array, is, object, string } from 'valibot';
import { apply_edits } from '../../../packages/rules/src/file-edits.ts';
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

	function recheck(current: Sources) {
		const issues = new Set<string>();

		for (const [file, original] of pending) {
			const next = current.get(file);
			const result = next && review(current, original, next);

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

			return review(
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

				for (const [file, next] of after) {
					const old = before.get(file);

					if (old?.text === next.text || pending.has(file)) continue;
					const result = review(after, old, next);

					if (result.block) pending.set(file, old);
					else if (result.text) notes.add(result.text);
				}

				return { notes: [...notes], issues: recheck(after) };
			};
		},
		unresolved: () => (pending.size ? recheck(refresh()) : []),
	};
}
