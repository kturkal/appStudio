<script lang="ts">
	import type { ElementInfo } from '../shared/protocol';

	interface Props {
		element: ElementInfo;
		onstyle: (property: string, value: string) => void;
		ontext: (value: string) => void;
		onnote: (note: string) => void;
	}
	let { element, onstyle, ontext, onnote }: Props = $props();

	let note = $state('');

	const GROUPS: { title: string; fields: { label: string; property: string; color?: boolean }[] }[] = [
		{
			title: 'Type',
			fields: [
				{ label: 'Size', property: 'font-size' },
				{ label: 'Weight', property: 'font-weight' },
				{ label: 'Line height', property: 'line-height' },
				{ label: 'Align', property: 'text-align' },
				{ label: 'Color', property: 'color', color: true }
			]
		},
		{
			title: 'Padding',
			fields: [
				{ label: 'Top', property: 'padding-top' },
				{ label: 'Right', property: 'padding-right' },
				{ label: 'Bottom', property: 'padding-bottom' },
				{ label: 'Left', property: 'padding-left' }
			]
		},
		{
			title: 'Margin',
			fields: [
				{ label: 'Top', property: 'margin-top' },
				{ label: 'Right', property: 'margin-right' },
				{ label: 'Bottom', property: 'margin-bottom' },
				{ label: 'Left', property: 'margin-left' }
			]
		},
		{
			title: 'Layout',
			fields: [
				{ label: 'Width', property: 'width' },
				{ label: 'Height', property: 'height' },
				{ label: 'Gap', property: 'gap' },
				{ label: 'Opacity', property: 'opacity' }
			]
		},
		{
			title: 'Fill and border',
			fields: [
				{ label: 'Fill', property: 'background-color', color: true },
				{ label: 'Radius', property: 'border-radius' },
				{ label: 'Border', property: 'border-width' },
				{ label: 'Border color', property: 'border-color', color: true }
			]
		}
	];

	/** `rgb(79, 124, 255)` -> `#4f7cff`, for the native color picker. */
	function toHex(value: string): string {
		const parts = value.match(/[\d.]+/g);
		if (!parts || parts.length < 3) return '#000000';
		return '#' + parts.slice(0, 3).map((n) => Math.round(Number(n)).toString(16).padStart(2, '0')).join('');
	}

	/** Arrow keys nudge a pixel value by 1 (10 with Shift). */
	function nudge(event: KeyboardEvent, property: string): void {
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		const input = event.currentTarget as HTMLInputElement;
		const match = input.value.match(/^(-?[\d.]+)(px)?$/);
		if (!match) return;
		event.preventDefault();
		const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1);
		const next = `${Math.round((Number(match[1]) + step) * 100) / 100}${match[2] ?? ''}`;
		input.value = next;
		onstyle(property, next);
	}

	function commit(event: Event, property: string): void {
		const value = (event.currentTarget as HTMLInputElement).value.trim();
		if (value && value !== element.styles[property]) onstyle(property, value);
	}

	function addNote(): void {
		if (!note.trim()) return;
		onnote(note.trim());
		note = '';
	}
</script>

<div class="inspector">
	<section class="summary">
		<code class="tag">&lt;{element.tag}{element.classes.length ? '.' + element.classes.join('.') : ''}&gt;</code>
		<div class="source">{element.source.file}:{element.source.line}</div>
		{#if element.scope === 'component'}
			<p class="warning">
				Shared component. An edit here changes every place it is used{element.sameSourceCount > 1
					? ` (${element.sameSourceCount} on this screen)`
					: ''}.
			</p>
		{:else if element.sameSourceCount > 1}
			<p class="warning">Rendered {element.sameSourceCount} times on this screen (a list). An edit changes all of them.</p>
		{/if}
	</section>

	{#if element.text !== null}
		<section>
			<h3>Text</h3>
			<input
				class="wide"
				value={element.text}
				onchange={(event) => ontext(event.currentTarget.value)}
				aria-label="Text content"
			/>
		</section>
	{/if}

	{#each GROUPS as group (group.title)}
		<section>
			<h3>{group.title}</h3>
			<div class="grid">
				{#each group.fields as field (field.property)}
					<label class:span={field.color}>
						<span>{field.label}</span>
						<div class="control">
							{#if field.color}
								<input
									type="color"
									value={toHex(element.styles[field.property])}
									oninput={(event) => onstyle(field.property, event.currentTarget.value)}
									aria-label="{field.label} picker"
								/>
							{/if}
							<input
								value={element.styles[field.property]}
								onchange={(event) => commit(event, field.property)}
								onkeydown={(event) => nudge(event, field.property)}
							/>
						</div>
					</label>
				{/each}
			</div>
		</section>
	{/each}

	<section>
		<h3>Note for the agent</h3>
		<textarea class="wide" rows="3" bind:value={note} placeholder="e.g. make this a sticky header"></textarea>
		<button onclick={addNote} disabled={!note.trim()}>Add note</button>
	</section>
</div>

<style>
	.inspector {
		display: flex;
		flex-direction: column;
	}
	section {
		padding: 12px 14px;
		border-bottom: 1px solid var(--line);
	}
	h3 {
		margin: 0 0 8px;
		font-size: 11px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	.tag {
		color: var(--accent-ink);
		word-break: break-all;
	}
	.source {
		margin-top: 4px;
		color: var(--muted);
		font-size: 12px;
		word-break: break-all;
	}
	.warning {
		margin: 8px 0 0;
		padding: 6px 8px;
		border-radius: 6px;
		background: var(--warn-bg);
		color: var(--warn-text);
		font-size: 12px;
	}
	.grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	label.span {
		grid-column: 1 / -1;
	}
	label span {
		color: var(--muted);
		font-size: 11px;
	}
	.control {
		display: flex;
		gap: 6px;
	}
	.control input:not([type='color']) {
		flex: 1;
		width: 100%;
		box-sizing: border-box;
	}
	input[type='color'] {
		width: 30px;
		height: 26px;
		padding: 1px;
		flex: none;
	}
	.wide {
		width: 100%;
		box-sizing: border-box;
		margin-bottom: 8px;
		resize: vertical;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
