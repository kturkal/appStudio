<script lang="ts">
	import type { AgentMessage, Change, ChangeInput, ElementInfo, StudioMessage } from '../shared/protocol';
	import { api, APP_BASE, MCP_URL } from './api';
	import { deviceById } from './devices';
	import Inspector from './Inspector.svelte';
	import { refreshChanges, studio } from './state.svelte';

	let frame = $state<HTMLIFrameElement>();
	let mode = $state<'design' | 'interact'>('design');
	let selected = $state<ElementInfo | null>(null);
	let stageHeight = $state(0);
	let stageWidth = $state(0);
	/** The URL the frame was last pointed at. In-app navigation changes studio.path without reloading. */
	let frameSrc = $state(APP_BASE + studio.path);
	let pathInput = $state(studio.path);

	const device = $derived(deviceById(studio.device));
	/** Shrink the device to fit the stage; never enlarge it. */
	const scale = $derived(
		Math.min(1, (stageHeight - 48) / (device.height + 24), (stageWidth - 48) / (device.width + 24)) || 1
	);
	const pending = $derived(studio.changes.filter((c) => c.status === 'pending'));
	const resolved = $derived(studio.changes.filter((c) => c.status !== 'pending'));

	// Messages are built from reactive state, which postMessage cannot clone: send a plain copy.
	const send = (message: StudioMessage) => frame?.contentWindow?.postMessage($state.snapshot(message), location.origin);
	const stripBase = (path: string) => (APP_BASE && path.startsWith(APP_BASE) ? path.slice(APP_BASE.length) || '/' : path);

	function preview(change: Change): void {
		if (change.kind === 'note') return;
		send({ type: 'appstudio:apply', ref: change.element, kind: change.kind, property: change.property, value: change.after });
	}
	function unpreview(change: Change, restoreText: boolean): void {
		if (change.kind === 'note') return;
		send({
			type: 'appstudio:clear',
			ref: change.element,
			kind: change.kind,
			property: change.property,
			restore: restoreText ? change.before : undefined
		});
	}

	/** The frame loaded or moved to another screen: sync mode and re-apply that screen's previews. */
	function arrived(path: string): void {
		studio.path = pathInput = stripBase(path);
		selected = null;
		send({ type: 'appstudio:init', mode });
		for (const change of pending) if (change.screen === studio.path) preview(change);
	}

	function onmessage(event: MessageEvent<AgentMessage>): void {
		if (!frame || event.source !== frame.contentWindow) return;
		const message = event.data;
		if (message.type === 'appstudio:ready') arrived(message.path);
		// Client-side navigation: give the new screen a moment to render first.
		else if (message.type === 'appstudio:navigated') setTimeout(() => arrived(message.path), 150);
		else if (message.type === 'appstudio:selected') selected = message.element;
		else if (message.type === 'appstudio:text-edited') {
			record({ kind: 'text', before: message.before, after: message.after }, message.element);
		}
	}

	async function record(edit: Pick<ChangeInput, 'kind' | 'property' | 'before' | 'after'>, element: ElementInfo) {
		const { source, index, tag, classes, selector, scope, sameSourceCount } = element;
		try {
			const { change } = await api.record({
				...edit,
				screen: studio.path,
				element: { source, index, tag, classes, selector, scope, sameSourceCount }
			});
			// A null change means the edit returned to the original value: drop the preview.
			if (!change && edit.kind === 'style' && edit.property) {
				send({ type: 'appstudio:clear', ref: element, kind: 'style', property: edit.property });
			}
			await refreshChanges();
		} catch (error) {
			studio.error = String((error as Error).message);
		}
	}

	function editStyle(property: string, value: string): void {
		if (!selected) return;
		send({ type: 'appstudio:apply', ref: selected, kind: 'style', property, value });
		record({ kind: 'style', property, before: selected.styles[property], after: value }, selected);
	}
	function editText(value: string): void {
		if (!selected || selected.text === null) return;
		send({ type: 'appstudio:apply', ref: selected, kind: 'text', value });
		record({ kind: 'text', before: selected.text, after: value }, selected);
	}

	async function dismiss(change: Change): Promise<void> {
		await api.resolve([change.id], 'dismissed');
		await refreshChanges();
	}
	async function clearResolved(): Promise<void> {
		await api.clearResolved();
		await refreshChanges();
	}

	function go(event: SubmitEvent): void {
		event.preventDefault();
		const path = pathInput.startsWith('/') ? pathInput : '/' + pathInput;
		studio.path = path;
		// Assigning the same URL would not reload, so navigate the frame directly.
		if (frameSrc === APP_BASE + path) frame?.contentWindow?.location.reload();
		else frameSrc = APP_BASE + path;
	}

	function describe(change: Change): string {
		if (change.kind === 'style') return `${change.property}: ${change.before} → ${change.after}`;
		if (change.kind === 'text') return `text: “${change.before}” → “${change.after}”`;
		return `note: ${change.after}`;
	}

	// When the coding agent (or the designer) resolves a change, drop its
	// preview so the frame shows what the source code really renders.
	const lastStatus = new Map<string, string>();
	$effect(() => {
		for (const change of studio.changes) {
			if (lastStatus.get(change.id) === 'pending' && change.status !== 'pending' && change.screen === studio.path) {
				unpreview(change, change.status === 'dismissed');
			}
			lastStatus.set(change.id, change.status);
		}
	});

	$effect(() => {
		send({ type: 'appstudio:init', mode });
		if (mode !== 'design') selected = null;
	});

	// A screen picked on the Screens page (or a hash change) points the frame at it.
	$effect(() => {
		if (APP_BASE + studio.path !== frameSrc && studio.path !== pathInput) {
			pathInput = studio.path;
			frameSrc = APP_BASE + studio.path;
		}
	});
</script>

<svelte:window {onmessage} />

<div class="design">
	<aside class="changes">
		<h2>Changes <span class="muted">{pending.length} pending</span></h2>
		{#if pending.length === 0}
			<p class="muted empty">
				Click an element in the app to select it, then edit it on the right. Double-click text to rewrite it.
			</p>
		{/if}
		<ul>
			{#each pending as change (change.id)}
				<li>
					<button class="row" onclick={() => send({ type: 'appstudio:select', ref: change.element })}>
						<span class="what">{describe(change)}</span>
						<span class="where">{change.element.source.file}:{change.element.source.line}</span>
					</button>
					<button class="x" onclick={() => dismiss(change)} aria-label="Discard change" title="Discard">×</button>
				</li>
			{/each}
		</ul>

		{#if pending.length}
			<div class="handoff">
				<p>Ask your coding agent to <em>apply my appStudio changes</em>. It reads them from the MCP server at:</p>
				<code>{MCP_URL}</code>
			</div>
		{/if}

		{#if resolved.length}
			<h2>
				Done <span class="muted">{resolved.length}</span>
				<button class="link" onclick={clearResolved}>Clear</button>
			</h2>
			<ul class="done">
				{#each resolved as change (change.id)}
					<li>
						<div class="row">
							<span class="what">{change.status === 'applied' ? '✓' : '✕'} {describe(change)}</span>
							{#if change.resolution}<span class="where">{change.resolution}</span>{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
	</aside>

	<section class="stage" bind:clientHeight={stageHeight} bind:clientWidth={stageWidth}>
		<form class="bar" onsubmit={go}>
			<input bind:value={pathInput} aria-label="Screen path" spellcheck="false" />
			<button type="submit">Go</button>
			<div class="modes" role="group" aria-label="Mode">
				<button type="button" class:active={mode === 'design'} onclick={() => (mode = 'design')}>Design</button>
				<button type="button" class:active={mode === 'interact'} onclick={() => (mode = 'interact')}>Use app</button>
			</div>
		</form>

		<div class="fit" style:width="{(device.width + 24) * scale}px" style:height="{(device.height + 24) * scale}px">
			<div
				class="device"
				style:width="{device.width}px"
				style:height="{device.height}px"
				style:border-radius="{device.radius + 12}px"
				style:transform="scale({scale})"
			>
				<iframe
					bind:this={frame}
					src={frameSrc}
					title="Your app"
					style:border-radius="{device.radius}px"
				></iframe>
			</div>
		</div>
	</section>

	<aside class="inspect">
		{#if selected}
			<Inspector element={selected} onstyle={editStyle} ontext={editText} onnote={(note) => record({ kind: 'note', after: note }, selected!)} />
		{:else}
			<p class="muted empty">
				{mode === 'design' ? 'Nothing selected.' : 'Using the app. Switch to Design to select and edit elements.'}
			</p>
		{/if}
	</aside>
</div>

<style>
	.design {
		display: grid;
		grid-template-columns: 280px 1fr 300px;
		height: 100%;
	}
	aside {
		background: var(--panel) var(--grain);
		overflow-y: auto;
	}
	.changes {
		border-right: 1px solid var(--line);
	}
	.inspect {
		border-left: 1px solid var(--line);
	}
	h2 {
		display: flex;
		align-items: baseline;
		gap: 8px;
		margin: 0;
		padding: 12px 14px 8px;
		font-size: 13px;
	}
	.muted {
		color: var(--muted);
		font-weight: 400;
	}
	.empty {
		margin: 0;
		padding: 8px 14px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: flex-start;
		border-top: 1px solid var(--line);
	}
	.row {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 8px 14px;
		background: none;
		border: none;
		border-radius: 0;
		text-align: left;
	}
	.what {
		word-break: break-word;
	}
	.where {
		color: var(--muted);
		font-size: 11px;
		word-break: break-all;
	}
	.x {
		margin: 6px 8px 0 0;
		padding: 0 7px;
		background: none;
		border: none;
		color: var(--muted);
		font-size: 16px;
	}
	.done .what {
		color: var(--muted);
	}
	.link {
		margin-left: auto;
		background: none;
		border: none;
		color: var(--accent-ink);
		padding: 0;
	}
	.handoff {
		margin: 12px 14px;
		padding: 10px;
		border-radius: 8px;
		background: var(--accent-soft);
		font-size: 12px;
	}
	.handoff p {
		margin: 0 0 6px;
	}
	.handoff code {
		word-break: break-all;
		color: var(--accent-ink);
	}

	.stage {
		display: flex;
		flex-direction: column;
		align-items: center;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.bar {
		display: flex;
		gap: 6px;
		padding: 10px;
		width: min(100%, 520px);
		box-sizing: border-box;
	}
	.bar input {
		flex: 1;
	}
	.modes {
		display: flex;
		margin-left: 10px;
	}
	.modes button {
		border-radius: 0;
	}
	.modes button:first-child {
		border-radius: 6px 0 0 6px;
	}
	.modes button:last-child {
		border-radius: 0 6px 6px 0;
		border-left: none;
	}
	.modes button.active {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-ink);
	}
	.fit {
		flex: none;
		margin: auto;
	}
	.device {
		box-sizing: content-box;
		padding: 12px;
		background: var(--bezel);
		box-shadow: 0 24px 60px var(--shadow);
		transform-origin: top left;
	}
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		background: #fff;
	}
</style>
