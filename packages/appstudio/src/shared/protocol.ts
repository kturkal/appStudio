// Types shared by the Vite plugin (Node), the studio UI, and the frame agent
// that runs inside the user's app. Types only: nothing here is emitted at runtime.

/** Where an element was written, as recorded by Svelte's dev build. */
export interface SourceLoc {
	/** Project-relative path, e.g. `src/lib/Button.svelte`. */
	file: string;
	line: number;
	column: number;
}

/** Identifies one rendered element: its source location plus which rendered copy it is. */
export interface ElementRef {
	source: SourceLoc;
	/** Index among the elements on the page that share `source`. */
	index: number;
}

/** What the frame agent reports about a selected element. */
export interface ElementInfo extends ElementRef {
	tag: string;
	classes: string[];
	/** Own text, when the element holds only text; otherwise null. */
	text: string | null;
	/** Short CSS path, for humans and as a fallback for the agent. */
	selector: string;
	/** How many elements on this screen come from the same source location. */
	sameSourceCount: number;
	/**
	 * `route` when the element is written in a +page/+layout file, `component`
	 * when it lives in a shared component (an edit there affects every use).
	 */
	scope: 'route' | 'component';
	styles: Record<string, string>;
	rect: { x: number; y: number; width: number; height: number };
}

export interface Point {
	x: number;
	y: number;
}

/** A comment pin drawn over the app by the frame agent. */
export interface PinSpec {
	id: string;
	/** Text shown inside the pin, e.g. its number. */
	label: string;
	ref: ElementRef;
	anchor: Point;
}

export type ChangeKind = 'style' | 'text' | 'note';
export type ChangeStatus = 'pending' | 'applied' | 'dismissed';

/** One design edit waiting for (or already handled by) the coding agent. */
export interface Change {
	id: string;
	kind: ChangeKind;
	status: ChangeStatus;
	/** Route path the edit was made on, e.g. `/items/1`. */
	screen: string;
	element: ElementRef & Pick<ElementInfo, 'tag' | 'classes' | 'selector' | 'scope' | 'sameSourceCount'>;
	/** CSS property for `style` changes. */
	property?: string;
	before?: string;
	/** New CSS value, new text, or the comment itself. */
	after: string;
	/**
	 * For comments (`note`): where the pin sits inside the element, as fractions
	 * of its width and height (0,0 = top left; 1,1 = bottom right).
	 */
	anchor?: Point;
	createdAt: string;
	updatedAt: string;
	/** Set by the agent when it resolves the change. */
	resolution?: string;
}

export type ChangeInput = Pick<Change, 'kind' | 'screen' | 'element' | 'property' | 'before' | 'after' | 'anchor'>;

export interface Screen {
	name: string;
	path: string;
	/** `route` = discovered from src/routes, `manifest` = listed in appstudio.json. */
	origin: 'route' | 'manifest';
}

export interface ScreensResponse {
	screens: Screen[];
	/** Dynamic routes (e.g. `/items/[id]`) that have no example path yet. */
	needsExample: string[];
}

export type StudioMode = 'design' | 'comment' | 'interact' | 'thumbnail';

/** Studio -> frame agent. */
export type StudioMessage =
	| { type: 'appstudio:init'; mode: StudioMode }
	| { type: 'appstudio:apply'; ref: ElementRef; kind: 'style' | 'text'; property?: string; value: string }
	| { type: 'appstudio:clear'; ref: ElementRef; kind: 'style' | 'text'; property?: string; restore?: string }
	| { type: 'appstudio:select'; ref: ElementRef | null }
	/** The comment pins to show on this screen, and which one has its bubble open. */
	| { type: 'appstudio:pins'; pins: PinSpec[]; active: string | null };

/** Frame agent -> studio. */
export type AgentMessage =
	| { type: 'appstudio:ready'; path: string }
	| { type: 'appstudio:navigated'; path: string }
	| { type: 'appstudio:selected'; element: ElementInfo | null }
	| { type: 'appstudio:text-edited'; element: ElementInfo; before: string; after: string }
	/** Comment mode: the designer clicked a spot. `point` is in frame viewport pixels. */
	| { type: 'appstudio:comment-placed'; element: ElementInfo; anchor: Point; point: Point }
	| { type: 'appstudio:pin-clicked'; id: string; point: Point }
	/** The active pin moved (scroll, layout) or went off the page (`null`). */
	| { type: 'appstudio:pin-moved'; point: Point | null };
