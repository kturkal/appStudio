// The frame agent. The appStudio plugin adds this script to every page of the
// user's app. It does nothing unless the page is shown inside the studio, where
// it reports what the designer points at and previews their edits on the live DOM.

import type { AgentMessage, ElementInfo, ElementRef, SourceLoc, StudioMessage, StudioMode } from '../shared/protocol';

/** Computed styles reported for a selected element (the inspector edits these). */
const STYLE_PROPS = [
	'color',
	'background-color',
	'font-size',
	'font-weight',
	'line-height',
	'letter-spacing',
	'text-align',
	'padding-top',
	'padding-right',
	'padding-bottom',
	'padding-left',
	'margin-top',
	'margin-right',
	'margin-bottom',
	'margin-left',
	'gap',
	'width',
	'height',
	'border-radius',
	'border-width',
	'border-color',
	'opacity',
	'display',
	'flex-direction',
	'justify-content',
	'align-items'
];

type SvelteElement = Element & { __svelte_meta?: { loc?: SourceLoc } };

const framed = window.parent !== window;
if (framed) start();

function start(): void {
	let mode: StudioMode = 'interact';
	let selected: HTMLElement | null = null;
	let hovered: HTMLElement | null = null;
	let editing: { el: HTMLElement; before: string } | null = null;

	const post = (message: AgentMessage) => window.parent.postMessage(message, location.origin);
	const currentPath = () => location.pathname + location.search;

	// ---- Overlay: outlines drawn above the app, isolated in a shadow root ----
	const host = document.createElement('appstudio-overlay');
	host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
	const shadow = host.attachShadow({ mode: 'open' });
	shadow.innerHTML = `<style>
		.box { position: fixed; box-sizing: border-box; display: none; pointer-events: none; }
		.hover { border: 1px dashed #4a9bd6; }
		.selected { border: 2px solid #4a9bd6; }
		.label { position: absolute; left: -2px; bottom: 100%; background: #4a9bd6; color: #fff;
			font: 600 10px/16px system-ui, sans-serif; padding: 0 5px; border-radius: 3px 3px 0 0; white-space: nowrap; }
	</style><div class="box hover"></div><div class="box selected"><span class="label"></span></div>`;
	const hoverBox = shadow.querySelector<HTMLElement>('.hover')!;
	const selectedBox = shadow.querySelector<HTMLElement>('.selected')!;
	const label = shadow.querySelector<HTMLElement>('.label')!;

	const place = (box: HTMLElement, el: HTMLElement | null) => {
		if (!el || !el.isConnected || mode !== 'design') {
			box.style.display = 'none';
			return;
		}
		const r = el.getBoundingClientRect();
		box.style.display = 'block';
		box.style.left = `${r.left}px`;
		box.style.top = `${r.top}px`;
		box.style.width = `${r.width}px`;
		box.style.height = `${r.height}px`;
	};
	const draw = () => {
		place(hoverBox, hovered && hovered !== selected ? hovered : null);
		place(selectedBox, selected);
		if (selected) label.textContent = selected.tagName.toLowerCase();
		requestAnimationFrame(draw);
	};

	// ---- Mapping DOM elements to source ----
	const locOf = (el: Element): SourceLoc | undefined => (el as SvelteElement).__svelte_meta?.loc;
	const sameLoc = (a: SourceLoc, b: SourceLoc) => a.file === b.file && a.line === b.line && a.column === b.column;

	/** Nearest element (self or ancestor) that Svelte recorded a source location for. */
	const withSource = (start: Element | null): HTMLElement | null => {
		for (let el = start; el && el !== document.documentElement; el = el.parentElement) {
			if (el === host) return null;
			if (locOf(el) && el instanceof HTMLElement) return el;
		}
		return null;
	};
	const siblingsFromSource = (loc: SourceLoc): HTMLElement[] =>
		[...document.body.querySelectorAll<HTMLElement>('*')].filter((el) => {
			const other = locOf(el);
			return other !== undefined && sameLoc(other, loc);
		});
	const find = (ref: ElementRef): HTMLElement | null => siblingsFromSource(ref.source)[ref.index] ?? null;

	const ownText = (el: HTMLElement): string | null =>
		el.childNodes.length > 0 && [...el.childNodes].every((n) => n.nodeType === Node.TEXT_NODE)
			? (el.textContent ?? '').trim()
			: null;

	const selectorOf = (el: HTMLElement): string => {
		const parts: string[] = [];
		for (let node: HTMLElement | null = el; node && node !== document.body && parts.length < 4; node = node.parentElement) {
			let part = node.tagName.toLowerCase();
			if (node.id) part += `#${node.id}`;
			else if (node.classList.length) part += `.${[...node.classList].filter((c) => !c.startsWith('svelte-')).join('.')}`;
			parts.unshift(part.replace(/\.$/, ''));
		}
		return parts.join(' > ');
	};

	const describe = (el: HTMLElement): ElementInfo => {
		const source = locOf(el)!;
		const siblings = siblingsFromSource(source);
		const computed = getComputedStyle(el);
		const rect = el.getBoundingClientRect();
		const file = source.file.split('/').pop() ?? '';
		return {
			source,
			index: Math.max(0, siblings.indexOf(el)),
			tag: el.tagName.toLowerCase(),
			classes: [...el.classList].filter((c) => !c.startsWith('svelte-')),
			text: ownText(el),
			selector: selectorOf(el),
			sameSourceCount: siblings.length,
			scope: /^\+(page|layout|error)(@.*)?\.svelte$/.test(file) ? 'route' : 'component',
			styles: Object.fromEntries(STYLE_PROPS.map((p) => [p, computed.getPropertyValue(p)])),
			rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
		};
	};

	const select = (el: HTMLElement | null) => {
		selected = el;
		post({ type: 'appstudio:selected', element: el ? describe(el) : null });
	};

	// ---- Text editing (double-click) ----
	const finishEditing = () => {
		if (!editing) return;
		const { el, before } = editing;
		editing = null;
		el.removeAttribute('contenteditable');
		const after = (el.textContent ?? '').trim();
		if (after !== before) post({ type: 'appstudio:text-edited', element: describe(el), before, after });
		select(el);
	};

	// ---- Pointer handling: in design mode, clicks select instead of using the app ----
	const intercept = (event: Event) => {
		if (mode !== 'design') return;
		const target = event.target as Element;
		if (editing && editing.el.contains(target)) return;
		event.preventDefault();
		event.stopPropagation();
		if (event.type === 'click') {
			finishEditing();
			select(withSource(target));
		} else if (event.type === 'dblclick') {
			const el = withSource(target);
			if (el && ownText(el) !== null) {
				editing = { el, before: ownText(el)! };
				el.setAttribute('contenteditable', 'plaintext-only');
				el.focus();
			}
		}
	};
	for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'submit']) {
		document.addEventListener(type, intercept, true);
	}
	document.addEventListener(
		'mousemove',
		(event) => {
			hovered = mode === 'design' && !editing ? withSource(event.target as Element) : null;
		},
		true
	);
	document.addEventListener('mouseleave', () => (hovered = null));
	document.addEventListener(
		'keydown',
		(event) => {
			if (!editing) return;
			if (event.key === 'Enter' || event.key === 'Escape') {
				if (event.key === 'Escape') editing.el.textContent = editing.before;
				event.preventDefault();
				finishEditing();
			}
			event.stopPropagation();
		},
		true
	);
	document.addEventListener('focusout', (event) => {
		if (editing && event.target === editing.el) finishEditing();
	});

	// ---- Commands from the studio ----
	window.addEventListener('message', (event: MessageEvent<StudioMessage>) => {
		if (event.source !== window.parent || event.origin !== location.origin) return;
		const message = event.data;
		if (!message || typeof message.type !== 'string') return;

		if (message.type === 'appstudio:init') {
			mode = message.mode;
			if (mode !== 'design') {
				finishEditing();
				selected = hovered = null;
			}
			document.documentElement.style.cursor = mode === 'design' ? 'default' : '';
		} else if (message.type === 'appstudio:select') {
			selected = message.ref ? find(message.ref) : null;
			selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
			if (selected) post({ type: 'appstudio:selected', element: describe(selected) });
		} else if (message.type === 'appstudio:apply' || message.type === 'appstudio:clear') {
			const el = find(message.ref);
			if (!el) return;
			if (message.kind === 'style' && message.property) {
				if (message.type === 'appstudio:apply') el.style.setProperty(message.property, message.value);
				else el.style.removeProperty(message.property);
			} else if (message.kind === 'text') {
				if (message.type === 'appstudio:apply') el.textContent = message.value;
				else if (message.restore !== undefined) el.textContent = message.restore;
			}
			if (el === selected) post({ type: 'appstudio:selected', element: describe(el) });
		}
	});

	// ---- Navigation: tell the studio which screen is showing ----
	const navigated = () => {
		selected = hovered = null;
		post({ type: 'appstudio:navigated', path: currentPath() });
	};
	for (const method of ['pushState', 'replaceState'] as const) {
		const original = history[method].bind(history);
		history[method] = (...args: Parameters<History['pushState']>) => {
			const before = currentPath();
			original(...args);
			if (currentPath() !== before) queueMicrotask(navigated);
		};
	}
	window.addEventListener('popstate', navigated);

	// Svelte records source locations while it mounts the page, so wait for the
	// first one before telling the studio the frame is ready (give up after ~5s).
	const whenMounted = (then: () => void, tries = 0) => {
		if (tries > 300 || [...document.body.querySelectorAll('*')].some(locOf)) then();
		else requestAnimationFrame(() => whenMounted(then, tries + 1));
	};
	const ready = () => {
		document.documentElement.appendChild(host);
		requestAnimationFrame(draw);
		whenMounted(() => post({ type: 'appstudio:ready', path: currentPath() }));
	};
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
	else ready();
}
