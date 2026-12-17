import { agent_chat } from '@svarness/app/agent/agent.svelte';
import { until } from '@svarness/test-support';
import { join } from 'node:path';
import { expect } from 'vite-plus/test';
import { extension_workspace } from '../test/extensions.ts';
import { room_host, room_test as test } from '../test/room.ts';

test('a reply becomes a decision, notifies dependent work and stays linked after resume', async () => {
	const file = join(extension_workspace().cwd, 'state.db');
	const lead = await room_host(true, file);
	const peer = await room_host(true, file);
	lead.services.rename_session('lead');
	peer.services.rename_session('api');
	lead.connect();
	peer.connect();
	const id = lead.services.current_session();
	const reviewer = peer.services.current_session();
	const { keys, frame, dispose } = await lead.render(110);
	await lead.room('release');
	const room = lead.store.active(id)!;
	const agent = lead.team.spawn({ name: 'docs', task: 'wait' });
	await until(() => agent.status === 'idle');
	const writer = lead.saves.session_of(agent.name);
	lead.store.invite(room, {
		id: writer,
		kind: 'agent',
		name: 'docs',
		alias: 'docs',
		workspace: '/project',
		owner: id,
	});
	lead.store.invite(room, {
		id: reviewer,
		kind: 'session',
		name: 'api',
		alias: 'api',
		workspace: '/project',
	});
	await peer.room('release');

	async function pick(filter: string) {
		await keys.typeText(filter);
		await frame('› ' + filter);
		keys.pressEnter();
	}

	expect(await lead.room('plan goal Ship')).toContain('Plan updated');
	const ask = lead.room('plan question Format?');
	await frame('Choose owner');
	await pick('@api');
	expect(await ask).toContain('@api: sent');
	const task = lead.room('plan task Write guide');
	await frame('Choose owner');
	await pick('@docs');
	await frame('Dependencies');
	await pick('Format?');
	await frame('✓ Format?');
	keys.pressEnter();
	expect(await task).toContain('@docs: sent');
	await until(() => agent.status === 'idle');
	const [goal, question, work] = lead.store.history(room);
	expect(work.metadata).toMatchObject({
		owner: writer,
		depends: [question.id],
	});
	const other = await peer.render(44);
	const answer = peer.room('reply JSON');
	await other.frame('Reply · release');
	await other.keys.typeText('Format');
	await other.frame('Format?');
	other.keys.pressEnter();
	expect(await answer).toContain('sent');
	const view = peer.room('plan');
	await other.frame('Open · @api · Format?');
	const resolve = lead.room('plan decide');
	await frame('Choose question or decision');
	keys.pressEnter();
	await frame('Use a reply');
	keys.pressEnter();
	expect(await resolve).toContain('@docs: sent');
	await other.frame('Review · @docs · Write guide');
	await other.frame('decision · @api · JSON');
	const change = lead.room('plan decide YAML');
	await frame('Choose question or decision');
	keys.pressEnter();
	expect(await change).toContain('@docs: sent');
	await other.frame('decision · @api · YAML');
	other.keys.pressEscape();
	await view;
	await until(() => agent.status === 'idle');

	const updates = agent_chat(agent)!.messages.filter((m) =>
		m.text.includes('YAML'),
	);

	expect(updates).toHaveLength(1);
	expect(updates[0].text).toContain('Original: Format?');
	const [, , , reply, decision, changed] = peer.store.history(room);
	expect(reply.reply_to).toBe(question.id);
	expect(decision.reply_to).toBe(reply.id);
	expect(changed.reply_to).toBe(decision.id);
	expect(changed.metadata).toMatchObject({ item: question.id });
	expect(goal.sender).toBe(id);
	await dispose();
	lead.dispose();
	await other.dispose();
	peer.dispose();

	const resumed = await room_host(true, file);
	resumed.services.resume_session(id);
	const ui = await resumed.render(110);
	const before = resumed.chat.messages.length;
	const plan = resumed.room('plan');
	await ui.frame('Review · @docs');
	ui.keys.pressArrow('down');
	ui.keys.pressEnter();
	await ui.frame('Proposed by @api: JSON');
	await ui.frame('YAML');
	ui.keys.pressEscape();
	ui.keys.pressEscape();
	await plan;
	expect(resumed.chat.messages).toHaveLength(before);
	expect(resumed.turns()).toBe(0);
});
