import type {
	ExtensionJsonObject,
	ExtensionReplayRequest,
	HarnessApi,
} from 'svarness';
import * as v from 'valibot';

type Replay = NonNullable<HarnessApi['replay']>;

const positive = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const strings = v.pipe(v.array(v.string()), v.minLength(1));

function properties({ case_name_pattern: pattern, actions }: Replay) {
	const named = (description: string) => ({
		type: 'string',
		pattern,
		description,
	});

	return {
		action: { type: 'string', enum: actions },
		case_name: named(
			'One case. Required except for inspect. Choose a new name for capture.',
		),
		turn: {
			type: 'integer',
			minimum: 1,
			description:
				'Earlier user turn for inspect or capture. Default: latest eligible edit.',
		},
		check: {
			type: 'array',
			items: { type: 'string' },
			description:
				'Capture only: acceptance command as argv, not a shell string. Choose a check that fails before the fix.',
		},
		model_query: {
			type: 'string',
			description: 'Inspect: find configured models by ID or name.',
		},
		models: {
			type: 'array',
			items: { type: 'string' },
			description:
				'Provider/model IDs or current. Repeat for a comparison.',
		},
		strategy: named(
			'Name of a .svarness/strategies/<name>.json file, without extension.',
		),
		skill: named(
			'Apply a visible skill to plain models. For a team set it inside the strategy.',
		),
		attempts: {
			type: 'integer',
			minimum: 1,
			description: 'Attempts per setup; default 1.',
		},
		optimize: {
			type: 'boolean',
			description:
				'Requires strategy. Also try removing one step, skill, instruction or shell tool at a time.',
		},
		cheaper: {
			type: 'string',
			description:
				'Try this replacement provider/model for each role when optimizing.',
		},
		save_best: named(
			'Only if requested: export a clear winner as a new project skill.',
		),
		checkpoint: named(
			'Read the selected case from this saved checkpoint set instead.',
		),
		record_checkpoints: named(
			'Only if requested: new set for first failed tool rounds.',
		),
	} satisfies Record<keyof ExtensionReplayRequest, ExtensionJsonObject>;
}

export function workflow_tool(replay: Replay, advice: string) {
	const identifier = v.pipe(
		v.string(),
		v.regex(new RegExp(replay.case_name_pattern)),
	);
	const input = v.strictObject({
		action: v.picklist(replay.actions),
		case_name: v.nullish(identifier),
		turn: v.nullish(positive),
		check: v.nullish(strings),
		model_query: v.nullish(v.string()),
		models: v.nullish(strings),
		strategy: v.nullish(identifier),
		skill: v.nullish(identifier),
		attempts: v.nullish(positive),
		optimize: v.nullish(v.boolean()),
		cheaper: v.nullish(v.string()),
		save_best: v.nullish(identifier),
		checkpoint: v.nullish(identifier),
		record_checkpoints: v.nullish(identifier),
	} satisfies Record<keyof ExtensionReplayRequest, v.GenericSchema>);

	return replay.bind({
		advice,
		tool: {
			name: 'workflow',
			inherit: false,
			description:
				'Inspect session failures, earlier turns and project cases. Capture an earlier edit as a replay. Verify runs checks only. Preview compares plans without execution. Only run makes paid model calls; use it only when the user requests a run.',
			parameters: {
				type: 'object',
				properties: properties(replay),
				required: ['action'],
				additionalProperties: false,
			},
		},
		parse(args) {
			const parsed = v.safeParse(input, args);
			if (!parsed.success)
				return {
					problem:
						'Invalid workflow arguments: ' +
						parsed.issues
							.map((issue) => v.getDotPath(issue) ?? 'action')
							.join(', '),
				};

			const request = parsed.output;
			if (request.action !== 'inspect' && !request.case_name)
				return {
					problem:
						'Choose one case_name. Use inspect to find saved cases.',
				};
			return request;
		},
		shown(request) {
			if (request.action === 'run')
				return `Workflow trial · ${request.case_name} · results in .svarness/eval-results/`;
		},
	});
}
