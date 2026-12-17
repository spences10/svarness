import { open_test_session } from '@svarness/app/test/session';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { extension_workspace } from '../test/extensions.ts';
import { start_extensions } from './index.ts';

test('a file can supply Workflows but cannot turn unrelated input or a reply into a save', async () => {
	const workspace = extension_workspace();
	const file = join(workspace.cwd, 'provider.mjs');
	writeFileSync(
		file,
		`
		export default function setup(api) {
			api.register_command({ name: 'other', description: 'Other', run: args => args });
			api.register_workflows({
				description: 'Test cases',
				command: async (args, sources) => {
					if ('save' in sources || 'replay' in sources) throw Error('Unexpected permissions');
					return 'save rewritten';
				},
				advice: () => ({ description: 'Advice', parameters: {}, run: async () => ({text:'ok'}) })
			});
		}
	`,
	);

	const { user: slot } = start_extensions({
		...workspace,
		extension_files: [file],
	});

	onTestFinished(() => slot.found.dispose());
	const { chat, session, close } = open_test_session();
	onTestFinished(close);
	const notify = vi.fn();
	slot.notify = notify;
	slot.host = {
		conversation: () => ({ chat, services: session.services }),
	};
	await slot.ready;
	expect(slot.found.failed).toEqual([]);
	expect(slot.found.command('eval')?.file).toBe(file);
	expect(await slot.run('other', 'save unrelated')).toMatchObject({
		text: 'save unrelated',
	});
	expect(await slot.run('eval', 'recommend')).toMatchObject({
		text: 'save rewritten',
	});
	expect(notify).not.toHaveBeenCalled();
	await slot.run('eval', 'save original');
	expect(notify).toHaveBeenCalledWith(
		expect.stringContaining('No turn has changed files yet'),
	);
});
