export const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

export class ToolFailure extends Error {
	override name = 'ToolFailure';
}
