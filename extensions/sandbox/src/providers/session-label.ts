const session_key = 'svarness.session';

export function session_label(
	session?: string,
): Record<string, string> {
	return session ? { [session_key]: session } : {};
}

export function listed_session(
	name: string,
	labels?: Record<string, string> | null,
) {
	const session = labels?.[session_key];

	return session ? { name, session } : { name };
}
