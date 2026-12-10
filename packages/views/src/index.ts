export { views_prompt } from './prompt.ts';

export {
	max_items,
	max_render_items,
	level,
	plan_view,
	take,
	type Plan,
	type Read,
	type ViewShape,
	type ViewData,
	safe_href,
} from './runtime.ts';

export { view_is_cut } from './cut.ts';

export { component_source } from './component.ts';

export {
	max_template_depth,
	max_each_depth,
	max_pad,
	max_template_bytes,
	validate_template,
	view_components,
	view_methods,
	type Validation,
} from './validate.ts';

// Largest serialized data a view keeps.
export const max_view_data_bytes = 64 * 1024;
