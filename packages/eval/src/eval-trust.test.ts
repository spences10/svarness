import { inside } from '@svarness/workspace-host/paths';
import { expect, test } from 'vite-plus/test';
import {
	cases_trust_problem,
	type CasesTrustInput,
} from './eval-trust.ts';

// The closest saved parent decides, as in the real store.
const store = (saved: Record<string, boolean> = {}) => ({
	saved(cwd: string) {
		const path = Object.keys(saved)
			.filter((key) => inside(key, cwd))
			.sort()
			.at(-1);

		return path === undefined
			? undefined
			: { path, trusted: saved[path]! };
	},
	save: () => {},
});

const problem = (options: Partial<CasesTrustInput>) =>
	cases_trust_problem({
		workspace: '/work/app',
		cases: '/work/app/.svarness/evals',
		setting: 'ask',
		store: store(),
		...options,
	});

test('an undecided project needs trust at its root and below it', () => {
	expect(problem({})).toContain('--approve');
	expect(problem({ cases: '/work/app' })).toContain('--approve');
	expect(problem({ cases: '/work/app/..notes' })).toContain(
		'--approve',
	);
});

test('cases outside the project need no decision', () => {
	for (const cases of [
		'/elsewhere/evals',
		'/work/app2',
		'/work/app/../other',
	])
		expect(problem({ cases, setting: 'never' })).toBeUndefined();
});

test('a saved decision for the folder decides', () => {
	expect(
		problem({ store: store({ '/work/app': true }) }),
	).toBeUndefined();
	expect(problem({ store: store({ '/work/app': false }) })).toContain(
		'not trusted',
	);
});

test('a trusted parent folder trusts the project, and a saved no below it wins', () => {
	expect(
		problem({ store: store({ '/work': true }) }),
	).toBeUndefined();
	expect(
		problem({ store: store({ '/work': true, '/work/app': false }) }),
	).toContain('saved for /work/app');
});

test('the Project trust setting decides when nothing is saved', () => {
	expect(problem({ setting: 'always' })).toBeUndefined();
	expect(problem({ setting: 'never' })).toContain(
		'Project trust: Never',
	);
});

test('a saved decision beats the setting, and the command line beats both', () => {
	const denied = store({ '/work/app': false });
	expect(problem({ setting: 'always', store: denied })).toContain(
		'not trusted',
	);
	expect(
		problem({ setting: 'never', store: denied, override: true }),
	).toBeUndefined();
	expect(
		problem({
			setting: 'always',
			store: store({ '/work/app': true }),
			override: false,
		}),
	).toContain('--no-approve');
});
