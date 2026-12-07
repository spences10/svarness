import { fetch_user } from './users.js';

export function greet_user(id) {
	const user = fetch_user(id);

	return user ? `Hello, ${user.name}!` : 'Hello, stranger!';
}
