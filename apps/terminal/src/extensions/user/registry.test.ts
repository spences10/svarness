import { open_test_session } from '@svarness/app/test/session';
import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/app/questions';
import type { ExtraTool } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionKeyEvent,
	ExtensionStorage,
} from '@svarness/domain/extension-api';
import { flushSync } from 'svelte';
import { toStore } from 'svelte/store';
import { expect, onTestFinished, test } from 'vite-plus/test';
import { UserSlot } from './index.ts';
import { UserExtensions } from './registry.ts';

const offered = (name: string): ExtraTool => ({
	name,
	description: name,
	parameters: { type: 'object' },
	run: async () => ({ text: name }),
});

test('a dynamic tool list replaces only its owner and rejects the whole update on a clash', async () => {
	const registry = new UserExtensions();
	let active!: ExtensionApi;
	await registry.register((api) => {
		api.register_tool_source(['reserved'], () => []);
		api.register_tool(offered('other'));
	});
	await registry.register((api) => {
		active = api;
		api.register_tool(offered('default'));
		api.register_tools([offered('old')]);
	});
	const names = () => registry.tools.map((tool) => tool.name);
	expect(names()).toEqual(['other', 'old']);

	for (const clash of ['read', 'reserved', 'other', 'new']) {
		expect(() =>
			active.register_tools([offered('new'), offered(clash)]),
		).toThrow(`Tool name "${clash}" is already taken.`);
		expect(names()).toEqual(['other', 'old']);
	}

	const fresh = [offered('old'), offered('new')];
	active.register_tools(fresh);
	fresh[0].name = 'read';
	fresh.pop();
	active.register_tool(offered('extra'));
	expect(names()).toEqual(['other', 'old', 'new', 'extra']);
	active.register_tools([]);
	expect(names()).toEqual(['other']);
});

test('a source reserves names without reading, then offers a fresh, complete snapshot or nothing', async () => {
	const registry = new UserExtensions();
	const messages: string[] = [];
	registry.notify = (message) => messages.push(message);
	const reserved = ['first', 'second'];
	let current: ExtraTool[] = [];
	let reads = 0;
	let live!: ExtensionApi;
	await registry.register((api) => {
		live = api;
		api.register_tool_source(reserved, () => {
			reads++;

			return current;
		});
	}, 'service');
	reserved.push('undeclared');
	live.register_tools([offered('fixed')]);
	expect(() => live.register_tool(offered('first'))).toThrow(
		'already taken',
	);

	for (const clash of ['read', 'second', 'fixed', 'fresh'])
		await expect(
			registry.register((api) =>
				api.register_tool_source(['fresh', clash], () => []),
			),
		).rejects.toThrow(`Tool name "${clash}" is already taken.`);
	expect(reads).toBe(0);
	const names = () => registry.tools.map((tool) => tool.name);
	expect(names()).toEqual(['fixed']);
	current = [offered('first')];
	const turn = registry.tools;
	current[0].name = 'second';
	expect(turn.map((tool) => tool.name)).toEqual(['fixed', 'first']);
	expect(names()).toEqual(['fixed', 'second']);

	for (const invalid of ['second', 'undeclared', 'read']) {
		current = [offered('second'), offered(invalid)];
		expect(names()).toEqual(['fixed']);
		expect(messages.at(-1)).toContain('service');
		expect(messages.at(-1)).toContain(invalid);
	}

	current = [offered('first')];
	expect(names()).toEqual(['fixed', 'first']);
});

test('an async source rechecks reservations at publication', async () => {
	const registry = new UserExtensions();
	const setup = Promise.withResolvers<void>();

	const pending = registry.register((api) => {
		api.register_tool_source(['fresh', 'late'], () => []);

		return setup.promise;
	});

	await registry.register((api) =>
		api.register_tool(offered('late')),
	);
	setup.resolve();
	await expect(pending).rejects.toThrow('already taken');
	await registry.register((api) =>
		api.register_tool(offered('fresh')),
	);
	expect(registry.tools.map((tool) => tool.name)).toEqual([
		'late',
		'fresh',
	]);
});

test('skill directories publish only after setup and cannot be registered later', async () => {
	const registry = new UserExtensions();
	const setup = Promise.withResolvers<void>();
	let live!: ExtensionApi;

	const pending = registry.register((api) => {
		live = api;
		api.register_skills('skills');

		return setup.promise;
	}, '/extensions/review.mjs');

	let dirs: string[] = [];

	const stop = toStore(() => registry.skill_dirs).subscribe(
		(current) => {
			dirs = current;
		},
	);

	expect(dirs).toEqual([]);
	setup.resolve();
	await pending;
	flushSync();
	expect(() => live.register_skills('late')).toThrow('during setup');
	expect(dirs).toEqual(['/extensions/skills']);
	registry.dispose();
	flushSync();
	stop();
	expect(dirs).toEqual([]);
});

test('ready waits for mount and successful publication, including late setups, and isolates errors', async () => {
	const slot = new UserSlot({ cwd: '.', auth_path: 'auth.json' });
	const { found } = slot;
	const context = (source: string) => slot.context(undefined, source);
	const errors: string[] = [];
	slot.notify = (message) => errors.push(message);
	const ready: string[] = [];

	const register = (api: ExtensionApi) => {
		api.on('ready', (ctx) => {
			ready.push(ctx.cwd);
			ctx.set_status('ready');
		});
	};

	await found.register((api) => {
		api.on('ready', async () => {
			throw new Error('failed ready');
		});
		register(api);
	}, 'first');
	const setup = Promise.withResolvers<void>();

	const pending = found.register((api) => {
		register(api);

		return setup.promise;
	}, 'late');

	expect(ready).toEqual([]);
	found.ready(context);
	found.ready(context);
	expect(ready).toEqual(['.']);
	expect(slot.status.get('first')).toBe('ready');
	setup.resolve();
	await pending;
	expect(slot.status.get('late')).toBe('ready');
	expect(errors[0]).toContain('failed ready');
	await expect(
		found.register((api) => {
			register(api);
			throw new Error('setup failed');
		}, 'bad'),
	).rejects.toThrow('setup failed');
	const scratch = new UserExtensions();
	await scratch.register(register);
	scratch.dispose();
	scratch.ready(context);
	expect(ready).toEqual(['.', '.']);
});

function mounted_registry() {
	const { session, close } = open_test_session();

	const slot = new UserSlot({
		cwd: '/project',
		auth_path: 'auth.json',
	});

	const { found } = slot;
	onTestFinished(() => {
		found.dispose();
		close();
	});
	const errors: string[] = [];
	slot.notify = (text) => errors.push(text);
	found.session = session.session_start;
	found.ready((source) => slot.context(found.signal, source));

	return { session, found, errors };
}

test('a start listener registered by another extension during delivery runs once per session', async () => {
	const { session, found } = mounted_registry();
	const seen: string[] = [];
	let subscribe: (() => void) | undefined;
	await found.register((api) => {
		api.on('session_start', () => {
			subscribe?.();
			subscribe = undefined;
		});
	});
	await found.register((api) => {
		subscribe = () =>
			api.on('session_start', ({ id }) => {
				seen.push(id);
			});
	});
	session.services.new_session();
	const first = session.services.current_session();
	session.services.new_session();
	expect(seen).toEqual([first, session.services.current_session()]);
});

test('late extensions initialize storage before start, including subscriptions made in ready', async () => {
	const { found } = mounted_registry();
	const seen: unknown[] = [];
	await found.register((api) => {
		let storage: ExtensionStorage | undefined;
		api.on('session_start', () => {
			seen.push(storage?.get('status'));
		});
		api.on('ready', (ctx) => {
			api.on('session_start', () => {
				seen.push('from ready');
			});
			storage = ctx.storage;
			storage.set('status', 'initialized');
			seen.push('ready');
		});
	});
	expect(seen).toEqual(['ready', 'initialized', 'from ready']);
});

test('session events reach published bus listeners across switches but not after unload', async () => {
	const { session, found } = mounted_registry();
	const seen: unknown[] = [];
	const setup = Promise.withResolvers<void>();
	let sender!: ExtensionApi['events'];

	await found.register((api) => {
		sender = api.events;
		api.on('session_start', ({ id }) => sender.emit('current', id));
		api.on('session_end', ({ reason }) =>
			sender.emit('current', reason),
		);
	});

	const pending = found.register((api) => {
		api.events.on('current', (id) => {
			seen.push(id);
		});

		return setup.promise;
	});

	session.services.new_session();
	expect(seen).toEqual([]);
	setup.resolve();
	await pending;
	session.services.new_session();
	found.dispose();
	sender.emit('current', 'stale');
	expect(seen).toEqual([
		'switch',
		session.services.current_session(),
	]);
});

test('late session listeners see only the active session and failures do not interrupt delivery', async () => {
	const { session, found, errors } = mounted_registry();
	const seen: string[] = [];
	const setup = Promise.withResolvers<void>();
	let late!: ExtensionApi;

	const register = (api: ExtensionApi) => {
		api.on('session_start', ({ id }) => {
			seen.push(id);
		});
		api.on('session_end', ({ reason }) => {
			seen.push(reason);
		});
	};

	await expect(
		found.register((api) => {
			register(api);
			throw new Error('bad setup');
		}),
	).rejects.toThrow('bad setup');

	const pending = found.register((api) => {
		late = api;
		api.on('session_start', async () => {
			throw new Error('failed start');
		});
		api.on('session_end', () => {
			throw new Error('failed end');
		});
		register(api);

		return setup.promise;
	}, 'late.ts');

	session.services.new_session();
	expect(seen).toEqual([]);
	setup.resolve();
	await pending;
	const current = session.services.current_session();
	late.on('session_start', (event) => {
		seen.push('late ' + event.id);
	});
	expect(seen).toEqual([current, 'late ' + current]);
	session.dispose();
	found.dispose();
	expect(seen).toEqual([current, 'late ' + current, 'dispose']);
	expect(errors).toEqual([
		expect.stringContaining('late.ts: Error: failed start'),
		expect.stringContaining('late.ts: Error: failed end'),
	]);
});

test('tool UI is scoped to a published extension and requires a live signal', async () => {
	const slot = new UserSlot({ cwd: '.', auth_path: 'auth.json' });

	const registry = new UserExtensions(
		'/workspace',
		undefined,
		undefined,
		'/config',
	);

	const { signal } = new AbortController();
	const ui = slot.context(signal, 'owner').ui;
	const calls: string[] = [];
	registry.ui = (source, turn) => {
		calls.push(source);
		expect(turn).toBe(signal);

		return ui;
	};

	let live!: ExtensionApi;
	await registry.register((api) => {
		live = api;
		expect(api.config_dir).toBe('/config');
		expect(() => api.ui(signal)).toThrow('unavailable');
	}, 'owner');
	expect(live.ui(signal)).toBe(ui);
	expect(() => live.ui(AbortSignal.abort())).toThrow();
	registry.dispose();
	expect(() => live.ui(signal)).toThrow('unavailable');
	expect(calls).toEqual(['owner']);
});

function trust_registry() {
	const questions = new Questions();

	const trust = new ProjectTrust({
		cwd: '/code',
		questions,
		store: { saved: () => undefined, save: () => {} },
		setting: () => 'ask',
	});

	const decide = async (label: string) => {
		trust.ask('Change?', true);
		const changed = Promise.withResolvers<void>();
		const stop = trust.listen(changed.resolve);
		questions.answer(questions.pending!.id, {
			kind: 'answered',
			picked: [label],
		});
		await changed.promise;
		stop();
	};

	return {
		registry: new UserExtensions('/code', undefined, trust),
		questions,
		decide,
	};
}

test('only published extensions receive trust changes, including the latest decision made during setup', async () => {
	const { registry, decide } = trust_registry();
	const waiting = Promise.withResolvers<void>();
	const changes: boolean[] = [];
	const errors: string[] = [];
	registry.notify = (text) => errors.push(text);
	let saved!: ExtensionApi;

	const setup = registry.register((api) => {
		saved = api;
		api.on('project_trust', () => {
			throw new Error('bad handler');
		});
		api.on('project_trust', (trusted) => {
			changes.push(trusted);
			api.register_tools(api.trusted() ? [offered('project')] : []);
		});

		return waiting.promise;
	}, 'example.ts');

	await decide('Trust this session only');
	expect(changes).toEqual([]);
	waiting.resolve();
	await setup;
	expect(registry.tools.map((tool) => tool.name)).toEqual([
		'project',
	]);
	expect(errors[0]).toContain('example.ts');
	await decide('Do not trust');
	expect(registry.tools).toEqual([]);
	registry.dispose();
	await decide('Trust this session only');
	expect(saved.trusted()).toBe(false);
	expect(changes).toEqual([true, false]);
});

test('a late setup rechecks names before publishing, then cannot change live tools or request trust', async () => {
	const { registry, questions } = trust_registry();
	let stale!: ExtensionApi;
	const wait = Promise.withResolvers<void>();
	let released = 0;

	const pending = registry.register(async (api) => {
		stale = api;
		api.on_dispose(() => released++);
		api.register_tools([offered('clash')]);
		api.request_trust('Read local tools.');
		await wait.promise;
	});

	expect(registry.tools).toEqual([]);
	await registry.register((api) =>
		api.register_tool(offered('clash')),
	);
	wait.resolve();
	await expect(pending).rejects.toThrow('already taken');
	expect(released).toBe(1);
	stale.register_tools([offered('late')]);
	stale.request_trust('Failed.');
	expect(questions.pending).toBeUndefined();
	expect(registry.tools.map((tool) => tool.name)).toEqual(['clash']);
});

test('an unclaimed tap reaches only press listeners, and blur clears the press even if a handler fails', async () => {
	const slot = new UserSlot({ cwd: '.', auth_path: 'auth.json' });
	const { found } = slot;
	const seen: string[] = [];
	slot.notify = (message) => seen.push(message);

	const key = (kind: ExtensionKeyEvent['kind']) =>
		found.key(
			{ kind, name: 'space', ctrl: false, meta: false, shift: false },
			(source) => slot.context(undefined, source),
		);

	await found.register((api) => {
		api.on('key', ({ kind }) => {
			seen.push(kind);
		});
		api.on('blur', () => {
			throw new Error('blur failed');
		});
		api.on('blur', () => seen.push('blur'));
		api.on_dispose(() => seen.push('cleanup'));
	});
	expect(key('release')).toBe(false);
	expect(key('press')).toBe(false);
	await found.register((api) =>
		api.on('key', () => {
			seen.push('late');
		}),
	);
	expect(key('repeat')).toBe(false);
	expect(key('release')).toBe(false);
	expect(key('release')).toBe(false);
	expect(seen).toEqual(['press', 'repeat', 'release']);
	key('press');
	found.blur();
	expect(key('repeat')).toBe(false);
	expect(key('release')).toBe(false);
	expect(seen.slice(3)).toEqual([
		'press',
		'late',
		expect.stringContaining('blur failed'),
		'blur',
	]);
	found.dispose();
	expect(seen.at(-1)).toBe('cleanup');
});

test('key repeats and release go only to the handler that took the press, until blur or unload', async () => {
	const slot = new UserSlot({ cwd: '.', auth_path: 'auth.json' });
	const seen: string[] = [];
	let take: ExtensionKeyEvent['kind'] = 'press';
	slot.notify = (message) => seen.push(message);
	await slot.found.register(
		(api) =>
			api.on('key', () => {
				throw new Error('bad key');
			}),
		'broken',
	);
	await slot.found.register((api) => {
		api.on('key', (event, ctx) => {
			seen.push(event.kind);
			ctx.set_status(event.kind);

			return event.kind === take;
		});
		api.on('key', () => {
			seen.push('wrong handler');
		});
	}, 'owner');

	const key = (kind: ExtensionKeyEvent['kind']) =>
		slot.found.key(
			{ kind, name: 'k', ctrl: true, meta: false, shift: false },
			(source) => slot.context(undefined, source),
		);

	expect(key('press')).toBe(true);
	key('repeat');
	key('release');
	expect(seen).toEqual([
		expect.stringContaining('broken'),
		'press',
		'repeat',
		'release',
	]);
	key('press');
	slot.found.blur();
	expect(key('release')).toBe(false);
	take = 'repeat';
	expect(key('press')).toBe(false);
	expect(key('repeat')).toBe(true);
	expect(slot.status.get('owner')).toBe('repeat');
	seen.length = 0;
	expect(key('release')).toBe(true);
	expect(seen).toEqual(['release']);
	key('press');
	key('repeat');
	slot.found.dispose();
	expect(key('release')).toBe(false);
	expect(slot.status.get('owner')).toBe('repeat');
});
