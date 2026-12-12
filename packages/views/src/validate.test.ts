import { expect, test, vi } from 'vite-plus/test';
import { parse } from 'svelte/compiler';
import { view_example } from './prompt.ts';
import { component_source } from './component.ts';
import {
	level,
	max_items,
	max_render_items,
	safe_href,
	take,
} from './runtime.ts';
import { max_template_bytes, validate_template } from './validate.ts';

vi.mock('svelte/compiler', { spy: true });

const accepted: [string, string][] = [
	['empty', ''],
	['text in Text', '<Text>hello</Text>'],
	['expression', '<Text>{data.name}</Text>'],
	['content prop', '<Text content={data.name} bold />'],
	[
		'static and mixed attributes',
		'<Text fg="red" bg="a{data.x}b">x</Text>',
	],
	['boolean attribute', '<Text pre bold>x</Text>'],
	[
		'box props',
		'<Box flexDirection="row" gap={1} border={["left"]} width="50%"><Text>x</Text></Box>',
	],
	[
		'span and link',
		'<Text><Span fg="gray">a</Span> <Link href="https://example.com">b</Link></Text>',
	],
	[
		'link href expression',
		'<Text><Link href={data.url}>b</Link></Text>',
	],
	[
		'if chain',
		'{#if data.a}<Text>a</Text>{:else if data.b > 1}<Text>b</Text>{:else}<Text>c</Text>{/if}',
	],
	[
		'each with index and key',
		'{#each data.rows as row, i (row.id)}<Text>{i}: {row.name}</Text>{/each}',
	],
	['each without as', '{#each data.rows}<Text>x</Text>{/each}'],
	[
		'each else',
		'{#each data.rows as row}<Text>{row}</Text>{:else}<Text>none</Text>{/each}',
	],
	[
		'nested each sees outer name',
		'{#each data.a as x}{#each x.b as y}<Text>{x.n}{y}</Text>{/each}{/each}',
	],
	['computed literal', '<Text>{data.rows[0]} {data["a b"]}</Text>'],
	[
		'computed each index',
		'{#each data.rows as row, i}<Text>{data.other[i]}</Text>{/each}',
	],
	[
		'methods',
		'<Text>{data.n.toFixed(2)} {data.s.toUpperCase().trim()} {data.xs.join(", ")} {data.s.padStart(8, " ")} {data.xs.at(-1)} {data.s.slice(0, 3)}</Text>',
	],
	['optional chaining', '<Text>{data.a?.b ?? "none"}</Text>'],
	[
		'operators',
		'<Text>{!data.a && (data.b || -data.c) ? `${data.d}%` : typeof data.e}</Text>',
	],
	[
		'object and array literals',
		'<Chart rows={[{label: "a", value: 1}, {"label": "b", value: data.v}]} />',
	],
	[
		'kit components',
		'<Box><Callout kind="tip" text="t" /><Tree paths={data.paths} /><Progress value={3} max={5} label="x" /></Box>',
	],
	['blank text between blocks', '<Box>\n\t<Text>a</Text>\n</Box>\n'],
	['example', view_example.template],
];

const rejected: [string, string, RegExp][] = [
	['script', '<script>alert(1)</script>', /<script>/],
	[
		'module script',
		'<script module>let a</script>',
		/<script module>/,
	],
	['style', '<style>x{}</style>', /<style>/],
	['svelte:options', '<svelte:options runes />', /svelte:options/],
	['html tag', '<Text>{@html data.x}</Text>', /@html/],
	['render tag', '<Text>{@render x()}</Text>', /@render/],
	['const tag', '{#if 1}{@const a = 1}{/if}', /@const/],
	['debug tag', '<Text>{@debug data}</Text>', /@debug/],
	['await', '{#await data then x}{/await}', /#await/],
	['key', '{#key data}{/key}', /#key/],
	['snippet', '{#snippet s()}{/snippet}', /#snippet/],
	['on directive', '<Box on:click={data.f} />', /directives/],
	['bind', '<Box bind:this={data.x} />', /directives/],
	['use', '<Box use:data />', /directives/],
	['class directive', '<Box class:a={true} />', /directives/],
	['style directive', '<Box style:color="red" />', /directives/],
	['transition', '<Box transition:data />', /directives/],
	['animate', '<Box animate:data />', /directives/],
	['let directive', '<Box let:x />', /directives/],
	['attach', '<Box {@attach data.f} />', /@attach/],
	['onclick', '<Box onclick={data.f} />', /event handler/],
	['onMouseDown', '<Box onMouseDown={data.f} />', /event handler/],
	['spread', '<Box {...data} />', /spread/],
	['unknown prop', '<Text children={data.x} />', /unknown prop/],
	['lowercase box', '<box />', /<box> is not allowed/],
	['html element', '<div>x</div>', /<div>/],
	['svelte:window', '<svelte:window />', /svelte:window/],
	[
		'svelte:element',
		'<svelte:element this="div" />',
		/svelte:element/,
	],
	['svelte:boundary', '<svelte:boundary />', /svelte:boundary/],
	['svelte:head', '<svelte:head />', /svelte:head/],
	['unknown component', '<Markdown />', /<Markdown> is not allowed/],
	['dotted component', '<Box.Text />', /not allowed/],
	['comment', '<!-- x -->', /comments/],
	[
		'bracket constructor',
		'<Text>{data["constructor"]}</Text>',
		/constructor/,
	],
	[
		'member constructor',
		'<Text>{data.x.constructor}</Text>',
		/constructor/,
	],
	['proto', '<Text>{data.__proto__}</Text>', /__proto__/],
	['prototype', '<Text>{data.prototype}</Text>', /prototype/],
	[
		'defineGetter',
		'<Text>{data.__defineGetter__}</Text>',
		/__defineGetter__/,
	],
	[
		'object key proto',
		'<Chart rows={[{__proto__: data}]} />',
		/__proto__/,
	],
	[
		'computed by item',
		'{#each data.keys as k}<Text>{data[k]}</Text>{/each}',
		/Computed access/,
	],
	[
		'computed expression',
		'<Text>{data["con" + "structor"]}</Text>',
		/Computed access/,
	],
	['assignment', '<Text>{data.a = 1}</Text>', /AssignmentExpression/],
	['update', '<Text>{data.a++}</Text>', /UpdateExpression/],
	['iife', '<Text>{(() => 1)()}</Text>', /methods may be called/],
	['arrow', '<Text>{() => 1}</Text>', /ArrowFunctionExpression/],
	['function', '<Text>{function () {}}</Text>', /FunctionExpression/],
	[
		'free call',
		'<Text>{String(data)}</Text>',
		/methods may be called/,
	],
	[
		'disallowed method',
		'<Text>{data.xs.map(data.f)}</Text>',
		/methods may be called/,
	],
	[
		'toString call',
		'<Text>{data.toString()}</Text>',
		/methods may be called/,
	],
	[
		'computed method',
		'<Text>{data["slice"](0)}</Text>',
		/methods may be called/,
	],
	['huge pad', '<Text>{data.s.padStart(1000000)}</Text>', /padStart/],
	[
		'dynamic join',
		'<Text>{data.xs.join(data.big)}</Text>',
		/join takes/,
	],
	[
		'long join',
		'<Text>{data.xs.join("' + 'x'.repeat(17) + '")}</Text>',
		/join takes/,
	],
	['dynamic pad', '<Text>{data.s.padEnd(data.n)}</Text>', /padEnd/],
	['new', '<Text>{new data.X()}</Text>', /NewExpression/],
	[
		'sequence',
		'<Text>{(data.a, data.b)}</Text>',
		/SequenceExpression/,
	],
	['this', '<Text>{this}</Text>', /ThisExpression/],
	[
		'tagged template',
		'<Text>{data.f`x`}</Text>',
		/TaggedTemplateExpression/,
	],
	[
		'globalThis',
		'<Text>{globalThis}</Text>',
		/Unknown name "globalThis"/,
	],
	[
		'process.env',
		'<Text>{process.env}</Text>',
		/Unknown name "process"/,
	],
	[
		'window',
		'<Text>{window.location}</Text>',
		/Unknown name "window"/,
	],
	['delete', '<Text>{delete data.a}</Text>', /"delete"/],
	['void', '<Text>{void 0}</Text>', /"void"/],
	['in', '<Text>{"a" in data}</Text>', /"in"/],
	[
		'instanceof',
		'<Text>{data instanceof data}</Text>',
		/"instanceof"/,
	],
	['regex', '<Text>{data.s || /a/}</Text>', /Regular expression/],
	['spread array', '<Chart rows={[...data.rows]} />', /spread/],
	[
		'getter in object',
		'<Chart rows={[{get a() { return 1 }}]} />',
		/plain key/,
	],
	['store subscription', '<Text>{$data}</Text>', /Unknown name/],
	[
		'inner each name outside',
		'{#each data.a as x}<Text>{x}</Text>{/each}<Text>{x}</Text>',
		/Unknown name "x"/,
	],
	[
		'each name data',
		'{#each data.a as data}<Text>x</Text>{/each}',
		/other than data/,
	],
	[
		'each name shadows component',
		'{#each data.a as Box}<Text>x</Text>{/each}',
		/lowercase identifier/,
	],
	[
		'each destructuring',
		'{#each data.a as {b}}<Text>{b}</Text>{/each}',
		/destructuring/,
	],
	[
		'triple each',
		'{#each data.a as x}{#each x as y}{#each y as z}<Text>{z}</Text>{/each}{/each}{/each}',
		/nested at most/,
	],
	['text outside Text', '<Box>hello</Box>', /must be inside <Text>/],
	['expression outside Text', '{data.x}', /must be inside <Text>/],
	[
		'box inside text',
		'<Text><Box /></Text>',
		/cannot be placed here/,
	],
	['span outside text', '<Span>x</Span>', /must be inside <Text>/],
	[
		'children in progress',
		'<Progress value={1}><Text>x</Text></Progress>',
		/cannot be placed here/,
	],
	[
		'javascript href',
		'<Text><Link href="javascript:alert(1)">x</Link></Text>',
		/http\(s\)/,
	],
	['bad syntax', '<Text>{</Text>', /does not parse/],
	[
		'too large',
		'<Text>' + 'x'.repeat(max_template_bytes) + '</Text>',
		/larger than/,
	],
	['nul', '<Text>\0</Text>', /NUL/],
	[
		'too deep',
		'<Box>'.repeat(40) + '</Box>'.repeat(40),
		/Nesting deeper/,
	],
];

test.each(accepted)('accepts %s', (_, template) => {
	expect(validate_template(template).ok).toBe(true);
});

test.each(rejected)('rejects %s', (_, template, error) => {
	const result = validate_template(template);
	expect(result.ok).toBe(false);

	if (!result.ok) expect(result.errors.join('\n')).toMatch(error);
	expect(() => component_source(template)).toThrow();
});

test('component_source prepends the fixed script and guards each lists', () => {
	const template =
		'{#each data.a as x}{#each x.b as y}<Text>{y}</Text>{/each}{/each}';

	vi.mocked(parse).mockClear();
	const source = component_source(template);
	expect(vi.mocked(parse).mock.calls.map(([text]) => text)).toEqual([
		template,
		source.slice(0, source.indexOf('\n<Cut')),
	]);

	expect(source.startsWith('<script>\n')).toBe(true);
	expect(source).toContain(
		'{#each __list(data.a, __plan.top) as x}{#each __list(x.b, __plan.nested) as y}<Text>{y}</Text>{/each}{/each}',
	);
	const root = parse(source, { modern: true });
	expect(root.module).toBeFalsy();
	expect(root.css).toBeFalsy();
	expect(root.instance?.content.body.length).toBe(6);
	expect(source.trimEnd().endsWith('<Cut cut={__plan.cut} />')).toBe(
		true,
	);
});

test('a valid fragment that breaks the generated script is refused', () => {
	const template =
		'{#if data.text === "</script>"}<Text>x</Text>{/if}';

	expect(validate_template(template).ok).toBe(true);
	expect(() => component_source(template)).toThrow('wrapping failed');
});

test('a template cannot reach the wrapper names', () => {
	for (const name of [
		'get_primitives',
		'__list',
		'__budget',
		'RenderBudget',
		'Cut',
		'Box',
		'Text',
	])
		expect(validate_template(`<Text>{${name}}</Text>`).ok).toBe(
			false,
		);
	expect(validate_template('<Text>{__list(data)}</Text>').ok).toBe(
		false,
	);
});

test('runtime guards', () => {
	expect(take({ length: 1e9 }, 5)).toEqual([]);
	expect(take('abc', 5)).toEqual([]);
	expect(take([1, 2, 3], 2)).toEqual([1, 2]);
	expect(safe_href('https://example.com/a')).toBe(
		'https://example.com/a',
	);
	expect(safe_href('javascript:alert(1)')).toBeUndefined();
	expect(safe_href('http://')).toBeUndefined();
	expect(safe_href(42)).toBeUndefined();
	expect(safe_href('mailto:a@b.c')).toBeUndefined();
	expect(safe_href('mailto:a@b.c', { mailto: true })).toBe(
		'mailto:a@b.c',
	);
});

test('level gives every list what it asks for when they fit, and shares the rest evenly', () => {
	const lists = (n: number, length: number) =>
		Array.from({ length: n }, () => length);

	expect(level([150], max_render_items)).toBe(max_items);
	expect(level(lists(6, 190), max_render_items)).toBe(max_items);
	expect(level([...lists(9, 3), 180], max_render_items)).toBe(
		max_items,
	);
	expect(level(lists(20, 190), max_render_items)).toBe(100);
	expect(level([], max_render_items)).toBe(max_items);
	// Short lists keep all of theirs; the long ones split the rest.
	expect(level([10, 500, 500], 210)).toBe(100);
	expect(level([5], 0)).toBe(0);
});
