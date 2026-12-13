import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';
import type { ChangeInput } from '../shared/protocol.js';
import { ChangeLog } from './changes.js';
import { handleMcpBody } from './mcp.js';
import { Screens } from './screens.js';

export interface AppStudioOptions {
	/** Directory holding the SvelteKit routes, relative to the project root. Default `src/routes`. */
	routes?: string;
	/**
	 * For apps that do not use SvelteKit's file routes: project-relative files or
	 * folders whose elements belong to one screen, e.g. `['src/routes', 'src/App.svelte']`.
	 * Elements written anywhere else are flagged as shared components. SvelteKit's
	 * `+page`, `+layout` and `+error` files always count as screens.
	 */
	screenFiles?: string[];
}

const PREFIX = '/__appstudio';
// dist/node/plugin.js -> package root. The studio UI and the frame agent are
// served from source through the host app's own Vite server.
const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function appStudio(options: AppStudioOptions = {}): Plugin {
	return {
		name: 'appstudio',
		apply: 'serve',
		config(config) {
			// Setting `fs.allow` replaces Vite's default (the project's workspace root),
			// which a plain Vite app relies on, so list that root here as well.
			const root = resolve(config.root ?? process.cwd());
			return { server: { fs: { allow: [workspaceRoot(root), PACKAGE_ROOT] } } };
		},
		configureServer(server) {
			const root = server.config.root;
			const base = server.config.base.replace(/\/$/, '');
			const changes = new ChangeLog(join(root, '.appstudio/changes.json'), () =>
				server.ws.send({ type: 'custom', event: 'appstudio:changes' })
			);
			const screens = new Screens(root, join(root, options.routes ?? 'src/routes'));
			const fsUrl = (file: string) => `${base}/@fs${join(PACKAGE_ROOT, file)}`;
			// The frame agent runs in the browser, so it gets its settings from a global.
			const agentSettings = JSON.stringify({ screenFiles: options.screenFiles ?? [] }).replace(/</g, '\\u003c');
			const agentTag =
				`<script>window.__APPSTUDIO__=${agentSettings}</script>` +
				`<script type="module" src="${fsUrl('src/agent/agent.ts')}"></script>`;
			const origin = () => server.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? 'http://localhost:5173';

			server.middlewares.use(async (req, res, next) => {
				const url = new URL(req.url ?? '/', 'http://localhost');
				const path = base && url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;

				if (!path.startsWith(PREFIX)) {
					if (req.method === 'GET' && (req.headers.accept ?? '').includes('text/html')) injectIntoHtml(res, agentTag);
					return next();
				}

				try {
					if (!sameOrigin(req)) return send(res, 403, { error: 'Cross-origin requests are not allowed' });
					const route = path.slice(PREFIX.length).replace(/\/$/, '');

					if (route === '' && req.method === 'GET') {
						res.setHeader('content-type', 'text/html; charset=utf-8');
						return res.end(studioHtml(base, fsUrl('src/studio/main.ts')));
					}
					if (route === '/mcp') {
						if (req.method !== 'POST') {
							res.setHeader('allow', 'POST');
							return send(res, 405, { error: 'This MCP endpoint accepts POST only' });
						}
						const reply = handleMcpBody(await readJson(req), { changes, screens, origin });
						if (reply === undefined) {
							res.statusCode = 202;
							return res.end();
						}
						return send(res, 200, reply);
					}
					if (route === '/api/changes' && req.method === 'GET') return send(res, 200, changes.list());
					if (route === '/api/changes' && req.method === 'POST') {
						const input = (await readJson(req)) as ChangeInput;
						input.element.source.file = projectRelative(root, input.element.source.file);
						return send(res, 200, { change: changes.record(input) });
					}
					if (route === '/api/changes/update' && req.method === 'POST') {
						const { id, after } = (await readJson(req)) as { id: string; after: string };
						const change = changes.update(id, after);
						return change ? send(res, 200, { change }) : send(res, 404, { error: 'No pending change with that id' });
					}
					if (route === '/api/changes/resolve' && req.method === 'POST') {
						const { ids, status } = (await readJson(req)) as { ids: string[]; status: 'applied' | 'dismissed' };
						return send(res, 200, { resolved: changes.resolve(ids, status) });
					}
					if (route === '/api/changes/clear-resolved' && req.method === 'POST') {
						changes.clearResolved();
						return send(res, 200, { ok: true });
					}
					if (route === '/api/screens' && req.method === 'GET') return send(res, 200, screens.list());
					if (route === '/api/screens' && req.method === 'POST') {
						const { name, path: screenPath } = (await readJson(req)) as { name?: string; path: string };
						return send(res, 200, screens.add(name ?? '', screenPath));
					}
					if (route === '/api/screens' && req.method === 'DELETE') {
						screens.remove(url.searchParams.get('path') ?? '');
						return send(res, 200, { ok: true });
					}
					return send(res, 404, { error: 'Not found' });
				} catch (error) {
					return send(res, 400, { error: String((error as Error).message ?? error) });
				}
			});

			printUrl(server, base);
		}
	};
}

/** The nearest folder at or above `root` that declares workspaces; `root` itself if there is none. */
export function workspaceRoot(root: string): string {
	for (let dir = root; ; dir = dirname(dir)) {
		if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
		try {
			if (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).workspaces) return dir;
		} catch {
			// No package.json here, or not valid JSON: keep looking upward.
		}
		if (dirname(dir) === dir) return root;
	}
}

function printUrl(server: ViteDevServer, base: string): void {
	const print = server.printUrls.bind(server);
	server.printUrls = () => {
		print();
		const local = server.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? '';
		server.config.logger.info(`  ➜  appStudio: ${local.replace(base, '')}${base}${PREFIX}/`);
	};
}

/** Svelte reports absolute or root-relative file names depending on setup; store them project-relative. */
function projectRelative(root: string, file: string): string {
	return isAbsolute(file) ? relative(root, file) : file;
}

/**
 * Browsers attach an Origin header to cross-site requests. Refuse those, so a
 * web page open in another tab cannot read or write the project through the
 * dev server. Tools such as coding agents send no Origin and are allowed.
 */
function sameOrigin(req: IncomingMessage): boolean {
	const origin = req.headers.origin;
	if (!origin) return true;
	try {
		return new URL(origin).host === req.headers.host;
	} catch {
		return false;
	}
}

function send(res: ServerResponse, status: number, body: unknown): void {
	res.statusCode = status;
	res.setHeader('content-type', 'application/json');
	res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	const text = Buffer.concat(chunks).toString('utf8');
	if (!text) throw new Error('Request body is empty');
	return JSON.parse(text);
}

function studioHtml(base: string, entry: string): string {
	return `<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>appStudio</title>
		<script type="module" src="${base}/@vite/client"></script>
	</head>
	<body>
		<div id="appstudio"></div>
		<script type="module" src="${entry}"></script>
	</body>
</html>`;
}

/**
 * Add the frame agent's script tag to an HTML response as it streams out.
 * Works at the HTTP level so it does not depend on how the framework renders.
 */
function injectIntoHtml(res: ServerResponse, tag: string): void {
	const writeHead = res.writeHead.bind(res) as (...args: any[]) => ServerResponse;
	const write = res.write.bind(res) as (...args: any[]) => boolean;
	const end = res.end.bind(res) as (...args: any[]) => ServerResponse;
	let injected = false;

	const isHtml = () => String(res.getHeader('content-type') ?? '').includes('text/html');

	const transform = (chunk: unknown): unknown => {
		if (injected || chunk == null || typeof chunk === 'function' || !isHtml()) return chunk;
		const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8');
		const at = text.indexOf('</head>');
		if (at === -1) return chunk;
		injected = true;
		return text.slice(0, at) + tag + text.slice(at);
	};

	// Headers passed straight to writeHead are not visible through getHeader, so
	// move them onto the response first. The body grows, so drop content-length.
	res.writeHead = ((status: number, ...rest: any[]) => {
		const headers = rest.find((arg) => typeof arg === 'object' && arg !== null);
		if (Array.isArray(headers)) {
			const grouped = new Map<string, string[]>();
			for (let i = 0; i + 1 < headers.length; i += 2) {
				const name = String(headers[i]).toLowerCase();
				grouped.set(name, [...(grouped.get(name) ?? []), String(headers[i + 1])]);
			}
			for (const [name, values] of grouped) res.setHeader(name, values.length === 1 ? values[0] : values);
		} else if (headers) {
			for (const [name, value] of Object.entries(headers)) {
				if (value !== undefined) res.setHeader(name, value as string | string[]);
			}
		}
		if (isHtml()) res.removeHeader('content-length');
		const message = rest.find((arg) => typeof arg === 'string');
		return message ? writeHead(status, message) : writeHead(status);
	}) as typeof res.writeHead;

	res.write = ((chunk: unknown, ...rest: any[]) => {
		if (!res.headersSent && isHtml()) res.removeHeader('content-length');
		return write(transform(chunk), ...rest);
	}) as typeof res.write;

	res.end = ((chunk?: unknown, ...rest: any[]) => {
		if (!res.headersSent && isHtml()) res.removeHeader('content-length');
		return end(transform(chunk), ...rest);
	}) as typeof res.end;
}
