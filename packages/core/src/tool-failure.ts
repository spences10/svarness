export const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

export const has_code = (error: unknown, code: string) =>
	error instanceof Error && 'code' in error && error.code === code;

export class ToolFailure extends Error {
	override name = 'ToolFailure';
}
