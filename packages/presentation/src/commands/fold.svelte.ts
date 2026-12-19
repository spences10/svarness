import { composer_command } from '@svarness/core';
import type { ChatMessage, CommandRun } from '@svarness/domain';
import { fromStore, writable } from 'svelte/store';
import {
	command_detail,
	command_label,
	command_line,
	fit_command,
	opens_failed,
} from './format.ts';
import { disclosure_marker } from '../format.ts';

type WithCommands = Pick<ChatMessage, 'commands' | 'role'>;

const folds = new WeakMap<
	CommandRun,
	{ current: boolean | undefined }
>();

function fold_for(run: CommandRun) {
	const existing = folds.get(run);

	if (existing) return existing;
	const fold = fromStore(writable<boolean | undefined>());
	folds.set(run, fold);

	return fold;
}

export const is_open = (run: CommandRun) =>
	fold_for(run).current ?? (!!run.bang || opens_failed(run));

export function flip(run: CommandRun) {
	fold_for(run).current = !is_open(run);
}

export function output_toggle(
	run: CommandRun,
	open: boolean,
	room = Infinity,
) {
	const key = newest_run(source()) === run ? ' · ^O' : '';
	const marker = disclosure_marker(open);
	const width = Math.min(room, 80) - marker.length - key.length;
	const command = open ? command_line(run) : fit_command(run, width);
	const detail = command_detail(run);

	return `${marker}${command_label(run)} ${command}${detail && ` ${detail}`}${key}`;
}

let source: () => readonly WithCommands[] = () => [];

export const track_messages = (messages: typeof source) =>
	(source = messages);

function newest_run(messages: readonly WithCommands[]) {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];

		if (message.role !== 'assistant' && !composer_command(message))
			continue;

		const run = message.commands?.findLast(
			(c) => c.status === 'running' || c.output,
		);

		if (run) return run;
	}
}

export function output_key(key: { ctrl: boolean; name: string }) {
	if (!key.ctrl || key.name !== 'o') return false;
	const run = newest_run(source());

	if (run) flip(run);

	return !!run;
}
