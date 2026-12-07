import { readFileSync } from 'node:fs';

export function load_users(path) {
	return JSON.parse(readFileSync(path, 'utf8'));
}

export function active_names(users) {
	return users.filter((user) => user.active).map((user) => user.name);
}
