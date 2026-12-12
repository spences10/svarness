import * as v from 'valibot';

// Invalid JSON and values outside the schema both yield undefined.
export function json_parser<Schema extends v.GenericSchema>(
	schema: Schema,
) {
	const json = v.pipe(v.string(), v.parseJson(), schema);

	return (text: string): v.InferOutput<Schema> | undefined => {
		const parsed = v.safeParse(json, text);

		return parsed.success ? parsed.output : undefined;
	};
}
