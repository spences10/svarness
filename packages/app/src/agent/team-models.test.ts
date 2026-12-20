import type { ChatModel } from '@svarness/domain';
import type { Selection } from '@svarness/model';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { child_models } from './team-models.ts';

const model: ChatModel = { async reply() {} };

function make() {
	const opened: (() => Selection)[] = [];

	const settings = {
		provider: 'openai',
		model: 'small',
		thinking: 'low',
	};

	const models = child_models(
		(selection) => {
			opened.push(selection);

			return model;
		},
		settings,
		{
			configured: async () => [
				{ provider: 'openai', source: 'stored', type: 'api_key' },
			],
			model: (provider, id) =>
				(provider === 'openai' && ['big', 'org/big'].includes(id)) ||
				(provider === 'other' && id === 'x')
					? { provider, id, name: id, thinking: [] }
					: undefined,
		},
	);

	return { models, opened, settings };
}

test('agents keep their inherited or explicit model and thinking after a coordinator switch', async () => {
	const { models, opened, settings } = make();

	await until(() => models.choices().providers.includes('openai'));
	models.model_for({ name: 'a' });
	models.model_for({
		name: 'b',
		model: 'openai/big',
		thinking: 'high',
	});
	models.model_for({ name: 'c', model: 'big' });
	Object.assign(settings, {
		provider: 'other',
		model: 'x',
		thinking: 'high',
	});
	expect(opened.map((read) => read())).toEqual([
		{ provider: 'openai', model: 'small', thinking: 'low' },
		{ provider: 'openai', model: 'big', thinking: 'high' },
		{ provider: 'openai', model: 'big', thinking: 'low' },
	]);
});

test('a slash can belong to the model ID on the first signed-in provider', async () => {
	const { models, settings } = make();
	settings.provider = '';
	await until(() => models.choices().providers.includes('openai'));

	expect(
		models.model_for({ name: 'a', model: 'org/big' }).selection,
	).toMatchObject({ provider: 'openai', model: 'org/big' });
});

test('only signed-in providers, known models and levels are accepted', async () => {
	const { models } = make();

	await until(() => models.choices().providers.includes('openai'));
	expect(() =>
		models.model_for({ name: 'a', model: 'other/x' }),
	).toThrow('not signed in to other');
	expect(() =>
		models.model_for({ name: 'a', model: 'nope' }),
	).toThrow('No model nope');
	expect(() =>
		models.model_for({ name: 'a', model: ' openai/big ' }),
	).toThrow('No model');
	expect(() =>
		models.model_for({ name: 'a', thinking: 'lots' }),
	).toThrow('No thinking level lots');
});
