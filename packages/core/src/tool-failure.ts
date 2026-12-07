// A tool failure whose message is written for the model. Any other error a
// tool throws stays hidden from the model, as it can hold paths, source or
// stacks.
export class ToolFailure extends Error {
	override name = 'ToolFailure';
}
