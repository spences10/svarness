import { bind_model } from '@svarness/model';
import {
	assistant_message,
	model_info,
	tool_call,
} from '@svarness/model/testing';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { headless_turn } from './turn.ts';

async function run_scripts(dir: string, scripts: string[]) {
	const results: string[] = [];
	let next = 0;

	const turn = await headless_turn(
		dir,
		'inspect',
		{
			name: 'offline',
			create: (tools) =>
				bind_model(async (build) => {
					const last = build(model_info).messages.at(-1);

					if (last?.role === 'toolResult') {
						const block = last.content[0];

						if (block?.type === 'text') results.push(block.text);
					}

					const code = scripts[next++];

					return assistant_message(
						code
							? [tool_call(`s${next}`, 'codemode', { code })]
							: 'Done',
					);
				}, tools),
		},
		{
			rounds: scripts.length,
			timeout_ms: 10_000,
			session_id: 'same-id',
			workspace_label: dir,
			tools: 'read',
		},
	);

	expect(turn.error).toBeUndefined();

	return results;
}

test('script writes survive tool rounds, not failed scripts or a new conversation', async () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'eval-script-'));
	const load = `return load('rows')?.length ?? 'empty'`;

	const results = await run_scripts(dir.path, [
		`store('rows', [1, 2, 3]); return 'stored'`,
		`store('rows', []); throw Error('discard')`,
		load,
	]);

	expect(results).toEqual([
		'stored',
		expect.stringContaining('discard'),
		'3',
	]);
	expect(await run_scripts(dir.path, [load])).toEqual(['empty']);
});

test('a script can retrieve output outside the preview only within this conversation', async () => {
	using dir = mkdtempDisposableSync(join(tmpdir(), 'eval-context-'));
	const search = `return tools.context_search({query:'markerxyz'})`;

	const [preview, found, tail] = await run_scripts(dir.path, [
		`return 'row\\n'.repeat(6000) + 'markerxyz'`,
		search,
		`const hit = await tools.context_search({query:'markerxyz'});
		 const text = await tools.context_get({id:hit.split(' ')[0]});
		 return text.slice(-9)`,
	]);

	expect(preview).toContain('context source');
	expect(preview).not.toContain('markerxyz');
	expect(found).toContain('markerxyz');
	expect(tail).toBe('markerxyz');
	expect(await run_scripts(dir.path, [search])).toEqual([
		'No matches.',
	]);
});
