import { expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChangeInput } from '../shared/protocol';
import { ChangeLog } from './changes';
import { handleMcpBody } from './mcp';
import { workspaceRoot } from './plugin';
import { Screens, matchesRoute, routeIdFromSegments } from './screens';

const element = {
	source: { file: 'src/routes/+page.svelte', line: 7, column: 0 },
	index: 0,
	tag: 'h1',
	classes: [],
	selector: 'h1',
	scope: 'route' as const,
	sameSourceCount: 1
};
const style = (after: string, before = '30px'): ChangeInput => ({
	kind: 'style',
	screen: '/',
	element,
	property: 'font-size',
	before,
	after
});

function project() {
	const root = mkdtempSync(join(tmpdir(), 'appstudio-'));
	for (const dir of ['', '(app)/settings', 'items/[id]']) {
		mkdirSync(join(root, 'src/routes', dir), { recursive: true });
		writeFileSync(join(root, 'src/routes', dir, '+page.svelte'), '');
	}
	return root;
}

test('repeated edits to one property collapse into one change that keeps the original value', () => {
	const log = new ChangeLog(join(project(), '.appstudio/changes.json'));
	log.record(style('36px'));
	log.record(style('40px', '36px'));
	expect(log.list('pending')).toHaveLength(1);
	expect(log.list()[0]).toMatchObject({ before: '30px', after: '40px' });
});

test('editing back to the original value removes the change', () => {
	const log = new ChangeLog(join(project(), '.appstudio/changes.json'));
	log.record(style('40px'));
	expect(log.record(style('30px', '40px'))).toBeNull();
	expect(log.list()).toHaveLength(0);
});

test('the change log survives a restart', () => {
	const file = join(project(), '.appstudio/changes.json');
	new ChangeLog(file).record(style('40px'));
	expect(new ChangeLog(file).list('pending')).toHaveLength(1);
});

test('route ids drop layout groups and match example paths', () => {
	expect(routeIdFromSegments(['(app)', 'settings'])).toBe('/settings');
	expect(matchesRoute('/items/[id]', '/items/1')).toBe(true);
	expect(matchesRoute('/items/[id]', '/items/1/edit')).toBe(false);
	expect(matchesRoute('/docs/[...rest]', '/docs/a/b')).toBe(true);
});

test('dynamic routes need an example until the manifest has one', () => {
	const root = project();
	const screens = new Screens(root, join(root, 'src/routes'));
	expect(screens.list().screens.map((s) => s.path)).toEqual(['/', '/settings']);
	expect(screens.list().needsExample).toEqual(['/items/[id]']);
	screens.add('Detail', '/items/1');
	expect(screens.list().needsExample).toEqual([]);
	expect(screens.list().screens.map((s) => s.path)).toContain('/items/1');
});

test('an agent can list and resolve changes over MCP', () => {
	const root = project();
	const changes = new ChangeLog(join(root, '.appstudio/changes.json'));
	const ctx = { changes, screens: new Screens(root, join(root, 'src/routes')), origin: () => 'http://localhost:5173' };
	const call = (name: string, args: object) => {
		const reply = handleMcpBody({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ctx) as any;
		return JSON.parse(reply.result.content[0].text);
	};
	const id = changes.record(style('40px'))!.id;

	expect(call('list_changes', {})[0]).toMatchObject({ id, file: 'src/routes/+page.svelte', line: 7, after: '40px' });
	expect(call('resolve_changes', { ids: [id, 'nope'] })).toEqual({ resolved: [id], notFound: ['nope'] });
	expect(call('list_changes', {})).toEqual([]);
	expect(handleMcpBody({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)).toBeUndefined();
});

test('a pinned comment reaches the agent with its text and position, and can be reworded', () => {
	const root = project();
	const changes = new ChangeLog(join(root, '.appstudio/changes.json'));
	const ctx = { changes, screens: new Screens(root, join(root, 'src/routes')), origin: () => 'http://localhost:5173' };
	const comment = changes.record({ kind: 'note', screen: '/', element, after: 'add shadow', anchor: { x: 0.25, y: 0.5 } })!;
	changes.update(comment.id, 'add more drop shadow');

	const reply = handleMcpBody(
		{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_changes', arguments: {} } },
		ctx
	) as any;
	expect(JSON.parse(reply.result.content[0].text)[0]).toMatchObject({
		kind: 'note',
		summary: 'Comment from the designer: add more drop shadow',
		pinnedAt: '25% from the left and 50% from the top of the element'
	});
});

test('the workspace root is the nearest folder that declares workspaces, else the project itself', () => {
	const root = mkdtempSync(join(tmpdir(), 'appstudio-'));
	const app = join(root, 'apps/web');
	mkdirSync(app, { recursive: true });
	writeFileSync(join(app, 'package.json'), '{}');
	expect(workspaceRoot(app)).toBe(app);
	writeFileSync(join(root, 'package.json'), '{"workspaces":["apps/*"]}');
	expect(workspaceRoot(app)).toBe(root);
});
