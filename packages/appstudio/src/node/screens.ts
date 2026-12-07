import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Screen, ScreensResponse } from '../shared/protocol.js';

interface Manifest {
	screens?: { name: string; path: string }[];
}

/**
 * Turn a directory path under `src/routes` into a SvelteKit route id:
 * `(app)/items/[id]` -> `/items/[id]`. Layout groups do not appear in URLs.
 */
export function routeIdFromSegments(segments: string[]): string {
	const visible = segments.filter((s) => !/^\(.*\)$/.test(s));
	return '/' + visible.join('/');
}

export function isDynamic(routeId: string): boolean {
	return routeId.includes('[');
}

/** Does a concrete path (`/items/1`) belong to a route id (`/items/[id]`)? */
export function matchesRoute(routeId: string, path: string): boolean {
	const pattern = routeId
		.split('/')
		.map((segment) => {
			if (/^\[\[.+\]\]$/.test(segment)) return '(?:[^/]+)?'; // optional param
			if (/^\[\.\.\..+\]$/.test(segment)) return '.*'; // rest param
			return segment
				.split(/(\[[^\]]+\])/)
				.map((part) => (part.startsWith('[') ? '[^/]+' : part.replace(/[.*+?^${}()|\\]/g, '\\$&')))
				.join('');
		})
		.join('/');
	return new RegExp(`^${pattern}/?$`).test(path.split(/[?#]/)[0]);
}

/** Every route id that has a `+page.svelte`. */
export function discoverRoutes(routesDir: string): string[] {
	const found: string[] = [];
	const walk = (dir: string, segments: string[]) => {
		let entries;
		try {
			entries = readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		if (entries.some((e) => e.isFile() && e.name === '+page.svelte')) found.push(routeIdFromSegments(segments));
		for (const entry of entries) {
			if (entry.isDirectory() && entry.name !== 'node_modules') walk(join(dir, entry.name), [...segments, entry.name]);
		}
	};
	walk(routesDir, []);
	return found.sort();
}

function titleFromPath(path: string): string {
	if (path === '/') return 'Home';
	const last = path.split('/').filter(Boolean).join(' / ');
	return last.charAt(0).toUpperCase() + last.slice(1);
}

/** Screens for the board: static routes, plus example paths from `appstudio.json`. */
export class Screens {
	#root: string;
	#routesDir: string;

	constructor(root: string, routesDir: string) {
		this.#root = root;
		this.#routesDir = routesDir;
	}

	get manifestFile(): string {
		return join(this.#root, 'appstudio.json');
	}

	#readManifest(): Manifest {
		if (!existsSync(this.manifestFile)) return {};
		try {
			return JSON.parse(readFileSync(this.manifestFile, 'utf8'));
		} catch {
			return {};
		}
	}

	list(): ScreensResponse {
		const routes = discoverRoutes(this.#routesDir);
		const manifest = this.#readManifest().screens ?? [];
		const screens: Screen[] = [];

		for (const route of routes) {
			if (isDynamic(route)) continue;
			const named = manifest.find((m) => m.path === route);
			screens.push({ name: named?.name ?? titleFromPath(route), path: route, origin: 'route' });
		}
		for (const entry of manifest) {
			if (!screens.some((s) => s.path === entry.path)) screens.push({ ...entry, origin: 'manifest' });
		}

		const needsExample = routes.filter(
			(route) => isDynamic(route) && !manifest.some((m) => matchesRoute(route, m.path))
		);
		screens.sort((a, b) => a.path.localeCompare(b.path));
		return { screens, needsExample };
	}

	/** Add (or rename) a screen in `appstudio.json`. */
	add(name: string, path: string): Screen {
		if (!path.startsWith('/')) path = '/' + path;
		const manifest = this.#readManifest();
		const screens = (manifest.screens ?? []).filter((s) => s.path !== path);
		screens.push({ name: name || titleFromPath(path), path });
		writeFileSync(this.manifestFile, JSON.stringify({ ...manifest, screens }, null, '\t') + '\n');
		return { name: name || titleFromPath(path), path, origin: 'manifest' };
	}

	remove(path: string): void {
		const manifest = this.#readManifest();
		const screens = (manifest.screens ?? []).filter((s) => s.path !== path);
		writeFileSync(this.manifestFile, JSON.stringify({ ...manifest, screens }, null, '\t') + '\n');
	}
}
