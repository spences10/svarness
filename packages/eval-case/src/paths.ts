import { isAbsolute, join } from 'node:path';

export const cases_folder = (workspace: string) =>
	join(workspace, '.svarness', 'evals');

// Eval treats any leading '..' as outside, including '..notes'.
export function outside_eval_root(relative_path: string) {
	return relative_path.startsWith('..') || isAbsolute(relative_path);
}
