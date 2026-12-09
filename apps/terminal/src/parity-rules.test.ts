import assert from 'node:assert/strict';
import { test } from 'vite-plus/test';
import {
	command_twin_issues,
	extension_half_issues,
} from './parity.ts';

test('matching halves have no issues', () => {
	assert.deepEqual(
		extension_half_issues(
			[
				{ id: 'talk', part: true },
				{ id: 'review', part: false },
			],
			['talk'],
		),
		[],
	);
});

test('a web part without a page half fails', () => {
	assert.match(
		extension_half_issues([{ id: 'talk', part: true }], [])[0],
		/"talk" has a web part but no page half/,
	);
});

test('a page half without a terminal extension fails', () => {
	assert.match(
		extension_half_issues([], ['ghost'])[0],
		/Page half "ghost" has no terminal extension/,
	);
});

test('a page half under a different id fails both ways', () => {
	assert.equal(
		extension_half_issues(
			[{ id: 'ask-user', part: true }],
			['ask_user'],
		).length,
		2,
	);
});

test('a terminal_only extension with a page half fails', () => {
	assert.match(
		extension_half_issues([{ id: 'x', part: false }], ['x'])[0],
		/terminal_only but has a page half/,
	);
});

const actions = ['undo', 'toggle_mode'];
const routes = "case '/api/usage':";

test('declared actions, routes and reasons pass', () => {
	assert.deepEqual(
		command_twin_issues(
			[
				{ id: 'undo', web: { action: 'undo' } },
				{ id: 'usage', web: { route: '/api/usage' } },
				{ id: 'login', web: { terminal_only: 'keys stay here' } },
			],
			actions,
			routes,
		),
		[],
	);
});

test('a command with no declaration fails', () => {
	assert.match(
		command_twin_issues([{ id: 'new' }], actions, routes)[0],
		/\/new declares neither/,
	);
});

test('an unknown action fails', () => {
	assert.match(
		command_twin_issues(
			[{ id: 'undo', web: { action: 'rewind' } }],
			actions,
			routes,
		)[0],
		/web action "rewind", which does not exist/,
	);
});

test('an unserved route fails', () => {
	assert.match(
		command_twin_issues(
			[{ id: 'usage', web: { route: '/api/nope' } }],
			actions,
			routes,
		)[0],
		/route \/api\/nope/,
	);
});

test('terminal_only needs a reason', () => {
	assert.match(
		command_twin_issues(
			[{ id: 'web', web: { terminal_only: ' ' } }],
			actions,
			routes,
		)[0],
		/without a reason/,
	);
});
