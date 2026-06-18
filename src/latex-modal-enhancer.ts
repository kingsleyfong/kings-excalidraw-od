import { CompanionSettings } from "./types";

const COMMON_COLORS = [
	{ name: "red", hex: "#ff4d4d", latex: "red" },
	{ name: "orange", hex: "#ff9f43", latex: "orange" },
	{ name: "yellow", hex: "#feca57", latex: "yellow" },
	{ name: "green", hex: "#1dd1a1", latex: "green" },
	{ name: "blue", hex: "#54a0ff", latex: "blue" },
	{ name: "purple", hex: "#5f27cd", latex: "purple" },
	{ name: "pink", hex: "#ff9ff3", latex: "pink" },
	{ name: "cyan", hex: "#00d2d3", latex: "cyan" }
];

/**
 * Automatically intercepts the Excalidraw native LaTeX prompt modal,
 * adding color dots, auto-saving on close/click out, and repositioning the preview.
 */
export class LaTexModalEnhancer {
	private observer: MutationObserver | null = null;
	private modalObserver: MutationObserver | null = null;

	constructor(private plugin: any, private settings: CompanionSettings) {}

	/** Start observing document.body for the LaTeX modal container */
	start(): void {
		if (this.observer) return;

		this.observer = new MutationObserver((mutations) => {
			for (const m of mutations) {
				for (let i = 0; i < m.addedNodes.length; i++) {
					const node = m.addedNodes[i];
					if (node instanceof HTMLElement) {
						if (node.classList.contains("modal-container")) {
							this.watchModalContainer(node);
						} else {
							// Just in case the modal itself was added directly to body
							this.checkForModal(node);
						}
					}
				}
				for (let i = 0; i < m.removedNodes.length; i++) {
					const node = m.removedNodes[i];
					if (node instanceof HTMLElement && node.classList.contains("modal-container")) {
						this.unwatchModalContainer();
					}
				}
			}
		});

		this.observer.observe(document.body, { childList: true, subtree: false });

		// Check if a modal container already exists upon startup
		const existingContainer = document.querySelector(".modal-container") as HTMLElement;
		if (existingContainer) {
			this.watchModalContainer(existingContainer);
		}
	}

	/** Stop observing */
	destroy(): void {
		if (this.observer) {
			this.observer.disconnect();
			this.observer = null;
		}
		this.unwatchModalContainer();
	}

	// ─── Private Helpers ───

	private watchModalContainer(container: HTMLElement): void {
		this.unwatchModalContainer();

		// Check immediately
		this.checkForModal(container);

		// Observe container children
		this.modalObserver = new MutationObserver((mutations) => {
			for (const m of mutations) {
				for (let i = 0; i < m.addedNodes.length; i++) {
					const node = m.addedNodes[i];
					if (node instanceof HTMLElement) {
						this.checkForModal(node);
					}
				}
			}
		});
		this.modalObserver.observe(container, { childList: true, subtree: true });
	}

	private unwatchModalContainer(): void {
		if (this.modalObserver) {
			this.modalObserver.disconnect();
			this.modalObserver = null;
		}
	}

	private checkForModal(node: HTMLElement): void {
		const modalEl = node.classList.contains("excalidraw-LatexPrompt")
			? node
			: node.querySelector(".excalidraw-LatexPrompt") as HTMLElement;

		if (modalEl) {
			this.enhanceModal(modalEl);
		}
	}

	private enhanceModal(modalEl: HTMLElement): void {
		// Wait a brief moment for CodeMirror to mount and render the document
		setTimeout(() => {
			const cmContent = modalEl.querySelector(".cm-content");
			const editorView = (cmContent as any)?.cmView?.view;
			if (!editorView) return;

			const initialText = editorView.state.doc.toString();
			
			// 1. Inject the color dot selector bar
			this.injectColorBar(modalEl, editorView);

			// 2. Setup the click outside and Escape key auto-save listeners
			this.setupAutoSave(modalEl, initialText);

			// 3. Intercept and position tooltip dynamically above the input box
			const activeTooltips = new Set<HTMLElement>();
			const attrObservers: MutationObserver[] = [];
			
			const positionTooltip = (t: HTMLElement) => {
				const cmEditor = modalEl.querySelector(".cm-editor");
				if (!cmEditor) return;
				const editorRect = cmEditor.getBoundingClientRect();
				const tooltipRect = t.getBoundingClientRect();
				
				const left = editorRect.left + (editorRect.width - tooltipRect.width) / 2;
				const top = editorRect.top - tooltipRect.height - 12;

				t.style.setProperty("position", "fixed", "important");
				t.style.setProperty("left", `${left}px`, "important");
				t.style.setProperty("top", `${top}px`, "important");
				t.style.setProperty("transform", "none", "important");
			};

			const tooltipObserver = new MutationObserver(() => {
				const tooltips = document.querySelectorAll(".cm-tooltip");
				tooltips.forEach((t) => {
					if (t instanceof HTMLElement) {
						positionTooltip(t);
						
						if (!activeTooltips.has(t)) {
							activeTooltips.add(t);
							
							const attrObserver = new MutationObserver(() => {
								if (document.contains(t)) {
									positionTooltip(t);
								} else {
									attrObserver.disconnect();
									activeTooltips.delete(t);
									const index = attrObservers.indexOf(attrObserver);
									if (index > -1) attrObservers.splice(index, 1);
								}
							});
							attrObserver.observe(t, { attributes: true, attributeFilter: ["style", "class"] });
							attrObservers.push(attrObserver);
						}
					}
				});
			});
			tooltipObserver.observe(document.body, { childList: true, subtree: true });

			// Clean up observers when modal is removed
			const removalObserver = new MutationObserver(() => {
				if (!document.contains(modalEl)) {
					tooltipObserver.disconnect();
					attrObservers.forEach((obs) => obs.disconnect());
					removalObserver.disconnect();
				}
			});
			removalObserver.observe(document.body, { childList: true, subtree: true });

		}, 60);
	}

	private injectColorBar(modalEl: HTMLElement, editorView: any): void {
		// Prevent double injection
		if (modalEl.querySelector(".emc-latex-color-bar")) return;

		const buttonBar = modalEl.querySelector(".excalidraw-prompt-buttonbar-bottom");
		if (!buttonBar) return;

		const colorBar = document.createElement("div");
		colorBar.className = "emc-latex-color-bar";

		const label = document.createElement("span");
		label.className = "emc-latex-color-bar-label";
		label.textContent = "Color:";
		colorBar.appendChild(label);

		const dotsContainer = document.createElement("div");
		dotsContainer.style.display = "flex";
		dotsContainer.style.gap = "8px";
		colorBar.appendChild(dotsContainer);

		// Helper to update active status
		const refreshActiveState = () => {
			const text = editorView.state.doc.toString();
			const match = text.match(/^\\color\{([^}]+)\}/);
			const activeColor = match ? match[1] : null;

			dotsContainer.querySelectorAll(".emc-latex-color-dot").forEach((dot) => {
				const c = dot.getAttribute("data-color");
				if (c === activeColor) {
					dot.classList.add("is-active");
				} else {
					dot.classList.remove("is-active");
				}
			});
		};

		// Add color dots
		for (const color of COMMON_COLORS) {
			const dot = document.createElement("div");
			dot.className = "emc-latex-color-dot";
			dot.style.backgroundColor = color.hex;
			dot.setAttribute("data-color", color.latex);
			dot.title = `Prepend \\color{${color.latex}}`;

			dot.onclick = () => {
				const currentText = editorView.state.doc.toString();
				const currentCursor = editorView.state.selection.main.head;
				const newText = this.applyColor(currentText, color.latex);
				
				const oldMatch = currentText.match(/^\\color\{([^}]+)\}\s*/);
				const oldLen = oldMatch ? oldMatch[0].length : 0;
				const newLen = `\\color{${color.latex}} `.length;
				const offset = newLen - oldLen;
				const newCursor = Math.max(0, currentCursor + offset);

				// Dispatch transaction to CodeMirror preserving cursor position
				editorView.dispatch({
					changes: { from: 0, to: editorView.state.doc.length, insert: newText },
					selection: { anchor: newCursor, head: newCursor }
				});

				refreshActiveState();
				editorView.focus();
			};

			dotsContainer.appendChild(dot);
		}

		// Add clear color button (X dot)
		const clearDot = document.createElement("div");
		clearDot.className = "emc-latex-color-clear";
		clearDot.textContent = "×";
		clearDot.title = "Clear Color";
		clearDot.onclick = () => {
			const currentText = editorView.state.doc.toString();
			const currentCursor = editorView.state.selection.main.head;
			const newText = this.applyColor(currentText, null);

			const oldMatch = currentText.match(/^\\color\{([^}]+)\}\s*/);
			const oldLen = oldMatch ? oldMatch[0].length : 0;
			const offset = -oldLen;
			const newCursor = Math.max(0, currentCursor + offset);

			editorView.dispatch({
				changes: { from: 0, to: editorView.state.doc.length, insert: newText },
				selection: { anchor: newCursor, head: newCursor }
			});

			refreshActiveState();
			editorView.focus();
		};
		colorBar.appendChild(clearDot);

		// Insert color bar before the button bar
		buttonBar.parentNode?.insertBefore(colorBar, buttonBar);

		// Synchronize active states initially
		refreshActiveState();

		// Listen to key events to update active state dynamically when typing
		const cmContent = modalEl.querySelector(".cm-content");
		if (cmContent) {
			cmContent.addEventListener("keyup", refreshActiveState);
			cmContent.addEventListener("input", refreshActiveState);
		}
	}

	private applyColor(text: string, color: string | null): string {
		const colorRegex = /^\\color\{([^}]+)\}\s*/;
		if (color) {
			const replacement = `\\color{${color}} `;
			if (colorRegex.test(text)) {
				return text.replace(colorRegex, replacement);
			} else {
				return replacement + text;
			}
		} else {
			return text.replace(colorRegex, "");
		}
	}

	private setupAutoSave(modalEl: HTMLElement, initialText: string): void {
		let isSettled = false;

		const tryAutoSave = (e: Event) => {
			if (isSettled) return;

			const cmContent = modalEl.querySelector(".cm-content");
			const editorView = (cmContent as any)?.cmView?.view;
			if (editorView) {
				const currentText = editorView.state.doc.toString();
				
				// Only save if the text is non-empty and has actually changed
				if (currentText.trim().length > 0 && currentText !== initialText) {
					const okButton = modalEl.querySelector(".excalidraw-prompt-buttonbar-bottom button.mod-cta") as HTMLElement;
					if (okButton) {
						isSettled = true;
						e.preventDefault();
						e.stopPropagation();
						okButton.click();
						cleanup();
					}
				}
			}
		};

		const handleMouseDown = (e: MouseEvent) => {
			// If click is outside the modal, trigger auto-save
			if (!modalEl.contains(e.target as Node)) {
				tryAutoSave(e);
				cleanup();
			}
		};

		const handleKeyDown = (e: KeyboardEvent) => {
			// If Escape is pressed, trigger auto-save
			if (e.key === "Escape") {
				tryAutoSave(e);
				cleanup();
			}
		};

		let removalObserver: MutationObserver;

		const cleanup = () => {
			window.removeEventListener("mousedown", handleMouseDown, { capture: true });
			window.removeEventListener("keydown", handleKeyDown, { capture: true });
			if (removalObserver) {
				removalObserver.disconnect();
			}
		};

		window.addEventListener("mousedown", handleMouseDown, { capture: true });
		window.addEventListener("keydown", handleKeyDown, { capture: true });

		// Ensure we clean up listeners if the modal is removed by standard buttons
		removalObserver = new MutationObserver(() => {
			if (!document.contains(modalEl)) {
				cleanup();
			}
		});
		removalObserver.observe(document.body, { childList: true, subtree: true });
	}
}
