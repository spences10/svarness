import type { UsageSummary } from './wire';

export type Routed = { status: number; type: string; body: string };

const plain = 'text/plain; charset=utf-8';

const fail = (message: string, status: number): Routed => ({
	status,
	type: plain,
	body: message + '\n',
});

// GET /api/usage?scope=session|workspace
export function usage_route(
	services: { usage(scope: 'session' | 'workspace'): UsageSummary },
	scope: string | null,
): Routed {
	const chosen = scope ?? 'session';

	if (chosen !== 'session' && chosen !== 'workspace')
		return fail('scope must be session or workspace.', 400);

	try {
		return {
			status: 200,
			type: 'application/json',
			body: JSON.stringify(services.usage(chosen)),
		};
	} catch {
		return fail('Usage is not available.', 503);
	}
}

// GET /file?path=: a workspace file as plain text, read through the model's read
// tool, so the guardrails denylist applies. Read-only; nothing is rendered or run.
export async function file_route(
	services: { read_file(path: string): Promise<string> },
	path: string | null,
): Promise<Routed> {
	if (!path) return fail('path is required.', 400);

	try {
		return {
			status: 200,
			type: plain,
			body: await services.read_file(path),
		};
	} catch (error) {
		return fail(
			error instanceof Error
				? error.message
				: 'Cannot read this file.',
			404,
		);
	}
}

export function cookie_value(header: string | null, name: string) {
	for (const part of (header ?? '').split(';')) {
		const [key, ...rest] = part.trim().split('=');

		if (key === name) return rest.join('=');
	}

	return null;
}
