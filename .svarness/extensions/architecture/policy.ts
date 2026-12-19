import {
	owners,
	project_path,
	project_snapshot,
	siblings,
	type Sources,
} from './project.ts';

export default function project(root: string) {
	let files: Sources = new Map();

	return {
		lookup(path: string, topic: string) {
			const file = project_path(root, path);

			if (!file) return;
			files = project_snapshot(root, files);
			const lengths = files.get(file)?.sizes() ?? [];

			return [
				...lengths.map(
					({ label, lines, limit }) =>
						`${label}: ${lines} lines (limit ${limit}).`,
				),
				`Beside ${file}: ${siblings(files, file).join(', ') || 'no siblings'}`,
				...owners(files, topic),
			].join('\n');
		},
	};
}
