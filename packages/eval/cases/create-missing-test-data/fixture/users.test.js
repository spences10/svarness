import { expect, test } from 'bun:test';
import { active_names, load_users } from './users.js';

const path = new URL('./data/users.json', import.meta.url).pathname;

test('loads the users', () => {
	expect(load_users(path).map((user) => user.name)).toEqual([
		'Ada',
		'Grace',
		'Linus',
	]);
});

test('lists the active users', () => {
	expect(active_names(load_users(path))).toEqual(['Ada', 'Linus']);
});
