import { expect, test } from 'vite-plus/test';
import {
	parse_sandbox_images,
	parse_sandbox_settings,
} from './settings.ts';

const text = {
	providers: '',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
	probe: 'change',
};

test('the stored text becomes the settings providers are built with', () => {
	expect(parse_sandbox_settings(text)).toEqual({
		providers: 'keyed',
		images: {},
		size: 'default',
		network: 'open',
		limit: Infinity,
		probe: 'change',
		longest_life_ms: undefined,
		user_files: false,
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
		user_files: false,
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
	expect(
		parse_sandbox_settings({ ...text, probe: 'hourly' }).probe,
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

test('Sandbox user files is on only when it says on', () => {
	expect(parse_sandbox_settings(text).user_files).toBe(false);
	expect(
		parse_sandbox_settings({ ...text, user_files: 'off' }).user_files,
	).toBe(false);
	expect(
		parse_sandbox_settings({ ...text, user_files: 'on' }).user_files,
	).toBe(true);
});
