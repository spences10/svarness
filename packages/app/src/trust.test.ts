import { Questions } from '@svarness/ask-user';
import type { SavedTrust, TrustStore } from '@svarness/model';
import { expect, test } from 'vite-plus/test';
import { ProjectTrust, trust_command } from './trust.ts';

// A store in memory: exact folders only, which is enough here.
function memory_store(saved: Record<string, boolean> = {}) {
	const store: TrustStore & { data: Record<string, boolean> } = {
		data: saved,
		saved(cwd): SavedTrust | undefined {
			const trusted = store.data[cwd];

			return trusted === undefined
				? undefined
				: { path: cwd, trusted };
		},
		save(path, trusted) {
			if (trusted === null) delete store.data[path];
			else store.data[path] = trusted;
		},
	};

	return store;
}

function trust_with(
	options: {
		saved?: Record<string, boolean>;
		override?: boolean;
		setting?: string;
	} = {},
) {
	const questions = new Questions();
	const store = memory_store(options.saved);

	const trust = new ProjectTrust({
		cwd: '/code/app',
		store,
		questions,
		override: options.override,
		setting: () => options.setting ?? 'ask',
	});

	return { trust, questions, store };
}

// Answers the waiting question with the option that starts with `label`.
function answer(questions: Questions, label: string) {
	const ask = questions.pending!;

	const option = ask.items[0].options.find((o) =>
		o.label.startsWith(label),
	)!;

	questions.answer(ask.id, {
		kind: 'answered',
		picked: [option.label],
	});
}

const settled = () => new Promise((r) => setTimeout(r, 0));

test('the setting decides when nothing is saved; a saved decision wins', () => {
	expect(trust_with().trust.trusted()).toBeUndefined();
	expect(trust_with({ setting: 'always' }).trust.trusted()).toBe(
		true,
	);
	expect(trust_with({ setting: 'never' }).trust.trusted()).toBe(
		false,
	);
	expect(
		trust_with({
			setting: 'always',
			saved: { '/code/app': false },
		}).trust.trusted(),
	).toBe(false);
	expect(
		trust_with({
			override: true,
			saved: { '/code/app': false },
		}).trust.trusted(),
	).toBe(true);
});

test('asks once when undecided; the answer is saved and announced', async () => {
	const { trust, questions, store } = trust_with();
	let changes = 0;
	trust.listen(() => changes++);

	expect(trust.ask('x adds servers.')).toBe(true);
	expect(questions.pending?.items[0].question).toBe(
		'Trust this folder? x adds servers.',
	);
	expect(
		questions.pending?.items[0].options.map((o) => o.label),
	).toEqual([
		'Trust',
		'Trust the parent folder',
		'Trust this session only',
		'Do not trust',
	]);

	// A second ask while the first waits does not ask again.
	trust.ask('x adds servers.');
	answer(questions, 'Trust the parent');
	await settled();

	expect(trust.trusted()).toBe(true);
	expect(store.data).toEqual({ '/code': true });
	expect(changes).toBe(1);

	// Decided: no question.
	trust.ask('x adds servers.');
	expect(questions.pending).toBeUndefined();
});

test('a dismissed question is not trusted for this session and not saved', async () => {
	const { trust, questions, store } = trust_with();

	trust.ask();
	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	await settled();

	expect(trust.trusted()).toBe(false);
	expect(store.data).toEqual({});
});

test('/trust asks again even when decided, and waits for another question', async () => {
	const { trust, questions, store } = trust_with({
		saved: { '/code/app': true },
	});

	expect(trust_command(trust)).toBe(
		'This folder is trusted (saved for /code/app). Choose in the question below.',
	);
	answer(questions, 'Do not trust');
	await settled();
	expect(store.data).toEqual({ '/code/app': false });
	expect(trust.trusted()).toBe(false);

	void questions.ask(
		{
			question: 'model?',
			options: [{ label: 'a' }],
			multiple: false,
			free_text: false,
		},
		new AbortController().signal,
	);
	expect(trust_command(trust)).toContain(
		'Answer the waiting question first',
	);
	expect(trust_command(undefined)).toBe(
		'Project trust applies to a live session.',
	);
});
