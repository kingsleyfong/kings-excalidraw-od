import { WorkspaceLeaf } from "obsidian";

/**
 * Watches Excalidraw views for ephemeral text-editing textareas.
 * When one appears, calls onAttach(textarea, view). When removed, calls onDetach().
 */
export class TextareaInterceptor {
	private observers = new Map<WorkspaceLeaf, MutationObserver>();
	private activeTextarea: HTMLTextAreaElement | null = null;
	private pollIntervals = new Map<WorkspaceLeaf, ReturnType<typeof setInterval>>();

	constructor(
		private onAttach: (textarea: HTMLTextAreaElement, view: any) => void,
		private onDetach: () => void
	) {}

	/** Start watching a specific Excalidraw leaf */
	watchLeaf(leaf: WorkspaceLeaf): void {
		if (this.observers.has(leaf)) return;

		const view = leaf.view as any;
		const container = this.getExcalidrawContainer(view);
		if (!container) return;

		const observer = new MutationObserver((mutations) => {
			let checkAdded = false;
			let checkRemoved = false;

			for (const m of mutations) {
				if (m.addedNodes.length > 0) {
					checkAdded = true;
				}
				if (m.removedNodes.length > 0 && this.activeTextarea) {
					for (let i = 0; i < m.removedNodes.length; i++) {
						if (this.nodeContains(m.removedNodes[i], this.activeTextarea)) {
							checkRemoved = true;
							break;
						}
					}
				}
			}

			if (checkAdded && !this.activeTextarea) {
				const textarea = container.querySelector("textarea");
				if (textarea && !textarea.closest(".modal-container") && !textarea.closest(".excalidraw-prompt") && !textarea.closest(".excalidraw-dialog")) {
					this.handleAttach(textarea as HTMLTextAreaElement, view);
				}
			}

			if (checkRemoved && this.activeTextarea) {
				if (!container.contains(this.activeTextarea)) {
					this.handleDetach();
				}
			}
		});

		observer.observe(container, { childList: true, subtree: true });
		this.observers.set(leaf, observer);

		// Fallback: poll the semaphore for text editing state changes
		// This catches cases where the MutationObserver misses the textarea
		this.startPolling(leaf, view, container);
	}

	/** Stop watching a specific leaf */
	unwatchLeaf(leaf: WorkspaceLeaf): void {
		const observer = this.observers.get(leaf);
		if (observer) {
			observer.disconnect();
			this.observers.delete(leaf);
		}
		const interval = this.pollIntervals.get(leaf);
		if (interval) {
			clearInterval(interval);
			this.pollIntervals.delete(leaf);
		}
	}

	/** Clean up everything */
	destroy(): void {
		for (const [leaf, observer] of this.observers) {
			observer.disconnect();
		}
		this.observers.clear();
		for (const [leaf, interval] of this.pollIntervals) {
			clearInterval(interval);
		}
		this.pollIntervals.clear();
		if (this.activeTextarea) {
			this.handleDetach();
		}
	}

	// ─── Private ───

	private getExcalidrawContainer(view: any): HTMLElement | null {
		// The Excalidraw plugin stores its container in several possible locations
		try {
			// Try the wrapper ref first (React ref)
			if (view.excalidrawWrapperRef?.current) {
				return view.excalidrawWrapperRef.current as HTMLElement;
			}
			// Try direct container property
			if (view.excalidrawContainer) {
				return view.excalidrawContainer as HTMLElement;
			}
			// Fallback: find the .excalidraw container in the view's content
			if (view.contentEl) {
				return view.contentEl.querySelector(".excalidraw-wrapper") ||
					view.contentEl.querySelector(".excalidraw") ||
					view.contentEl;
			}
		} catch {
			// Graceful fallback
		}
		return null;
	}

	private checkForTextarea(node: Node, view: any): void {
		if (this.activeTextarea) return; // Already tracking one

		if (node instanceof HTMLTextAreaElement) {
			if (!node.closest(".modal-container") && !node.closest(".excalidraw-prompt") && !node.closest(".excalidraw-dialog")) {
				this.handleAttach(node, view);
			}
			return;
		}

		// The textarea might be nested inside an added container div
		if (node instanceof HTMLElement) {
			const textarea = node.querySelector("textarea");
			if (textarea && !textarea.closest(".modal-container") && !textarea.closest(".excalidraw-prompt") && !textarea.closest(".excalidraw-dialog")) {
				this.handleAttach(textarea as HTMLTextAreaElement, view);
			}
		}
	}

	private handleAttach(textarea: HTMLTextAreaElement, view: any): void {
		// Verify this is an Excalidraw text editing textarea
		// (not some unrelated textarea that appeared in the DOM)
		if (this.activeTextarea === textarea) return;

		this.activeTextarea = textarea;
		this.onAttach(textarea, view);
	}

	private handleDetach(): void {
		this.activeTextarea = null;
		this.onDetach();
	}

	private nodeContains(parent: Node, target: Node): boolean {
		if (parent === target) return true;
		if (parent instanceof HTMLElement) {
			return parent.contains(target);
		}
		return false;
	}

	private startPolling(leaf: WorkspaceLeaf, view: any, container: HTMLElement): void {
		if (this.pollIntervals.has(leaf)) return;

		let wasEditing = false;

		const interval = setInterval(() => {
			const isEditing = view.semaphores?.isEditingText === true ||
				view.excalidrawAPI?.getAppState?.()?.editingElement?.type === "text";

			if (isEditing && !wasEditing && !this.activeTextarea) {
				// Text editing just started — find the textarea
				const textarea = container.querySelector("textarea");
				if (textarea && !textarea.closest(".modal-container") && !textarea.closest(".excalidraw-prompt") && !textarea.closest(".excalidraw-dialog")) {
					this.handleAttach(textarea as HTMLTextAreaElement, view);
				}
			} else if (!isEditing && wasEditing && this.activeTextarea) {
				// Text editing just stopped
				this.handleDetach();
			}

			wasEditing = isEditing;
		}, 100);

		this.pollIntervals.set(leaf, interval);
	}
}

export function setTextareaValue(textarea: HTMLTextAreaElement | HTMLInputElement, value: string): void {
	const prototype = textarea instanceof HTMLInputElement
		? HTMLInputElement.prototype
		: HTMLTextAreaElement.prototype;

	const nativeSet = Object.getOwnPropertyDescriptor(
		prototype, "value"
	)?.set;

	if (nativeSet) {
		nativeSet.call(textarea, value);
	} else {
		textarea.value = value;
	}

	textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Set textarea selection range (cursor position).
 */
export function setTextareaCursor(textarea: HTMLTextAreaElement | HTMLInputElement, start: number, end?: number): void {
	// Wrap in setTimeout to ensure it runs after any React/Excalidraw rendering cycle updates the DOM.
	setTimeout(() => {
		if (textarea && typeof textarea.setSelectionRange === "function") {
			textarea.setSelectionRange(start, end ?? start);
			textarea.focus();
		}
	}, 0);
}

/**
 * Update textarea value and selection range simultaneously before dispatching the input event
 * to ensure React's controlled state captures the correct cursor position.
 */
export function updateTextarea(
	textarea: HTMLTextAreaElement | HTMLInputElement,
	value: string,
	selectionStart: number,
	selectionEnd: number
): void {
	const prototype = textarea instanceof HTMLInputElement
		? HTMLInputElement.prototype
		: HTMLTextAreaElement.prototype;

	const nativeSet = Object.getOwnPropertyDescriptor(
		prototype, "value"
	)?.set;

	if (nativeSet) {
		nativeSet.call(textarea, value);
	} else {
		textarea.value = value;
	}

	if (textarea && typeof textarea.setSelectionRange === "function") {
		textarea.setSelectionRange(selectionStart, selectionEnd);
	}

	textarea.dispatchEvent(new Event("input", { bubbles: true }));

	// Progressive asynchronous fallbacks to ensure React/Excalidraw renders don't override the cursor
	for (const delay of [0, 10, 30]) {
		setTimeout(() => {
			if (textarea && typeof textarea.setSelectionRange === "function") {
				textarea.setSelectionRange(selectionStart, selectionEnd);
				textarea.focus();
			}
		}, delay);
	}
}

