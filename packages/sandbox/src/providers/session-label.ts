// Only agent sandboxes have a creating session. Probes and sandboxes
// created before this label was added belong in manual cleanup only.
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
