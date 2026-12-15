import { ProjectTrust } from '@svarness/app/trust';
import { Questions } from '@svarness/ask-user';
import type { ExtraTool } from '@svarness/domain';
import type {
	ExtensionApi,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import { expect, test } from 'vite-plus/test';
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
	registry.extension_owns = (name) => name === 'reserved';
	let active!: ExtensionApi;
	await registry.register((api) =>
		api.register_tool(offered('other')),
	);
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
	slot.found.dispose();
	expect(key('release')).toBe(false);
	expect(slot.status.get('owner')).toBe('repeat');
});
