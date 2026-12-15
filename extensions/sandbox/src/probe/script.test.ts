import { expect, test } from 'vite-plus/test';
import {
	contents_line,
	missing_required,
	read_probe,
} from './script.ts';

const output = [
	'os=Debian GNU/Linux 12 (bookworm)',
	'cmd=node',
	'cmd=npm',
	'cmd=git',
	'cmd=tar',
	'ver=node v22.1.0',
	'npm=yarn',
	'npm=npm',
	'probe=done',
].join('\n');

test('a probe that ran to its end is read into contents', () => {
	const found = read_probe(output);

	expect(found).toEqual({
		os: 'Debian GNU/Linux 12 (bookworm)',
		commands: ['node', 'npm', 'git', 'tar'],
		versions: { node: '22.1.0' },
		python_modules: [],
		npm_packages: ['yarn'],
	});
	expect(missing_required(found!)).toEqual([]);
});

test('half an answer is not taken for the whole', () => {
	expect(read_probe('os=Alpine\ncmd=git')).toBeNull();
});

test('the contents line says what is there and what is not', () => {
	const line = contents_line(read_probe(output)!);

	expect(line).toContain('Debian GNU/Linux 12 (bookworm).');
	expect(line).toContain('Languages: node 22.1.0.');
	expect(line).toContain('Tools: git, tar.');
	expect(line).toContain('Not installed: python3, curl.');
});

test('an image without git or tar is missing them', () => {
	const found = read_probe('cmd=node\nprobe=done')!;

	expect(missing_required(found)).toEqual(['git', 'tar']);
});
