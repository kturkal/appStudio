import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Change, ChangeInput, ChangeStatus } from '../shared/protocol.js';

/**
 * The list of design edits. Kept in memory and mirrored to
 * `.appstudio/changes.json` so a dev-server restart does not lose pending work.
 */
export class ChangeLog {
	#changes: Change[] = [];
	#file: string;
	#onChange: () => void;

	constructor(file: string, onChange: () => void = () => {}) {
		this.#file = file;
		this.#onChange = onChange;
		try {
			const saved = JSON.parse(readFileSync(file, 'utf8'));
			if (Array.isArray(saved)) this.#changes = saved;
		} catch {
			// No saved log yet (or an unreadable one): start empty.
		}
	}

	list(status?: ChangeStatus): Change[] {
		return status ? this.#changes.filter((c) => c.status === status) : [...this.#changes];
	}

	get(id: string): Change | undefined {
		return this.#changes.find((c) => c.id === id);
	}

	/**
	 * Record an edit. Repeated edits to the same property of the same element
	 * update the pending change in place and keep the original `before`, so the
	 * agent sees one net change instead of every intermediate value. An edit that
	 * returns to the original value removes the change.
	 */
	record(input: ChangeInput): Change | null {
		const now = new Date().toISOString();
		const existing =
			input.kind === 'note' ? undefined : this.#changes.find((c) => c.status === 'pending' && sameTarget(c, input));

		if (existing) {
			if (existing.before !== undefined && existing.before === input.after) {
				this.#changes = this.#changes.filter((c) => c !== existing);
				this.#save();
				return null;
			}
			existing.after = input.after;
			existing.element = input.element;
			existing.updatedAt = now;
			this.#save();
			return existing;
		}

		if (input.kind !== 'note' && input.before === input.after) return null;

		const change: Change = { ...input, id: randomUUID().slice(0, 8), status: 'pending', createdAt: now, updatedAt: now };
		this.#changes.push(change);
		this.#save();
		return change;
	}

	/** Reword a pending change (used to edit a comment). */
	update(id: string, after: string): Change | undefined {
		const change = this.#changes.find((c) => c.id === id && c.status === 'pending');
		if (!change) return undefined;
		change.after = after;
		change.updatedAt = new Date().toISOString();
		this.#save();
		return change;
	}

	/** Mark changes resolved. Returns the ids that were found. */
	resolve(ids: string[], status: Exclude<ChangeStatus, 'pending'>, resolution?: string): string[] {
		const found: string[] = [];
		for (const change of this.#changes) {
			if (!ids.includes(change.id)) continue;
			change.status = status;
			change.updatedAt = new Date().toISOString();
			if (resolution) change.resolution = resolution;
			found.push(change.id);
		}
		if (found.length) this.#save();
		return found;
	}

	/** Drop applied and dismissed changes. */
	clearResolved(): void {
		this.#changes = this.#changes.filter((c) => c.status === 'pending');
		this.#save();
	}

	#save(): void {
		mkdirSync(dirname(this.#file), { recursive: true });
		writeFileSync(this.#file, JSON.stringify(this.#changes, null, '\t'));
		this.#onChange();
	}
}

function sameTarget(a: Pick<Change, 'kind' | 'screen' | 'element' | 'property'>, b: ChangeInput): boolean {
	return (
		a.kind === b.kind &&
		a.property === b.property &&
		a.screen === b.screen &&
		a.element.index === b.element.index &&
		a.element.source.file === b.element.source.file &&
		a.element.source.line === b.element.source.line &&
		a.element.source.column === b.element.source.column
	);
}
