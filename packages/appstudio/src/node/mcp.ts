import type { Change } from '../shared/protocol.js';
import type { ChangeLog } from './changes.js';
import type { Screens } from './screens.js';

// A small Model Context Protocol server (Streamable HTTP, stateless, JSON
// responses). It only needs tools, so it is written against the JSON-RPC wire
// format directly instead of pulling in an SDK.

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS = `appStudio lets a person design their app visually inside the running dev server.
Each edit they make is previewed in the browser only and recorded as a pending change.
Your job is to make those edits real in the source code.

Workflow:
1. Call list_changes to get pending edits. Each one names the source file, line and column of the element.
2. Edit the source so the result matches the "after" value. Follow the project's conventions: prefer its
   existing classes, design tokens and style blocks over inline styles.
3. If scope is "component", the element lives in a shared component and the edit affects every use.
   Change the component only if that is clearly intended; otherwise add a prop or variant, or ask.
4. A change of kind "note" is a comment the designer pinned on an element, e.g. "add more drop shadow".
   Treat it as an instruction about that element (and the spot it is pinned at) and make the change.
5. Call resolve_changes with the ids you handled. The studio then drops its preview and shows the real code.`;

interface JsonRpcRequest {
	jsonrpc: '2.0';
	id?: string | number | null;
	method: string;
	params?: any;
}

interface Tool {
	name: string;
	description: string;
	inputSchema: object;
	run: (args: any) => unknown;
}

export interface McpContext {
	changes: ChangeLog;
	screens: Screens;
	/** Origin of the dev server, for building screen URLs. */
	origin: () => string;
}

function describe(change: Change): Record<string, unknown> {
	const { element } = change;
	const summary =
		change.kind === 'style'
			? `Set ${change.property} to "${change.after}" (was "${change.before}")`
			: change.kind === 'text'
				? `Change text to "${change.after}" (was "${change.before}")`
				: `Comment from the designer: ${change.after}`;
	return {
		id: change.id,
		status: change.status,
		summary,
		kind: change.kind,
		property: change.property,
		before: change.before,
		after: change.after,
		file: element.source.file,
		line: element.source.line,
		column: element.source.column,
		element: `<${element.tag}${element.classes.length ? ` class="${element.classes.join(' ')}"` : ''}>`,
		selector: element.selector,
		scope: element.scope,
		instance: `${element.index + 1} of ${element.sameSourceCount} rendered from this source location`,
		screen: change.screen,
		pinnedAt: change.anchor ? describeAnchor(change.anchor) : undefined,
		resolution: change.resolution
	};
}

/** Say where a comment pin sits inside its element, in words an agent can act on. */
function describeAnchor(anchor: { x: number; y: number }): string {
	const percent = (n: number) => `${Math.round(Math.min(1, Math.max(0, n)) * 100)}%`;
	return `${percent(anchor.x)} from the left and ${percent(anchor.y)} from the top of the element`;
}

function tools(ctx: McpContext): Tool[] {
	return [
		{
			name: 'list_changes',
			description:
				'List design edits made in appStudio. Defaults to pending edits, which are the ones waiting to be written into source code.',
			inputSchema: {
				type: 'object',
				properties: { status: { type: 'string', enum: ['pending', 'applied', 'dismissed', 'all'] } }
			},
			run: ({ status = 'pending' }) => ctx.changes.list(status === 'all' ? undefined : status).map(describe)
		},
		{
			name: 'resolve_changes',
			description:
				'Mark edits as handled after changing the source. Use status "applied" when the code now matches, or "dismissed" with a reason when you did not make the change.',
			inputSchema: {
				type: 'object',
				properties: {
					ids: { type: 'array', items: { type: 'string' } },
					status: { type: 'string', enum: ['applied', 'dismissed'] },
					note: { type: 'string', description: 'What you did, or why you did not.' }
				},
				required: ['ids']
			},
			run: ({ ids, status = 'applied', note }) => {
				if (!Array.isArray(ids)) throw new Error('ids must be an array of change ids');
				const resolved = ctx.changes.resolve(ids, status === 'dismissed' ? 'dismissed' : 'applied', note);
				return { resolved, notFound: ids.filter((id: string) => !resolved.includes(id)) };
			}
		},
		{
			name: 'list_screens',
			description: 'List the screens on the appStudio board, and dynamic routes that still need an example path.',
			inputSchema: { type: 'object', properties: {} },
			run: () => {
				const { screens, needsExample } = ctx.screens.list();
				return { screens: screens.map((s) => ({ ...s, url: ctx.origin() + s.path })), needsExample };
			}
		},
		{
			name: 'add_screen',
			description:
				'Add a screen to the board (saved in appstudio.json). Use it to give a dynamic route an example path, e.g. /items/1.',
			inputSchema: {
				type: 'object',
				properties: { name: { type: 'string' }, path: { type: 'string' } },
				required: ['path']
			},
			run: ({ name = '', path }) => {
				if (typeof path !== 'string' || !path) throw new Error('path is required');
				return ctx.screens.add(name, path);
			}
		}
	];
}

/** Handle one JSON-RPC message. Returns undefined for notifications. */
export function handleMcpMessage(message: JsonRpcRequest, ctx: McpContext): object | undefined {
	if (message.id === undefined || message.id === null) return undefined;
	const reply = (result: object) => ({ jsonrpc: '2.0', id: message.id, result });
	const fail = (code: number, text: string) => ({ jsonrpc: '2.0', id: message.id, error: { code, message: text } });

	switch (message.method) {
		case 'initialize': {
			const asked = message.params?.protocolVersion;
			return reply({
				protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
				capabilities: { tools: {} },
				serverInfo: { name: 'appstudio', version: '0.0.1' },
				instructions: INSTRUCTIONS
			});
		}
		case 'ping':
			return reply({});
		case 'tools/list':
			return reply({
				tools: tools(ctx).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))
			});
		case 'tools/call': {
			const tool = tools(ctx).find((t) => t.name === message.params?.name);
			if (!tool) return fail(-32602, `Unknown tool: ${message.params?.name}`);
			try {
				const result = tool.run(message.params?.arguments ?? {});
				return reply({ content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] });
			} catch (error) {
				return reply({ content: [{ type: 'text', text: String((error as Error).message ?? error) }], isError: true });
			}
		}
		default:
			return fail(-32601, `Method not found: ${message.method}`);
	}
}

/** Handle a POST body, which may be one message or a batch. */
export function handleMcpBody(body: unknown, ctx: McpContext): object | object[] | undefined {
	if (Array.isArray(body)) {
		const replies = body.map((m) => handleMcpMessage(m, ctx)).filter((r) => r !== undefined);
		return replies.length ? replies : undefined;
	}
	return handleMcpMessage(body as JsonRpcRequest, ctx);
}
