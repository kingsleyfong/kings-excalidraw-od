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

// Helpers for MathJax \bbox macro parsing and reconstruction

export interface BBoxOptions {
	enabled: boolean;
	padding?: string;
	background?: string;
	borderThickness?: string;
	borderStyle?: string;
	borderColor?: string;
}

function getOuterBBox(text: string): { options: string; content: string } | null {
	const match = text.match(/^\\bbox\[([^\]]*)\]\{/);
	if (!match) return null;

	const options = match[1];
	const startIndex = match[0].length; // Index after the opening '{'

	let depth = 1;
	let i = startIndex;
	while (i < text.length && depth > 0) {
		if (text[i] === "{") {
			depth++;
		} else if (text[i] === "}") {
			depth--;
		}
		i++;
	}

	if (depth === 0 && i === text.length) {
		const content = text.slice(startIndex, text.length - 1);
		return { options, content };
	}

	return null;
}

function parseBBoxOptions(optionsStr: string): BBoxOptions {
	const opts: BBoxOptions = {
		enabled: true,
		padding: "6px",
		borderThickness: "1.5px",
		borderStyle: "solid",
		borderColor: "sync",
		background: "transparent"
	};

	const parts = optionsStr.split(",").map(p => p.trim()).filter(Boolean);
	for (const part of parts) {
		if (part.startsWith("border:")) {
			const spec = part.replace(/^border:\s*/, "").trim();
			const borderParts = spec.split(/\s+/);
			for (const bp of borderParts) {
				if (/^\d+(\.\d+)?(px|em|pt)$/.test(bp)) {
					opts.borderThickness = bp;
				} else if (["solid", "dashed", "dotted"].includes(bp)) {
					opts.borderStyle = bp;
				} else {
					opts.borderColor = bp;
				}
			}
		} else if (/^\d+(\.\d+)?(px|em|pt)$/.test(part)) {
			opts.padding = part;
		} else {
			opts.background = part;
		}
	}
	return opts;
}

function buildBBox(content: string, opts: BBoxOptions): string {
	if (!opts.enabled) return content;
	const parts: string[] = [];
	if (opts.background && opts.background !== "transparent") {
		parts.push(opts.background);
	}
	if (opts.padding && opts.padding !== "0px") {
		parts.push(opts.padding);
	}

	const borderParts: string[] = [];
	if (opts.borderThickness) borderParts.push(opts.borderThickness);
	if (opts.borderStyle) borderParts.push(opts.borderStyle);
	if (opts.borderColor && opts.borderColor !== "sync") {
		borderParts.push(opts.borderColor);
	}

	if (borderParts.length > 0) {
		parts.push(`border: ${borderParts.join(" ")}`);
	}

	return `\\bbox[${parts.join(", ")}]{${content}}`;
}

function parseDocument(text: string): { color: string | null; box: BBoxOptions | null; content: string } {
	let color: string | null = null;
	let content = text.trim();

	const colorRegex = /^\\color\{([^}]+)\}\s*/;
	const colorMatch = content.match(colorRegex);
	if (colorMatch) {
		color = colorMatch[1];
		content = content.slice(colorMatch[0].length).trim();
	}

	const box = getOuterBBox(content);
	if (box) {
		return {
			color,
			box: parseBBoxOptions(box.options),
			content: box.content
		};
	} else {
		return {
			color,
			box: null,
			content
		};
	}
}

function rebuildDocument(color: string | null, box: BBoxOptions | null, content: string): string {
	let result = content;
	if (box && box.enabled) {
		result = buildBBox(result, box);
	}
	if (color) {
		result = `\\color{${color}} ${result}`;
	}
	return result;
}

function getUpdatedCursor(
	oldText: string,
	newText: string,
	oldContent: string,
	newContent: string,
	currentCursor: number
): number {
	const oldContentIndex = oldText.indexOf(oldContent);
	const newContentIndex = newText.indexOf(newContent);

	if (oldContentIndex === -1 || newContentIndex === -1) {
		return newText.length;
	}

	if (currentCursor < oldContentIndex) {
		return Math.min(newContentIndex, currentCursor);
	} else if (currentCursor > oldContentIndex + oldContent.length) {
		const offsetFromEnd = oldText.length - currentCursor;
		return Math.max(newContentIndex + newContent.length, newText.length - offsetFromEnd);
	} else {
		const relativeOffset = currentCursor - oldContentIndex;
		return newContentIndex + relativeOffset;
	}
}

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

			// 2. Inject the box settings panel
			this.injectBoxPanel(modalEl, editorView);

			// 3. Setup the click outside and Escape key auto-save listeners
			this.setupAutoSave(modalEl, initialText);

			// 4. Intercept and position tooltip dynamically above the input box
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
			const parsed = parseDocument(text);

			dotsContainer.querySelectorAll(".emc-latex-color-dot").forEach((dot) => {
				const c = dot.getAttribute("data-color");
				if (c === parsed.color) {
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
				const parsed = parseDocument(currentText);
				const currentCursor = editorView.state.selection.main.head;
				
				const newText = this.applyColor(currentText, color.latex);
				const cursor = getUpdatedCursor(currentText, newText, parsed.content, parsed.content, currentCursor);

				// Dispatch transaction to CodeMirror preserving cursor position
				editorView.dispatch({
					changes: { from: 0, to: editorView.state.doc.length, insert: newText },
					selection: { anchor: cursor, head: cursor }
				});

				refreshActiveState();
				
				// Also sync the box panel if present
				const syncFn = (modalEl as any)._emcSyncUI;
				if (syncFn) syncFn();
				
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
			const parsed = parseDocument(currentText);
			const currentCursor = editorView.state.selection.main.head;
			
			const newText = this.applyColor(currentText, null);
			const cursor = getUpdatedCursor(currentText, newText, parsed.content, parsed.content, currentCursor);

			editorView.dispatch({
				changes: { from: 0, to: editorView.state.doc.length, insert: newText },
				selection: { anchor: cursor, head: cursor }
			});

			refreshActiveState();
			
			const syncFn = (modalEl as any)._emcSyncUI;
			if (syncFn) syncFn();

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

	private injectBoxPanel(modalEl: HTMLElement, editorView: any): void {
		if (modalEl.querySelector(".emc-latex-box-panel")) return;

		const colorBar = modalEl.querySelector(".emc-latex-color-bar");
		const buttonBar = modalEl.querySelector(".excalidraw-prompt-buttonbar-bottom");
		if (!buttonBar) return;

		const boxPanel = document.createElement("div");
		boxPanel.className = "emc-latex-box-panel";

		// 1. Toggle row
		const toggleRow = document.createElement("div");
		toggleRow.className = "emc-latex-box-toggle-row";

		const toggleLabel = document.createElement("span");
		toggleLabel.className = "emc-latex-box-toggle-label";
		toggleLabel.textContent = "Box Equation:";
		toggleRow.appendChild(toggleLabel);

		const toggleBtn = document.createElement("button");
		toggleBtn.type = "button";
		toggleBtn.className = "emc-latex-box-toggle-btn";
		toggleBtn.title = "Toggle Border Box";
		toggleBtn.innerHTML = `
			<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round">
				<rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
			</svg>
		`;
		toggleRow.appendChild(toggleBtn);
		boxPanel.appendChild(toggleRow);

		// 2. Settings Grid (collapsible)
		const settingsGrid = document.createElement("div");
		settingsGrid.className = "emc-latex-box-settings-grid";
		boxPanel.appendChild(settingsGrid);

		// Helper to create settings row
		const createSettingsRow = (labelText: string, contentEl: HTMLElement) => {
			const row = document.createElement("div");
			row.className = "emc-latex-box-row";
			const label = document.createElement("span");
			label.className = "emc-latex-box-row-label";
			label.textContent = labelText;
			row.appendChild(label);
			row.appendChild(contentEl);
			return row;
		};

		// --- Border Color Palette ---
		const borderColorContainer = document.createElement("div");
		borderColorContainer.className = "emc-border-colors-container";

		// Sync dot (matches text color)
		const syncDot = document.createElement("div");
		syncDot.className = "emc-latex-border-color-dot is-sync";
		syncDot.setAttribute("data-color", "sync");
		syncDot.title = "Sync with Text Color";
		syncDot.innerHTML = `
			<svg viewBox="0 0 24 24" width="10" height="10" stroke="currentColor" stroke-width="3" fill="none">
				<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
				<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
			</svg>
		`;
		borderColorContainer.appendChild(syncDot);

		for (const color of COMMON_COLORS) {
			const dot = document.createElement("div");
			dot.className = "emc-latex-border-color-dot";
			dot.style.backgroundColor = color.hex;
			dot.setAttribute("data-color", color.latex);
			dot.title = `Border: ${color.name}`;
			borderColorContainer.appendChild(dot);
		}
		settingsGrid.appendChild(createSettingsRow("Border Color:", borderColorContainer));

		// --- Background Colors (Fill) ---
		const bgColors = [
			{ name: "Transparent", hex: "transparent" },
			{ name: "Light Yellow", hex: "#feca5726" },
			{ name: "Light Red", hex: "#ff4d4d26" },
			{ name: "Light Green", hex: "#1dd1a126" },
			{ name: "Light Blue", hex: "#54a0ff26" },
			{ name: "Light Purple", hex: "#5f27cd26" },
			{ name: "Light Gray", hex: "#88888826" }
		];

		const bgContainer = document.createElement("div");
		bgContainer.className = "emc-bg-colors-container";

		for (const bg of bgColors) {
			const dot = document.createElement("div");
			dot.className = `emc-latex-bg-dot${bg.hex === "transparent" ? " is-clear" : ""}`;
			if (bg.hex !== "transparent") {
				dot.style.backgroundColor = bg.hex;
			}
			dot.setAttribute("data-color", bg.hex);
			dot.title = `Fill: ${bg.name}`;
			bgContainer.appendChild(dot);
		}
		settingsGrid.appendChild(createSettingsRow("Background:", bgContainer));

		// --- Thickness Button Group ---
		const thicknessContainer = document.createElement("div");
		thicknessContainer.className = "emc-button-group emc-thickness-group";
		["1px", "1.5px", "2px", "3px"].forEach((val) => {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "emc-btn";
			btn.setAttribute("data-value", val);
			btn.textContent = val;
			thicknessContainer.appendChild(btn);
		});
		settingsGrid.appendChild(createSettingsRow("Thickness:", thicknessContainer));

		// --- Style Button Group ---
		const styleContainer = document.createElement("div");
		styleContainer.className = "emc-button-group emc-style-group";
		["solid", "dashed", "dotted"].forEach((val) => {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "emc-btn";
			btn.setAttribute("data-value", val);
			btn.textContent = val;
			styleContainer.appendChild(btn);
		});
		settingsGrid.appendChild(createSettingsRow("Style:", styleContainer));

		// --- Padding Button Group ---
		const paddingContainer = document.createElement("div");
		paddingContainer.className = "emc-button-group emc-padding-group";
		["2px", "4px", "6px", "8px"].forEach((val) => {
			const btn = document.createElement("button");
			btn.type = "button";
			btn.className = "emc-btn";
			btn.setAttribute("data-value", val);
			btn.textContent = val;
			paddingContainer.appendChild(btn);
		});
		settingsGrid.appendChild(createSettingsRow("Padding:", paddingContainer));


		// --- Synchronization Logic ---
		const syncModalUI = () => {
			const text = editorView.state.doc.toString();
			const parsed = parseDocument(text);

			if (parsed.box && parsed.box.enabled) {
				toggleBtn.classList.add("is-active");
				settingsGrid.style.display = "flex";

				// Sync border color dots
				boxPanel.querySelectorAll(".emc-latex-border-color-dot").forEach((dot) => {
					const c = dot.getAttribute("data-color");
					if (c === parsed.box?.borderColor) {
						dot.classList.add("is-active");
					} else {
						dot.classList.remove("is-active");
					}
				});

				// Sync background dots
				boxPanel.querySelectorAll(".emc-latex-bg-dot").forEach((dot) => {
					const c = dot.getAttribute("data-color");
					if (c === parsed.box?.background) {
						dot.classList.add("is-active");
					} else {
						dot.classList.remove("is-active");
					}
				});

				// Sync segmented button groups
				const syncGroup = (selector: string, val: string | undefined) => {
					boxPanel.querySelectorAll(`${selector} .emc-btn`).forEach((btn) => {
						if (btn.getAttribute("data-value") === val) {
							btn.classList.add("is-active");
						} else {
							btn.classList.remove("is-active");
						}
					});
				};
				syncGroup(".emc-thickness-group", parsed.box.borderThickness);
				syncGroup(".emc-style-group", parsed.box.borderStyle);
				syncGroup(".emc-padding-group", parsed.box.padding);
			} else {
				toggleBtn.classList.remove("is-active");
				settingsGrid.style.display = "none";
			}
		};

		// Store sync function on modalEl so the color bar can call it
		(modalEl as any)._emcSyncUI = syncModalUI;

		// --- Edit Handlers ---
		const updateBoxSetting = (updater: (box: BBoxOptions) => void) => {
			const text = editorView.state.doc.toString();
			const parsed = parseDocument(text);
			const currentCursor = editorView.state.selection.main.head;

			const box = parsed.box || {
				enabled: true,
				padding: "6px",
				borderThickness: "1.5px",
				borderStyle: "solid",
				borderColor: "sync",
				background: "transparent"
			};
			box.enabled = true;

			updater(box);

			const newText = rebuildDocument(parsed.color, box, parsed.content);
			const cursor = getUpdatedCursor(text, newText, parsed.content, parsed.content, currentCursor);

			editorView.dispatch({
				changes: { from: 0, to: text.length, insert: newText },
				selection: { anchor: cursor, head: cursor }
			});

			syncModalUI();
			editorView.focus();
		};

		// Toggle button handler
		toggleBtn.onclick = () => {
			const text = editorView.state.doc.toString();
			const parsed = parseDocument(text);
			const currentCursor = editorView.state.selection.main.head;

			let newBox: BBoxOptions | null = null;
			if (parsed.box && parsed.box.enabled) {
				newBox = null;
			} else {
				newBox = {
					enabled: true,
					padding: "6px",
					borderThickness: "1.5px",
					borderStyle: "solid",
					borderColor: "sync",
					background: "transparent"
				};
			}

			const newText = rebuildDocument(parsed.color, newBox, parsed.content);
			const cursor = getUpdatedCursor(text, newText, parsed.content, parsed.content, currentCursor);

			editorView.dispatch({
				changes: { from: 0, to: text.length, insert: newText },
				selection: { anchor: cursor, head: cursor }
			});

			syncModalUI();
			editorView.focus();
		};

		// Segmented button group click handlers
		const setupGroupHandlers = (selector: string, key: keyof BBoxOptions) => {
			boxPanel.querySelectorAll(`${selector} .emc-btn`).forEach((btn) => {
				btn.addEventListener("click", () => {
					const val = btn.getAttribute("data-value");
					if (val) {
						updateBoxSetting((b) => {
							(b as any)[key] = val;
						});
					}
				});
			});
		};
		setupGroupHandlers(".emc-thickness-group", "borderThickness");
		setupGroupHandlers(".emc-style-group", "borderStyle");
		setupGroupHandlers(".emc-padding-group", "padding");

		// Border color dots click handlers
		borderColorContainer.querySelectorAll(".emc-latex-border-color-dot").forEach((dot) => {
			dot.addEventListener("click", () => {
				const col = dot.getAttribute("data-color");
				if (col) {
					updateBoxSetting((b) => {
						b.borderColor = col;
					});
				}
			});
		});

		// Background dots click handlers
		bgContainer.querySelectorAll(".emc-latex-bg-dot").forEach((dot) => {
			dot.addEventListener("click", () => {
				const bg = dot.getAttribute("data-color");
				if (bg) {
					updateBoxSetting((b) => {
						b.background = bg;
					});
				}
			});
		});

		// Insert box panel
		if (colorBar) {
			colorBar.parentNode?.insertBefore(boxPanel, colorBar.nextSibling);
		} else {
			buttonBar.parentNode?.insertBefore(boxPanel, buttonBar);
		}

		// Initial sync
		syncModalUI();

		// Listen to CodeMirror keystrokes to sync active states
		const cmContent = modalEl.querySelector(".cm-content");
		if (cmContent) {
			cmContent.addEventListener("keyup", syncModalUI);
			cmContent.addEventListener("input", syncModalUI);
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
