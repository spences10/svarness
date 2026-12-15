// What Docker's Sandboxes API sends back, read into svarness's names.
// Ported from werker's docker-cloud/wire.ts (MIT).
import * as v from 'valibot';

const base64_text = v.pipe(
	v.optional(v.string(), ''),
	v.transform((value) => Buffer.from(value, 'base64').toString()),
);

/** One Docker cloud sandbox, as svarness reads it. */
export const remote_schema = v.pipe(
	v.object({
		/** `sandboxes/<uid>`: what every path names it by. */
		name: v.string(),
		displayName: v.optional(v.string()),
		core: v.optional(
			v.object({
				status: v.optional(v.string()),
				labels: v.optional(v.record(v.string(), v.string()), {}),
				endpoint: v.optional(
					v.object({ uri: v.optional(v.string()) }),
				),
			}),
		),
	}),
	v.transform((remote) => ({
		name: remote.name,
		display_name: remote.displayName,
		status: remote.core?.status,
		labels: remote.core?.labels ?? {},
		/** Its own address, where its commands and files are. */
		endpoint: remote.core?.endpoint?.uri,
	})),
);

export type Remote = v.InferOutput<typeof remote_schema>;

export const list_schema = v.object({
	sandboxes: v.optional(v.array(remote_schema), []),
	nextPageToken: v.optional(v.string(), ''),
});

/** Docker's reason for a failed call, when it gave one. */
export const error_schema = v.object({ message: v.string() });

export const token_schema = v.object({ access_token: v.string() });

const claims_schema = v.object({ exp: v.number() });

/** A sandbox's short-lived token for its own endpoint. */
export const credential_schema = v.pipe(
	v.object({ token: v.string(), expireTime: v.optional(v.string()) }),
	v.transform((credential) => {
		const expires = Date.parse(credential.expireTime ?? '');

		return {
			token: credential.token,
			expires_at: Number.isNaN(expires)
				? Date.now() + 5 * 60_000
				: expires,
		};
	}),
);

/** A command run in one request. Docker leaves out a zero exit code
 * and empty output. */
export const exec_schema = v.pipe(
	v.object({
		stdout: base64_text,
		stderr: base64_text,
		exitCode: v.optional(v.number(), 0),
	}),
	v.transform((result) => ({
		stdout: result.stdout,
		stderr: result.stderr,
		exit_code: result.exitCode,
	})),
);

/** The name Docker gives a started process. */
export const process_schema = v.object({ name: v.string() });

/** One page of a process's output, and its exit code once it ended. */
export const output_schema = v.pipe(
	v.object({
		chunks: v.optional(
			v.array(
				v.object({
					stream: v.optional(v.string()),
					data: base64_text,
				}),
			),
			[],
		),
		nextResumeFrom: v.optional(v.union([v.string(), v.number()])),
		exited: v.optional(
			v.object({ exitCode: v.optional(v.number(), 0) }),
		),
	}),
	v.transform((page) => ({
		chunks: page.chunks,
		next:
			page.nextResumeFrom === undefined
				? undefined
				: String(page.nextResumeFrom),
		exit_code: page.exited?.exitCode,
	})),
);

/** A reply's JSON as `schema` describes it; null when it is not that. */
export function parsed<Schema extends v.GenericSchema>(
	schema: Schema,
	text: string,
): v.InferOutput<Schema> | null {
	const result = v.safeParse(
		v.pipe(v.string(), v.parseJson(), schema),
		text,
	);

	return result.success ? result.output : null;
}

/** When an API token stops working: its own expiry, or five minutes. */
export function token_expiry(token: string) {
	const claims = parsed(
		claims_schema,
		Buffer.from(token.split('.')[1] ?? '', 'base64url').toString(),
	);

	return claims ? claims.exp * 1000 : Date.now() + 5 * 60_000;
}
