import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/domain';
import * as v from 'valibot';

const tool_error = (text: string): ExtraToolResult => ({
	text,
	is_error: true,
});

// Check the model's arguments before running a mailbox tool.
export function checked_tool<
	S extends v.GenericSchema<unknown, object>,
>(
	name: string,
	description: string,
	parameters: JsonObject,
	schema: S,
	run: (
		args: v.InferOutput<S>,
		signal: AbortSignal,
		call_id?: string,
	) => Promise<string> | string,
): ExtraTool {
	return {
		name,
		description,
		parameters: {
			type: 'object',
			additionalProperties: false,
			...parameters,
		},
		async run(args, signal, call_id) {
			const parsed = v.safeParse(schema, args);

			if (!parsed.success)
				return tool_error(
					`Invalid ${name} arguments: ${v.summarize(parsed.issues)}`,
				);

			try {
				return { text: await run(parsed.output, signal, call_id) };
			} catch (thrown) {
				return tool_error(
					thrown instanceof Error ? thrown.message : String(thrown),
				);
			}
		},
	};
}

export const string_parameter = (description: string) => ({
	type: 'string',
	description,
});
