import type { ChatModel } from '@svarness/core';
import type { Selection } from '@svarness/model';
import { until } from '@svarness/test-support';
import { expect, test } from 'vite-plus/test';
import { team_models } from './team-models.ts';

const model: ChatModel = { async reply() {} };

function make() {
	const opened: Selection[] = [];

	const settings = {
		provider: 'openai',
		model: 'small',
		thinking: 'low',
	};

	const models = team_models(
		(selection) => {
			opened.push(selection());

			return model;
		},
		settings,
		{
			configured: async () => [
				{ provider: 'openai', source: 'stored', type: 'api_key' },
			],
			model: (provider, id) =>
				(provider === 'openai' && id === 'big') ||
				(provider === 'other' && id === 'x')
					? { provider, id, name: id, thinking: [] }
					: undefined,
		},
	);

	return { models, opened, settings };
}

test('an unchosen model follows the settings; a chosen one is used', async () => {
	const { models, opened } = make();

	await until(() => models.describe().includes('(openai)'));
	models.model_for({ name: 'a' });
	models.model_for({
		name: 'b',
		model: 'openai/big',
		thinking: 'high',
	});
	models.model_for({ name: 'c', model: 'big' });
	expect(opened).toEqual([
		{ provider: 'openai', model: 'small', thinking: 'low' },
		{ provider: 'openai', model: 'big', thinking: 'high' },
		{ provider: 'openai', model: 'big', thinking: 'low' },
	]);
});

test('only signed-in providers, known models and levels are accepted', async () => {
	const { models } = make();

	await until(() => models.describe().includes('(openai)'));
	expect(() =>
		models.model_for({ name: 'a', model: 'other/x' }),
	).toThrow('not signed in to other');
	expect(() =>
		models.model_for({ name: 'a', model: 'nope' }),
	).toThrow('No model nope');
	expect(() =>
		models.model_for({ name: 'a', thinking: 'lots' }),
	).toThrow('No thinking level lots');
});
