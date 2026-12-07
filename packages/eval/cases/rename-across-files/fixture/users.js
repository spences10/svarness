const users = [
	{ id: 1, name: 'Ada' },
	{ id: 2, name: 'Grace' },
];

export function fetch_user(id) {
	return users.find((user) => user.id === id) ?? null;
}
