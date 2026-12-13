<script lang="ts">
	import type { AgentMessage, Change, ChangeInput, ElementInfo, PinSpec, Point, StudioMessage } from '../shared/protocol';
	import { api, APP_BASE, MCP_URL } from './api';
	import { deviceById } from './devices';
	import Inspector from './Inspector.svelte';
	import { refreshChanges, studio } from './state.svelte';

	let frame = $state<HTMLIFrameElement>();
	let mode = $state<'design' | 'comment' | 'interact'>('design');
	/** A comment being written at a spot that has no saved comment yet. */
	let draft = $state<{ element: ElementInfo; anchor: Point } | null>(null);
	/** The comment whose bubble is open: a change id, or `draft`. */
	let activeId = $state<string | null>(null);
	/** Where the active pin is, in the frame's own pixels. Null while it is off the page. */
	let bubblePoint = $state<Point | null>(null);
	let commentText = $state('');
	let commentBox = $state<HTMLTextAreaElement>();
	let selected = $state<ElementInfo | null>(null);
	let stageHeight = $state(0);
	let stageWidth = $state(0);
	/** The URL the frame was last pointed at. In-app navigation changes studio.path without reloading. */
	let frameSrc = $state(APP_BASE + studio.path);
	let pathInput = $state(studio.path);

	const device = $derived(deviceById(studio.device));
	/** Height of the path bar above the device, and the breathing room kept around the device. */
	const BAR = 52;
	const MARGIN = 48;
	/** The least room left at the device's sides once the window is too narrow for the full margin. */
	const MIN_SIDE_MARGIN = 12;
	/** Widths of the side panels when they sit beside the device (see the grid below). */
	const CHANGES_WIDTH = 280;
	const INSPECT_WIDTH = 300;
	/** Below this width the two panels stack in one column beneath the device. */
	const SINGLE_COLUMN_BELOW = 560;

	/** How large the device can be drawn in a stage of this size; never enlarged, never vanishing. */
	const scaleFor = (width: number, height: number, sideMargin: number): number =>
		Math.max(
			0.1,
			Math.min(
				1,
				(height - BAR - MARGIN * 2) / (device.height + 24),
				(width - sideMargin * 2) / (device.width + 24)
			)
		) || 1;

	let designWidth = $state(0);
	let designHeight = $state(0);
	/**
	 * The device's size comes first. A side panel stays beside the device only
	 * while that costs the device nothing; otherwise it moves beneath, where the
	 * page scrolls to reach it. The Changes panel goes first, then the inspector.
	 */
	const layout = $derived.by((): 'beside' | 'inspector-beside' | 'beneath' => {
		const largest = scaleFor(designWidth, designHeight, MIN_SIDE_MARGIN) - 0.001;
		if (scaleFor(designWidth - CHANGES_WIDTH - INSPECT_WIDTH, designHeight, MARGIN) >= largest) return 'beside';
		if (scaleFor(designWidth - INSPECT_WIDTH, designHeight, MARGIN) >= largest) return 'inspector-beside';
		return 'beneath';
	});
	const scale = $derived(scaleFor(stageWidth, stageHeight, MIN_SIDE_MARGIN));
	const pending = $derived(studio.changes.filter((c) => c.status === 'pending'));
	const resolved = $derived(studio.changes.filter((c) => c.status !== 'pending'));
	const comments = $derived(pending.filter((c) => c.kind === 'note'));
	const activeComment = $derived(comments.find((c) => c.id === activeId) ?? null);
	/** Screen position for the comment bubble, just right of its pin and kept inside the window. */
	const bubble = $derived.by(() => {
		if (!activeId || !bubblePoint || !frame || !stageWidth || !stageHeight) return null;
		const rect = frame.getBoundingClientRect();
		return {
			// The pin is 28px tall and sits above and right of its point; the composer starts beside it.
			left: Math.min(rect.left + (bubblePoint.x + 28) * scale + 8, window.innerWidth - 296),
			top: Math.max(8, Math.min(rect.top + (bubblePoint.y - 28) * scale, window.innerHeight - 140))
		};
	});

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

	/** Tell the frame which comment pins to draw on the current screen. */
	function syncPins(): void {
		const pins: PinSpec[] = comments
			.filter((c) => c.anchor && c.screen === studio.path)
			.map((c) => ({ id: c.id, label: String(comments.indexOf(c) + 1), ref: c.element, anchor: c.anchor! }));
		if (draft) pins.push({ id: 'draft', label: '', ref: draft.element, anchor: draft.anchor });
		send({ type: 'appstudio:pins', pins, active: activeId });
	}

	function closeComment(): void {
		draft = null;
		activeId = null;
		bubblePoint = null;
	}
	function openComment(change: Change, point: Point | null = null): void {
		draft = null;
		activeId = change.id;
		commentText = change.after;
		// Without a point, the frame reports the pin's position once it is told which pin is active.
		bubblePoint = point;
	}
	async function saveComment(event?: Event): Promise<void> {
		event?.preventDefault();
		const text = commentText.trim();
		if (!text) return;
		if (draft) await record({ kind: 'note', after: text, anchor: draft.anchor }, draft.element);
		else if (activeComment) {
			await api.update(activeComment.id, text);
			await refreshChanges();
		}
		closeComment();
	}
	async function deleteComment(): Promise<void> {
		if (activeComment) await dismiss(activeComment);
		closeComment();
	}
	function commentKey(event: KeyboardEvent): void {
		if (event.key === 'Escape') closeComment();
		else if (event.key === 'Enter' && !event.shiftKey) saveComment(event);
	}

	/** A click anywhere outside the composer closes it, as pressing Escape does. */
	function clickAway(event: PointerEvent): void {
		if (activeId && !(event.target as Element).closest('.bubble')) closeComment();
	}

	function setMode(next: typeof mode): void {
		mode = next;
		if (next !== 'design') selected = null;
		if (next === 'interact' || activeId === 'draft') closeComment();
	}

	/** The frame loaded or moved to another screen: sync mode and re-apply that screen's previews. */
	function arrived(path: string): void {
		studio.path = pathInput = stripBase(path);
		selected = null;
		closeComment();
		send({ type: 'appstudio:init', mode });
		syncPins();
		for (const change of pending) if (change.screen === studio.path) preview(change);
	}

	function onmessage(event: MessageEvent<AgentMessage>): void {
		if (!frame || event.source !== frame.contentWindow) return;
		const message = event.data;
		if (message.type === 'appstudio:ready') arrived(message.path);
		// Client-side navigation: give the new screen a moment to render first.
		else if (message.type === 'appstudio:navigated') setTimeout(() => arrived(message.path), 150);
		else if (message.type === 'appstudio:selected') {
			selected = message.element;
			if (message.element) closeComment();
		}
		else if (message.type === 'appstudio:text-edited') {
			record({ kind: 'text', before: message.before, after: message.after }, message.element);
		} else if (message.type === 'appstudio:comment-placed') {
			draft = { element: message.element, anchor: message.anchor };
			activeId = 'draft';
			commentText = '';
			bubblePoint = message.point;
		} else if (message.type === 'appstudio:pin-clicked') {
			const change = comments.find((c) => c.id === message.id);
			if (change) openComment(change, message.point);
		} else if (message.type === 'appstudio:pin-moved') bubblePoint = message.point;
	}

	async function record(edit: Pick<ChangeInput, 'kind' | 'property' | 'before' | 'after' | 'anchor'>, element: ElementInfo) {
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
		// Only pending comments have a pin number.
		const number = comments.indexOf(change) + 1;
		return number ? `comment ${number}: ${change.after}` : `comment: ${change.after}`;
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
	});
	$effect(syncPins);
	$effect(() => {
		if (bubble) commentBox?.focus();
	});

	// A screen picked on the Screens page (or a hash change) points the frame at it.
	$effect(() => {
		if (APP_BASE + studio.path !== frameSrc && studio.path !== pathInput) {
			pathInput = studio.path;
			frameSrc = APP_BASE + studio.path;
		}
	});
</script>

<svelte:window {onmessage} onpointerdown={clickAway} />

<div class="design" bind:clientWidth={designWidth} bind:clientHeight={designHeight}>
<div class="panes {layout}" class:single={layout === 'beneath' && designWidth < SINGLE_COLUMN_BELOW}>
	<aside class="changes">
		<h2>Changes <span class="muted">{pending.length} pending</span></h2>
		{#if pending.length === 0}
			<p class="muted empty">
				Click an element in the app to select it, then edit it on the right. Double-click text to rewrite it. Switch to
				Comment to pin a note for your agent anywhere in the app.
			</p>
		{/if}
		<ul>
			{#each pending as change (change.id)}
				<li>
					<button
						class="row"
						onclick={() =>
							change.kind === 'note' && change.anchor && change.screen === studio.path
								? openComment(change)
								: send({ type: 'appstudio:select', ref: change.element })}
					>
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
				<button type="button" class:active={mode === 'design'} onclick={() => setMode('design')}>Design</button>
				<button
					type="button"
					class="icon"
					class:active={mode === 'comment'}
					onclick={() => setMode('comment')}
					aria-label="Comment"
					title="Comment: pin a note for your agent"
				>
					<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
						<path
							d="M3.500 16.500V10a6.500 6.500 0 1 1 6.500 6.500H3.500Z"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
							stroke-linejoin="round"
						/>
					</svg>
				</button>
				<button type="button" class:active={mode === 'interact'} onclick={() => setMode('interact')}>Use app</button>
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
			<Inspector element={selected} onstyle={editStyle} ontext={editText} />
		{:else}
			<p class="muted empty">
				{mode === 'design'
					? 'Nothing selected.'
					: mode === 'comment'
						? 'Click any spot in the app to pin a comment for your agent, for example “add more drop shadow”.'
						: 'Using the app. Switch to Design to select and edit elements.'}
			</p>
		{/if}
	</aside>
</div>

	{#if bubble}
		<form class="bubble" style:left="{bubble.left}px" style:top="{bubble.top}px" onsubmit={saveComment}>
			<textarea
				bind:this={commentBox}
				bind:value={commentText}
				rows="1"
				placeholder="Add a comment"
				aria-label="Comment for your agent"
				onkeydown={commentKey}
			></textarea>
			<div class="actions">
				{#if activeComment}
					<button type="button" class="tool" onclick={deleteComment} aria-label="Delete comment" title="Delete comment">
						<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
							<path
								d="M4.500 6h11M8 6V4.500h4V6m-6.500 0 .7 9.500h7.600l.7-9.500M8.500 8.500v4.500m3-4.500v4.500"
								fill="none"
								stroke="currentColor"
								stroke-width="1.500"
								stroke-linecap="round"
								stroke-linejoin="round"
							/>
						</svg>
					</button>
				{/if}
				<button
					type="submit"
					class="send"
					disabled={!commentText.trim()}
					aria-label={activeComment ? 'Save comment' : 'Add comment'}
					title={activeComment ? 'Save comment' : 'Add comment'}
				>
					<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
						<path
							d="M10 15.500v-11m0 0L5.500 9M10 4.500 14.500 9"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					</svg>
				</button>
			</div>
		</form>
	{/if}
</div>

<style>
	/* Measured to choose the layout; it never scrolls, so its size is stable. */
	.design {
		height: 100%;
		overflow: hidden;
	}
	.panes {
		display: grid;
		grid-template-columns: 280px 1fr 300px;
		grid-template-areas: 'changes stage inspect';
		height: 100%;
	}
	/* Narrower windows: the device keeps the full height and all the width it
	   can use, and the panels that no longer fit beside it sit beneath. */
	.panes.inspector-beside {
		grid-template-columns: 1fr 300px;
		grid-template-rows: 100% max-content;
		grid-template-areas:
			'stage inspect'
			'changes changes';
		overflow-y: auto;
	}
	.panes.beneath {
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 100% max-content;
		grid-template-areas:
			'stage stage'
			'changes inspect';
		overflow-y: auto;
	}
	.panes.beneath.single {
		grid-template-columns: 1fr;
		grid-template-rows: 100% max-content max-content;
		grid-template-areas:
			'stage'
			'changes'
			'inspect';
	}
	aside {
		background: var(--panel) var(--grain);
		overflow-y: auto;
		min-height: 0;
	}
	.changes {
		grid-area: changes;
		border-right: 1px solid var(--line);
	}
	.inspect {
		grid-area: inspect;
		border-left: 1px solid var(--line);
	}
	.inspector-beside .changes,
	.beneath aside {
		overflow-y: visible;
		border-top: 1px solid var(--line);
	}
	.inspector-beside .changes,
	.single .changes {
		border-right: none;
	}
	.beneath .inspect {
		border-left: none;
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
		grid-area: stage;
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
	.modes .icon {
		display: flex;
		align-items: center;
		padding: 4px 9px;
	}
	.modes button + button {
		border-left: none;
	}
	.modes button:last-child {
		border-radius: 0 6px 6px 0;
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
	.bubble {
		position: fixed;
		z-index: 10;
		width: 280px;
		box-sizing: border-box;
		padding: 10px 10px 8px 14px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--field);
		box-shadow: 0 2px 6px var(--shadow), 0 10px 28px var(--shadow);
	}
	.bubble textarea {
		display: block;
		width: 100%;
		box-sizing: border-box;
		/* Grows with the text, up to a few lines. */
		field-sizing: content;
		max-height: 120px;
		padding: 4px 0;
		border: none;
		background: none;
		resize: none;
		font-size: 14px;
	}
	.bubble textarea:focus {
		outline: none;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		margin-top: 4px;
	}
	.tool {
		display: flex;
		margin-right: auto;
		margin-left: -6px;
		padding: 6px;
		border: none;
		background: none;
		color: var(--muted);
	}
	.tool:hover {
		color: var(--error-text);
	}
	.send {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: #3d8fd1;
		color: #fff;
	}
	.send:hover {
		background: #2f7dbd;
	}
	.send:disabled {
		background: var(--button-hover);
		color: var(--muted);
		cursor: default;
	}
	iframe {
		display: block;
		width: 100%;
		height: 100%;
		border: 0;
		background: #fff;
	}
</style>
