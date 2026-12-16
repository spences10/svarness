import { dirname, resolve } from 'node:path';
import * as v from 'valibot';

// Discovery reads the directory each turn. Register its path, not a snapshot of its contents.
export function registered_skills(file: string, path: string) {
	if (!v.is(v.string(), path) || !path.trim() || path.includes('\0'))
		throw new Error('Invalid skills directory.');

	return resolve(dirname(file), path);
}
