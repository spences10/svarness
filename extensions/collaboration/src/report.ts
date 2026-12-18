import type { ExtensionJson, ExtensionJsonObject } from 'svarness';
import { field, required_text } from './room-tool.ts';
import type { PlanChange, RoomPost } from './types.ts';

const check_results = ['passed', 'failed', 'not_run'] as const;

export const report_fields = {
	files: {
		type: 'array',
		items: { type: 'string' },
		description:
			'Optional paths changed for this task and safe to share. Omit unrelated or unattributed changes.',
	},
	checks: {
		type: 'array',
		description:
			'Optional check names and reported outcomes. No command output, private inputs or credentials.',
		items: {
			type: 'object',
			properties: {
				name: field('Short check name.'),
				result: { type: 'string', enum: check_results },
			},
			required: ['name', 'result'],
		},
	},
};

function shared_checks(input: ExtensionJson) {
	if (!Array.isArray(input))
		throw new Error('Provide a list of checks.');
	return input.map((check) => {
		const result = check_results.find(
			(value) => value === check?.result,
		);
		if (!result) throw new Error('Choose a result for each check.');
		return `- ${result.replace('_', ' ')}: ${required_text(check.name, 'check name')}`;
	});
}

export function shared_report(
	args: ExtensionJsonObject,
	report: NonNullable<PlanChange['report']>,
) {
	const lines = [required_text(args.summary, 'summary')];
	if (report === 'verified' || args.evidence !== undefined)
		lines.push(
			'Evidence: ' + required_text(args.evidence, 'evidence'),
		);

	// The channel store masks post text, not metadata. Keep only availability flags there.
	const shared: NonNullable<PlanChange['shared']> = [];
	if (args.files !== undefined) {
		if (!Array.isArray(args.files))
			throw new Error('Provide a list of files.');
		if (args.files.length) {
			shared.push('files');
			lines.push(
				'Reported files:',
				...args.files.map(
					(file) => '- ' + required_text(file, 'file path'),
				),
			);
		}
	}
	if (args.checks !== undefined) {
		const checks = shared_checks(args.checks);
		if (checks.length) {
			shared.push('checks');
			lines.push('Reported checks:', ...checks);
		}
	}
	return {
		text: lines.join('\n'),
		shared: shared.length ? shared : undefined,
	};
}

export function shared_report_detail(post: RoomPost) {
	if (!post.metadata?.report) return post.text;
	const { shared } = post.metadata;
	return [
		post.text,
		!shared?.includes('files') && 'File list unavailable',
		!shared?.includes('checks') && 'Check results unavailable',
	]
		.filter(Boolean)
		.join('\n');
}
