import { expect, test } from 'bun:test';
import { find_user, user_label } from './users';

test('finds a user', () => {
	expect(find_user(2)?.name).toBe('Grace');
});

test('labels a user', () => {
	expect(user_label(1)).toBe('Ada <ada@analytical.example>');
});

test('labels a missing user', () => {
	expect(user_label(9)).toBe('unknown user');
});
