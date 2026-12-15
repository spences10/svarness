import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vite-plus/test';
import { start_fake_oauth_server } from '../fake-oauth-server.ts';
import { mcp_auth_path } from '../oauth-store.ts';
import { McpSession } from '../session.ts';

export {
	start_fake_oauth_server,
	type FakeOAuthServer,
} from '../fake-oauth-server.ts';

export function oauth_dir() {
	const dir = mkdtempSync(join(tmpdir(), 'mcp-oauth-'));
	onTestFinished(() => rmSync(dir, { recursive: true, force: true }));

	return dir;
}

// Fresh sessions share only this test's config and stored sign-ins.
export async function oauth_fixture() {
	const dir = oauth_dir();
	const auth_path = join(dir, 'auth.json');
	const user = join(dir, 'mcp.json');
	const project = join(dir, 'project.json');
	const server = await start_fake_oauth_server();

	onTestFinished(() => server.stop());
	writeFileSync(
		user,
		JSON.stringify({
			mcpServers: {
				remote: { url: server.url, oauth: { scope: 'tools' } },
				local: { command: 'unused', enabled: false },
			},
		}),
	);

	const create = (trusted = false) =>
		new McpSession({
			cwd: dir,
			files: { user, project },
			env: {},
			trusted: () => trusted,
			oauth_path: mcp_auth_path(auth_path),
		});

	return { create, auth_path, project };
}

export async function oauth_session() {
	const { create, auth_path, project } = await oauth_fixture();

	async function start(trusted = false) {
		const session = create(trusted);
		onTestFinished(() => session.stop());
		await session.start();

		return session;
	}

	return { session: await start(), start, auth_path, project };
}
