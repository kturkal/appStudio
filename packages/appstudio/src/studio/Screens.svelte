<script lang="ts">
	import type { ScreensResponse } from '../shared/protocol';
	import { api, APP_BASE } from './api';
	import { deviceById } from './devices';
	import { openScreen, studio } from './state.svelte';

	const THUMB_WIDTH = 220;

	let data = $state<ScreensResponse>({ screens: [], needsExample: [] });
	let name = $state('');
	let path = $state('');
	/** Example paths being typed for dynamic routes, keyed by route id. */
	let examples = $state<Record<string, string>>({});

	const device = $derived(deviceById(studio.device));
	const scale = $derived(THUMB_WIDTH / device.width);
	const pendingByScreen = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const change of studio.changes) {
			if (change.status === 'pending') counts[change.screen] = (counts[change.screen] ?? 0) + 1;
		}
		return counts;
	});

	async function load(): Promise<void> {
		try {
			data = await api.screens();
		} catch (error) {
			studio.error = String((error as Error).message);
		}
	}
	load();

	async function add(event: SubmitEvent, screenName: string, screenPath: string): Promise<void> {
		event.preventDefault();
		if (!screenPath.trim()) return;
		await api.addScreen(screenName.trim(), screenPath.trim());
		name = path = '';
		await load();
	}
	async function remove(screenPath: string): Promise<void> {
		await api.removeScreen(screenPath);
		await load();
	}
</script>

<div class="screens">
	<div class="board">
		{#each data.screens as screen (screen.path)}
			<article>
				<header>
					<strong>{screen.name}</strong>
					{#if pendingByScreen[screen.path]}<span class="count">{pendingByScreen[screen.path]}</span>{/if}
					{#if screen.origin === 'manifest'}
						<button class="x" onclick={() => remove(screen.path)} aria-label="Remove {screen.name}" title="Remove">×</button>
					{/if}
				</header>
				<div class="path">{screen.path}</div>
				<div class="thumb" style:width="{THUMB_WIDTH}px" style:height="{device.height * scale}px">
					<iframe
						src={APP_BASE + screen.path}
						title={screen.name}
						loading="lazy"
						tabindex="-1"
						style:width="{device.width}px"
						style:height="{device.height}px"
						style:transform="scale({scale})"
					></iframe>
					<button class="open" onclick={() => openScreen(screen.path)} aria-label="Design {screen.name}"></button>
				</div>
			</article>
		{/each}

		{#each data.needsExample as route (route)}
			<article>
				<header><strong>{route}</strong></header>
				<div class="path">Needs an example path</div>
				<form
					class="thumb placeholder"
					style:width="{THUMB_WIDTH}px"
					style:height="{device.height * scale}px"
					onsubmit={(event) => add(event, '', examples[route] ?? '')}
				>
					<p>This route has parameters. Give one real path to show it here.</p>
					<input bind:value={examples[route]} placeholder={route.replace(/\[+[^\]]+\]+/g, '1')} spellcheck="false" />
					<button type="submit">Add</button>
				</form>
			</article>
		{/each}
	</div>

	<form class="add" onsubmit={(event) => add(event, name, path)}>
		<strong>Add a screen</strong>
		<input bind:value={name} placeholder="Name (optional)" />
		<input bind:value={path} placeholder="/path?with=state" spellcheck="false" />
		<button type="submit" disabled={!path.trim()}>Add</button>
		<span class="muted">Saved to appstudio.json in your project.</span>
	</form>
</div>

<style>
	.screens {
		display: flex;
		flex-direction: column;
		height: 100%;
	}
	.board {
		flex: 1;
		overflow: auto;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 28px;
		padding: 28px;
	}
	article header {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.path {
		color: var(--muted);
		font-size: 12px;
		margin-bottom: 8px;
	}
	.count {
		padding: 0 6px;
		border-radius: 8px;
		background: var(--accent-soft);
		color: var(--accent-ink);
		font-size: 11px;
	}
	.x {
		margin-left: auto;
		padding: 0 6px;
		background: none;
		border: none;
		color: var(--muted);
		font-size: 16px;
		line-height: 1;
	}
	.thumb {
		position: relative;
		overflow: hidden;
		border-radius: 14px;
		border: 1px solid var(--line-strong);
		background: #fff;
	}
	.thumb:hover {
		border-color: var(--accent);
	}
	iframe {
		border: 0;
		transform-origin: top left;
		pointer-events: none;
	}
	.open {
		position: absolute;
		inset: 0;
		width: 100%;
		background: transparent;
		border: none;
		border-radius: 0;
	}
	.open:hover {
		background: rgba(111, 176, 228, 0.16);
	}
	.placeholder {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 8px;
		padding: 16px;
		box-sizing: border-box;
		background: var(--panel) var(--grain);
		border-style: dashed;
	}
	.placeholder p {
		margin: 0;
		color: var(--muted);
	}
	.add {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 28px;
		border-top: 1px solid var(--line);
		background: var(--panel) var(--grain);
	}
	.muted {
		color: var(--muted);
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
