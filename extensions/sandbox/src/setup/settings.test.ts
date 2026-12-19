import { expect, test } from 'vite-plus/test';
import { stored_settings } from '../testing/settings.ts';
import {
	parse_sandbox_images,
	parse_sandbox_settings,
} from './settings.ts';

test('the stored text becomes the settings providers are built with', () => {
	expect(parse_sandbox_settings(stored_settings)).toEqual({
		providers: 'keyed',
		images: {},
		size: 'default',
		network: 'open',
		limit: Infinity,
		probe: 'change',
		longest_life_ms: undefined,
	});

	expect(
		parse_sandbox_settings({
			...stored_settings,
			providers: 'daytona, docker-cloud',
			images: 'daytona=node-22',
			size: '4',
			network: 'allow',
			sites: '*.npmjs.org, github.com',
			limit: '8',
			life: '24',
			probe: 'weekly',
		}),
	).toEqual({
		providers: ['daytona', 'docker-cloud'],
		images: { daytona: ['node-22'] },
		size: '4',
		network: { allow: ['*.npmjs.org', 'github.com'] },
		limit: 8,
		probe: 'weekly',
		longest_life_ms: 24 * 60 * 60 * 1000,
	});
});

test('no network and unknown values', () => {
	const parsed = parse_sandbox_settings({
		...stored_settings,
		network: 'none',
		size: 'huge',
		images: 'no-equals',
	});

	expect(parsed.network).toBe('none');
	expect(parsed.size).toBe('default');
	expect(parsed.images).toEqual({});
	expect(
		parse_sandbox_settings({ ...stored_settings, probe: 'hourly' })
			.probe,
	).toBe('change');
});

test('images are provider=name, and anything else is refused', () => {
	expect(
		parse_sandbox_images('daytona=snap, docker-cloud = node:22'),
	).toEqual({
		daytona: ['snap'],
		'docker-cloud': ['node:22'],
	});
	expect(
		parse_sandbox_images(
			'docker-cloud=node:22, docker-cloud=node:20',
		),
	).toEqual({ 'docker-cloud': ['node:22', 'node:20'] });
	expect(() => parse_sandbox_images('snap')).toThrow(
		'"snap" is not provider=image',
	);
	expect(() => parse_sandbox_images('daytona=')).toThrow();
});
