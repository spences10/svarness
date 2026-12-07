import { expect, test } from 'bun:test';
import {
	parse_sandbox_images,
	parse_sandbox_settings,
} from './settings';

const text = {
	providers: '',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: '2',
	life: '4',
};

test('the stored text becomes the settings providers are built with', () => {
	expect(parse_sandbox_settings(text)).toEqual({
		providers: 'keyed',
		images: {},
		size: 'default',
		network: 'open',
		limit: 2,
		longest_life_ms: 4 * 60 * 60 * 1000,
	});

	expect(
		parse_sandbox_settings({
			...text,
			providers: 'daytona, docker-cloud',
			images: 'daytona=node-22',
			size: '4',
			network: 'allow',
			sites: '*.npmjs.org, github.com',
			limit: '8',
			life: '24',
		}),
	).toEqual({
		providers: ['daytona', 'docker-cloud'],
		images: { daytona: 'node-22' },
		size: '4',
		network: { allow: ['*.npmjs.org', 'github.com'] },
		limit: 8,
		longest_life_ms: 24 * 60 * 60 * 1000,
	});
});

test('no network and unknown values', () => {
	const parsed = parse_sandbox_settings({
		...text,
		network: 'none',
		size: 'huge',
		images: 'no-equals',
	});

	expect(parsed.network).toBe('none');
	expect(parsed.size).toBe('default');
	expect(parsed.images).toEqual({});
});

test('images are provider=name, and anything else is refused', () => {
	expect(
		parse_sandbox_images(
			'daytona=snap, docker-cloud = docker/sandbox:node',
		),
	).toEqual({
		daytona: 'snap',
		'docker-cloud': 'docker/sandbox:node',
	});
	expect(() => parse_sandbox_images('snap')).toThrow(
		'"snap" is not provider=image',
	);
	expect(() => parse_sandbox_images('daytona=')).toThrow();
});
