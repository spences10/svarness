import type { Mail } from 'svarness';
import { expect, test } from 'vite-plus/test';
import { agent_argument } from './extension.ts';
import { Mailbox } from './mailbox.ts';

test('/agents accepts one optional name', () => {
	expect(agent_argument('')).toBeUndefined();
	expect(agent_argument(' docs ')).toBe('docs');
	expect(() => agent_argument('a b')).toThrow('Usage');
});

test('delivery receipts are per recipient and only changes are saved', () => {
	const changes: string[] = [];

	const mailbox = new Mailbox({
		load: () => [],
		save(mail, { recipient, outcome }) {
			changes.push(`${mail.id}:${recipient}:${outcome}`);
		},
	});

	const mail = mailbox.post({
		from: 'a',
		to: 'all',
		kind: 'message',
		text: 'Ready?',
	});

	const receipt = mailbox.receipt(mail, 'b');
	receipt('queued');
	receipt('queued');
	mailbox.receipt(mail, 'c')('inbox');
	receipt('steer');
	expect(changes).toEqual([
		'm1:b:queued',
		'm1:c:inbox',
		'm1:b:steer',
	]);
	expect(mail.deliveries).toEqual([
		{ recipient: 'b', outcome: 'steer' },
		{ recipient: 'c', outcome: 'inbox' },
	]);
});

test('restoring a mailbox keeps reply links and does not redeliver pending mail', () => {
	const saved: Mail = {
		id: 'm7',
		from: 'b',
		to: 'a',
		text: 'Yes',
		kind: 'message',
		time: 1,
		reply_to: 'm2',
		deliveries: [{ recipient: 'a', outcome: 'queued' }],
	};

	const mailbox = new Mailbox({
		load: () => [saved],
		save() {
			throw new Error('Unexpected delivery');
		},
	});

	expect(mailbox.get('m7')).toMatchObject({
		reply_to: 'm2',
		deliveries: [{ recipient: 'a', outcome: 'unconfirmed' }],
	});
	expect(
		mailbox.post({
			from: 'a',
			to: 'b',
			kind: 'message',
			text: 'Thanks',
		}).id,
	).toBe('m8');
});
