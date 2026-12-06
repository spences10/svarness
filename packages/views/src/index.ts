export { VIEWS_PROMPT } from './prompt';
export { list, MAX_ITEMS, safe_href } from './runtime';
export {
	component_source,
	MAX_DEPTH,
	MAX_EACH_DEPTH,
	MAX_PAD,
	MAX_TEMPLATE_BYTES,
	validate_template,
	VIEW_COMPONENTS,
	VIEW_METHODS,
	type Validation,
} from './validate';

// Largest serialized data a view keeps.
export const MAX_VIEW_DATA_BYTES = 64 * 1024;
