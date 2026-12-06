export { views_prompt } from './prompt';

export { list, max_items, safe_href } from './runtime';

export {
	component_source,
	max_template_depth,
	max_each_depth,
	max_pad,
	max_template_bytes,
	validate_template,
	view_components,
	view_methods,
	type Validation,
} from './validate';

// Largest serialized data a view keeps.
export const max_view_data_bytes = 64 * 1024;
