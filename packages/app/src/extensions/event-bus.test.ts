import type { ExtensionJson } from '@svarness/domain/extension-api';
import { expect, test } from 'vite-plus/test';
import { extension_event_bus } from './event-bus.ts';

function runtime() {
	const lifetime = new AbortController();
	const errors: string[] = [];

	const bus = extension_event_bus(lifetime.signal, (message) =>
		errors.push(message),
	);

	function connect(file: string, published = () => true) {
		const cleanup: (() => void)[] = [];
		const events = bus({ file, cleanup }, published);

		return {
			events,
			release() {
				for (const stop of cleanup.splice(0)) stop();
			},
		};
	}

	return { connect, lifetime, errors };
}

test('only extensions in the same runtime on the exact topic receive the JSON value', () => {
	const { connect } = runtime();
	const { events: sender } = connect('sender');
	const { events: receiver } = connect('receiver');
	const other = runtime().connect('receiver').events;
	const seen: ExtensionJson[] = [];
	const data = { results: [1, true, null, 'done'] };

	receiver.on('build', (value) => {
		seen.push(value);
	});
	other.on('build', () => {
		seen.push('other');
	});
	sender.emit('build:details', null);
	sender.emit('build', data);
	expect(seen).toEqual([data]);
	other.emit('build', false);
	expect(seen).toEqual([data, 'other']);
});

test('a listener can change its nested copy without affecting the sender or other listeners', () => {
	const { connect } = runtime();
	const { events: sender } = connect('sender');
	const data = [{ status: 'original' }];
	const seen: ExtensionJson[] = [];
	connect('first').events.on('state', (value) => {
		if (Array.isArray(value))
			Object.assign(value[0], { status: 'edited' });
		seen.push(value);
	});
	connect('second').events.on('state', (value) => {
		seen.push(value);
	});
	sender.emit('state', data);
	expect(data).toEqual([{ status: 'original' }]);
	data[0].status = 'later';
	expect(seen).toEqual([
		[{ status: 'edited' }],
		[{ status: 'original' }],
	]);
});

test('setup can subscribe but cannot send or receive until publication, with no replay', () => {
	const { connect } = runtime();
	const { events: live } = connect('live');
	let published = false;
	const { events: pending } = connect('pending', () => published);
	const seen: ExtensionJson[] = [];

	const record = (data: ExtensionJson) => {
		seen.push(data);
	};

	live.on('out', record);
	pending.on('in', record);
	live.emit('in', 'early');
	pending.emit('out', 'early');
	published = true;
	live.emit('in', 'incoming');
	pending.emit('out', 'outgoing');
	expect(seen).toEqual(['incoming', 'outgoing']);
});

test('cleanup revokes both methods and removes only the released file’s subscriptions', () => {
	const { connect } = runtime();
	const { events: peer } = connect('peer');
	const failed = connect('feature', () => false);
	const seen: ExtensionJson[] = [];

	const record = (value: ExtensionJson) => {
		seen.push(value);
	};

	failed.events.on('topic', record);
	failed.release();
	const retry = connect('feature');
	retry.events.on('topic', record);
	peer.on('topic', record);
	peer.emit('topic', 'both');
	retry.release();

	for (const { events } of [failed, retry]) {
		events.on('topic', record);
		events.emit('topic', 'stale');
	}

	peer.emit('topic', 'peer');
	expect(seen).toEqual(['both', 'both', 'peer']);
});

test('unsubscribe is independent and idempotent even after the topic is reused', () => {
	const { events } = runtime().connect('listener');
	let calls = 0;

	const count = () => {
		calls++;
	};

	const first = events.on('count', count);
	const second = events.on('count', count);
	first();
	events.emit('count', null);
	expect(calls).toBe(1);
	second();
	events.on('count', count);
	second();
	events.emit('count', null);
	expect(calls).toBe(2);
});

test('unsubscribing during delivery takes effect immediately; new listeners start on the next emit', () => {
	const { events } = runtime().connect('listener');
	const seen: string[] = [];

	const first = events.on('change', () => {
		first();
		second();
		events.on('change', () => {
			seen.push('new');
		});
	});

	const second = events.on('change', () => {
		seen.push('removed');
	});

	events.on('change', () => {
		seen.push('kept');
	});
	events.emit('change', null);
	expect(seen).toEqual(['kept']);
	events.emit('change', null);
	expect(seen).toEqual(['kept', 'kept', 'new']);
});

test('throws and rejections identify the listener and topic without blocking later handlers', async () => {
	const { connect, errors } = runtime();
	const { events: failing } = connect('broken.ts');
	const { events: healthy } = connect('healthy.ts');
	const pending = Promise.withResolvers<void>();
	let delivered = false;
	failing.on('change', () => {
		throw new Error('sync');
	});
	failing.on('change', () => pending.promise);
	healthy.on('change', () => {
		delivered = true;
	});
	healthy.emit('change', 42);
	expect(delivered).toBe(true);
	expect(errors).toEqual([
		expect.stringMatching(/change.*broken\.ts.*sync/),
	]);
	pending.reject(new Error('async'));
	await Promise.resolve();
	expect(errors[1]).toMatch(/change.*broken\.ts.*async/);
});

test('aborting mid-delivery silences the runtime before cleanup, including late rejections', async () => {
	const { connect, errors, lifetime } = runtime();
	const { events } = connect('first');
	const { events: other } = connect('second');
	const seen: string[] = [];
	events.on('stop', async () => {
		seen.push('first');
		lifetime.abort();
		throw new Error('late');
	});
	other.on('stop', () => {
		seen.push('second');
	});
	events.emit('stop', null);
	other.emit('stop', null);
	await Promise.resolve();
	expect(seen).toEqual(['first']);
	expect(errors).toEqual([]);
});
