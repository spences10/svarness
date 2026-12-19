import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { default_auth_path } from './access/auth-file.ts';

export const default_role =
	"You are a coding assistant working in the user's project.";

export const role_path = () =>
	join(dirname(default_auth_path()), 'role.md');

export function read_role(path: string): string | undefined {
	try {
		return readFileSync(path, 'utf8');
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
		)
			return undefined;
		throw error;
	}
}

export function save_role(
	path: string,
	text: string,
	create: boolean,
) {
	if (create) mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text, { flag: create ? 'wx' : 'w' });
}
