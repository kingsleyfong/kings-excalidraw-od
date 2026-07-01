import { App, Notice, Plugin, PluginSettingTab, Setting, WorkspaceLeaf } from "obsidian";
import { TextareaInterceptor } from "./textarea-interceptor";
import { SnippetEngine } from "./snippet-engine";
import { parseSnippetDefs } from "./snippet-parser";
import { CalcLatexBridge, scanTriggers } from "./calclatex-bridge";
import { GraphRenderer } from "./graph-renderer";
import { VariableStore } from "./variable-store";
import { PreviewTooltip } from "./preview-tooltip";
import { setTextareaValue, updateTextarea } from "./textarea-interceptor";
import { CompanionSettings, DEFAULT_SETTINGS } from "./types";
import { LaTexModalEnhancer } from "./latex-modal-enhancer";
import { SidebarStyleEnhancer } from "./sidebar-style-enhancer";

const EXCALIDRAW_VIEW_TYPE = "excalidraw";

export default class ExcalidrawMathCompanion extends Plugin {
	settings: CompanionSettings = { ...DEFAULT_SETTINGS };

	private interceptor!: TextareaInterceptor;
	private snippetEngine!: SnippetEngine;
	private bridge!: CalcLatexBridge;
	private graphRenderer!: GraphRenderer;
	private variableStore!: VariableStore;
	private previewTooltip!: PreviewTooltip;

	private activeView: any = null;
	private activeTextarea: HTMLTextAreaElement | HTMLInputElement | null = null;
	private inputListenerForPreview: ((e: Event) => void) | null = null;
	private activeBlurHandler: (() => void) | null = null;
	private leafWatchInterval: ReturnType<typeof setInterval> | null = null;
	private modalEnhancer!: LaTexModalEnhancer;
	private sidebarEnhancer!: SidebarStyleEnhancer;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new CompanionSettingTab(this.app, this));

		// Initialize subsystems
		this.bridge = new CalcLatexBridge(this.app);
		this.graphRenderer = new GraphRenderer(this.bridge, this.settings);
		this.variableStore = new VariableStore(this.bridge);
		this.snippetEngine = new SnippetEngine();
		this.previewTooltip = new PreviewTooltip(this.settings);
		this.previewTooltip.create();
		this.sidebarEnhancer = new SidebarStyleEnhancer(this);

		// Set up LaTeX modal enhancer
		this.modalEnhancer = new LaTexModalEnhancer(this, this.settings);
		this.modalEnhancer.start();

		// Load LaTeX Suite snippets
		this.loadSnippets();

		// Set up textarea interception
		this.interceptor = new TextareaInterceptor(
			(textarea, view) => this.onTextareaAttach(textarea, view),
			() => this.onTextareaDetach()
		);

		// Watch for Excalidraw views
		this.registerEvent(
			this.app.workspace.on("layout-change", () => this.watchExcalidrawLeaves())
		);
		this.registerEvent(
			this.app.workspace.on("active-leaf-change", () => this.watchExcalidrawLeaves())
		);

		// Initial scan
		this.app.workspace.onLayoutReady(() => {
			this.watchExcalidrawLeaves();
		});

		// Periodic check for new Excalidraw leaves
		this.leafWatchInterval = setInterval(() => {
			this.watchExcalidrawLeaves();
		}, 1000);



		// Commands
		this.addCommand({
			id: "reload-snippets",
			name: "Reload LaTeX Suite snippets",
			callback: () => {
				this.loadSnippets();
				new Notice("Excalidraw Math Companion: Snippets reloaded");
			},
		});

		this.addCommand({
			id: "check-status",
			name: "Check integration status",
			callback: () => {
				const kclOk = this.bridge.isAvailable();
				const snippetCount = this.snippetEngine ? "loaded" : "not loaded";
				new Notice(
					`EMC Status:\n` +
					`CalcLatex: ${kclOk ? "connected" : "not found"}\n` +
					`Snippets: ${snippetCount}`
				);
			},
		});

		this.addCommand({
			id: "inspect-selected-element",
			name: "Inspect selected element properties",
			callback: () => {
				const leaves = this.app.workspace.getLeavesOfType(EXCALIDRAW_VIEW_TYPE);
				const activeLeaf = leaves.find((l) => l === this.app.workspace.activeLeaf || (this.app.workspace as any).getActiveLeaf() === l);
				const targetView = activeLeaf ? activeLeaf.view as any : (leaves[0] ? leaves[0].view as any : null);
				if (!targetView) {
					new Notice("No active Excalidraw view found");
					return;
				}
				const api = this.getExcalidrawAPI(targetView);
				if (!api) {
					new Notice("Excalidraw API not found on active view");
					return;
				}
				const selectedIds = Object.keys(api.getAppState().selectedElementIds || {});
				if (selectedIds.length === 0) {
					new Notice("No element selected on the canvas");
					return;
				}
				const elements = api.getSceneElements() as any[];
				const el = elements.find((x) => x.id === selectedIds[0]);
				if (!el) {
					new Notice("Selected element not found in scene");
					return;
				}
				console.log("EMC Inspected Element:", el);
				const eq = targetView.excalidrawData && typeof targetView.excalidrawData.getEquation === "function"
					? targetView.excalidrawData.getEquation(el.fileId)
					: null;
				new Notice(
					`ID: ${el.id}\n` +
					`Type: ${el.type}\n` +
					`customData: ${JSON.stringify(el.customData || null)}\n` +
					`Native Eq: ${eq ? JSON.stringify(eq) : "none"}\n` +
					`fileId: ${el.fileId || "none"}`
				);
			}
		});

		// Register LaTeX editing shortcut (using capture phase to intercept before Excalidraw blocks it)
		this.registerDomEvent(window, "keydown", (e: KeyboardEvent) => {
			this.handleLaTeXShortcut(e);
		}, true);

		console.log("[ExcalidrawMathCompanion] Loaded");
	}

	onunload(): void {
		if (this.leafWatchInterval) {
			clearInterval(this.leafWatchInterval);
			this.leafWatchInterval = null;
		}

		this.interceptor?.destroy();
		this.sidebarEnhancer?.destroy();
		this.previewTooltip?.destroy();
		this.snippetEngine?.detach();
		this.modalEnhancer?.destroy();
		console.log("[ExcalidrawMathCompanion] Unloaded");
	}

	// ─── View Watching ───

	private watchExcalidrawLeaves(): void {
		const leaves = this.app.workspace.getLeavesOfType(EXCALIDRAW_VIEW_TYPE);
		for (const leaf of leaves) {
			this.interceptor.watchLeaf(leaf);
			this.sidebarEnhancer.watchLeaf(leaf);
		}
	}

	// ─── Textarea Lifecycle ───

	private onTextareaAttach(textarea: HTMLTextAreaElement | HTMLInputElement, view: any): void {
		this.activeView = view;
		this.activeTextarea = textarea;

		// Attach snippet engine
		if (this.settings.snippetsEnabled) {
			this.snippetEngine.attach(textarea);
		}

		// Attach preview tooltip listener
		if (this.settings.previewTooltipEnabled) {
			this.inputListenerForPreview = () => {
				this.previewTooltip.update(textarea.value, textarea, view);
			};
			textarea.addEventListener("input", this.inputListenerForPreview);
			// Show initial preview if text already contains math
			this.previewTooltip.update(textarea.value, textarea, view);
		}

		// Rebuild variable store from current drawing
		if (this.settings.calclatexEnabled) {
			this.rebuildVariables(view);
		}

		// Store original text for re-edit detection
		const originalText = textarea.value;
		if (textarea instanceof HTMLTextAreaElement) {
			textarea.dataset.emcOriginal = originalText;

			// Store the active editing element ID if available
			const api = this.getExcalidrawAPI(view);
			if (api) {
				const appState = api.getAppState();
				if (appState?.editingElement) {
					textarea.dataset.emcElementId = appState.editingElement.id;
				}
			}
		}

		// Check if this element has a previous KCL result — strip it for re-editing
		this.stripPreviousResult(textarea, view);

		// Listen for when editing ends (textarea blur) to process CalcLatex triggers
		this.activeBlurHandler = async () => {
			if (this.activeTextarea && this.activeBlurHandler) {
				this.activeTextarea.removeEventListener("blur", this.activeBlurHandler);
			}
			this.activeBlurHandler = null;
			const textVal = textarea.value;
			await this.processOnSubmit(textVal, view);

			const elementId = (textarea instanceof HTMLTextAreaElement) ? textarea.dataset.emcElementId : undefined;
			await this.convertTextToLaTexElement(view, textVal, elementId);
			await this.sidebarEnhancer.updateUnderlineIfPresent(view, textVal, elementId);
		};
		textarea.addEventListener("blur", this.activeBlurHandler);
	}

	private onTextareaDetach(): void {
		// Detach snippet engine
		this.snippetEngine.detach();

		// Remove preview listener
		if (this.activeTextarea && this.inputListenerForPreview) {
			this.activeTextarea.removeEventListener("input", this.inputListenerForPreview);
			this.inputListenerForPreview = null;
		}

		// Remove blur listener
		if (this.activeTextarea && this.activeBlurHandler) {
			this.activeTextarea.removeEventListener("blur", this.activeBlurHandler);
			this.activeBlurHandler = null;
		}

		// Hide preview tooltip
		this.previewTooltip.hide();

		this.activeTextarea = null;
		this.activeView = null;
	}

	// ─── CalcLatex Processing ───

	/**
	 * Process the submitted text for CalcLatex triggers.
	 * Called when the textarea loses focus (text editing ends).
	 */
	private async processOnSubmit(text: string, view: any): Promise<void> {
		if (!this.settings.calclatexEnabled) return;
		if (!this.bridge.isAvailable()) return;

		const triggers = scanTriggers(text);
		if (triggers.length === 0) return;

		// Inject persisted variables into engine
		await this.variableStore.injectIntoEngine();

		for (const trigger of triggers) {
			if (trigger.kind === "persist") {
				await this.variableStore.processPersist(trigger.latex);
				continue;
			}

			if (trigger.kind === "evaluate") {
				await this.processEvaluation(trigger, text, view);
			} else if (trigger.kind === "plot") {
				await this.processPlot(trigger, view);
			}
		}
	}

	private async processEvaluation(
		trigger: TriggerMatch,
		fullText: string,
		view: any
	): Promise<void> {
		const result = await this.bridge.evaluate(trigger.latex, trigger.mode);
		if (!result.ok || !result.value) {
			new Notice(`CalcLatex error: ${result.error || "evaluation failed"}`);
			return;
		}

		// Find the text element that was just submitted and update it with the result
		const api = this.getExcalidrawAPI(view);
		if (!api) return;

		// Wait a tick for Excalidraw to commit the text
		await sleep(50);

		const elements = api.getSceneElements();
		const editingId = this.findRecentlyEditedTextElement(elements, fullText);
		if (!editingId) return;

		// Build the new text with the result appended after the trigger
		const resultStr = ` ${result.value}`;

		// Update the element text
		const updated = elements.map((el: any) => {
			if (el.id === editingId) {
				const originalText = el.originalText || el.text || "";
				// Insert result after the trigger, before the closing $
				const newText = this.insertResultIntoText(originalText, trigger, resultStr);
				return {
					...el,
					text: newText,
					originalText: newText,
					rawText: newText,
					customData: {
						...(el.customData || {}),
						kclSource: fullText,
						kclResultLen: resultStr.length,
					},
				};
			}
			return el;
		});

		api.updateScene({ elements: updated });

		// Trigger a re-render so MathJax processes the updated text
		api.refresh();
	}

	private async processPlot(trigger: TriggerMatch, view: any): Promise<void> {
		const api = this.getExcalidrawAPI(view);
		if (!api) return;

		await sleep(50);

		const elements = api.getSceneElements();
		const sourceEl = this.findRecentlyEditedTextElement(elements);
		if (!sourceEl) return;

		const element = elements.find((el: any) => el.id === sourceEl);
		if (!element) return;

		// Get the EA instance for this view
		const ea = this.getEA(view);
		if (!ea) return;

		await this.graphRenderer.renderAndPlace(trigger, element, ea);
	}

	// ─── Helper Methods ───

	private insertResultIntoText(
		text: string,
		trigger: TriggerMatch,
		result: string
	): string {
		// Use the trigger positions (from scanTriggers) to insert after the trigger keyword
		// trigger.to is the end of the trigger within the text; insert result there
		const insertPos = trigger.to;

		if (insertPos > 0 && insertPos <= text.length) {
			return text.slice(0, insertPos) + result + text.slice(insertPos);
		}

		// Fallback: find the closing $ and insert before it
		const closingPatterns = [/(\$\$)\s*$/, /(\$)\s*$/];
		for (const pat of closingPatterns) {
			const m = text.match(pat);
			if (m && m.index !== undefined) {
				return text.slice(0, m.index) + result + text.slice(m.index);
			}
		}

		return text + result;
	}

	private findRecentlyEditedTextElement(elements: any[], textContent?: string): string | null {
		let best: any = null;
		let bestTime = -1;

		// First, try to find an exact text match if textContent is provided
		if (textContent) {
			const trimmedContent = textContent.trim();
			for (const el of elements) {
				if (el.type !== "text" || el.isDeleted) continue;
				const elText = (el.originalText || el.text || "").trim();
				if (elText === trimmedContent) {
					return el.id;
				}
			}
			// If no exact match, try prefix match
			const prefix = trimmedContent.slice(0, 20);
			if (prefix.length > 0) {
				for (const el of elements) {
					if (el.type !== "text" || el.isDeleted) continue;
					const elText = (el.originalText || el.text || "").trim();
					if (elText.includes(prefix)) {
						return el.id;
					}
				}
			}
		}

		// Fallback: Find the text element with the latest update timestamp
		for (const el of elements) {
			if (el.type !== "text" || el.isDeleted) continue;
			const updated = el.updated || 0;
			if (updated > bestTime) {
				best = el;
				bestTime = updated;
			}
		}

		return best?.id ?? null;
	}

	private stripPreviousResult(textarea: HTMLTextAreaElement | HTMLInputElement, view: any): void {
		const api = this.getExcalidrawAPI(view);
		if (!api) return;

		// Check if the element being edited has a stored source expression
		const elements = api.getSceneElements();
		const text = textarea.value;

		for (const el of elements) {
			if (el.type !== "text" || el.isDeleted) continue;
			const elText = el.originalText || el.text || "";
			if (elText !== text) continue;

			if (el.customData?.kclSource) {
				// Restore the original source expression (without result) and place cursor at end
				const source = el.customData.kclSource;
				updateTextarea(textarea, source, source.length, source.length);
				return;
			}
		}
	}

	private getExcalidrawAPI(view: any): any {
		try {
			if (view.excalidrawAPI) return view.excalidrawAPI;
			if (view.getExcalidrawAPI) return view.getExcalidrawAPI();
			// Try through the EA
			const ea = this.getEA(view);
			if (ea) return ea.getExcalidrawAPI();
		} catch {
			// Graceful failure
		}
		return null;
	}

	private getEA(view: any): any {
		try {
			// Try to get ExcalidrawAutomate from the view's plugin
			const plugin = view.plugin;
			if (plugin?.ea) {
				plugin.ea.setView(view);
				return plugin.ea;
			}
			// Try global
			if ((window as any).ExcalidrawAutomate) {
				const ea = (window as any).ExcalidrawAutomate;
				ea.setView(view);
				return ea;
			}
		} catch (err) {
			this.logDebug(`getEA error: ${err.message}\nStack: ${err.stack}`);
		}
		return null;
	}

	private async waitUntilNotSaving(view: any): Promise<void> {
		while (view.semaphores?.saving || view.semaphores?.autosaving || view.semaphores?.forceSaving) {
			await sleep(50);
		}
	}

	private logDebug(message: string): void {
		console.log("[EMC]", message);
		this.app.vault.adapter.append("emc_debug.log", `[${new Date().toISOString()}] ${message}\n`).catch((err) => {
			console.error("Failed to write to emc_debug.log:", err);
		});
	}

	private async convertTextToLaTexElement(view: any, textContent?: string, elementId?: string): Promise<void> {
		this.logDebug("convertTextToLaTexElement start");
		const api = this.getExcalidrawAPI(view);
		if (!api) {
			this.logDebug("convertTextToLaTexElement: No Excalidraw API found");
			return;
		}

		let ea: any = null;
		try {
			// Wait for any concurrent saving to finish first
			await this.waitUntilNotSaving(view);

			// Wait a tick for Excalidraw to finish saving the text element
			await sleep(100);

			// Wait again if saving started during the sleep tick
			await this.waitUntilNotSaving(view);

			const elements = api.getSceneElements();
			
			let editingId: string | null = null;
			if (elementId) {
				const found = elements.find((el: any) => el.id === elementId && !el.isDeleted);
				if (found) {
					editingId = found.id;
				}
			}
			if (!editingId) {
				editingId = this.findRecentlyEditedTextElement(elements, textContent);
			}

			if (!editingId) {
				this.logDebug(`convertTextToLaTexElement: No recently edited text element found (textContent: "${textContent || "undefined"}", elementId: "${elementId || "undefined"}")`);
				return;
			}

			const textElement = elements.find((el: any) => el.id === editingId);
			if (!textElement) {
				this.logDebug(`convertTextToLaTexElement: Element ${editingId} not found`);
				return;
			}

			const text = textContent || textElement.text || "";
			const trimmed = text.trim();
			this.logDebug(`convertTextToLaTexElement: Editing element ${editingId}, textContent: "${textContent || ""}", el.text: "${textElement.text || ""}"`);

			let latex = "";
			if (trimmed.startsWith("$$") && trimmed.endsWith("$$")) {
				latex = trimmed.slice(2, -2).trim();
			} else if (trimmed.startsWith("$") && trimmed.endsWith("$")) {
				latex = trimmed.slice(1, -1).trim();
			}

			if (!latex) {
				this.logDebug("convertTextToLaTexElement: Not a LaTeX expression, skipping conversion");
				return;
			}

			ea = this.getEA(view);
			if (!ea) {
				this.logDebug("convertTextToLaTexElement: ExcalidrawAutomate instance not found");
				return;
			}

			this.logDebug(`convertTextToLaTexElement: Resetting EA and copying element for editing. LaTeX formula: "${latex}"`);
			ea.reset();
			ea.setView(view);
			ea.copyViewElementsToEAforEditing([textElement]);

			// Mark the text element as deleted in EA's element dict
			const el = ea.getElement(textElement.id);
			if (el) {
				el.isDeleted = true;
			}

			// Add the LaTeX element at the same coordinates
			const x = textElement.x;
			const y = textElement.y;
			
			this.logDebug(`convertTextToLaTexElement: Calling ea.addLaTex(${x}, ${y}, "${latex}")`);
			const newElId = await ea.addLaTex(x, y, latex);
			this.logDebug(`convertTextToLaTexElement: ea.addLaTex returned newElId: "${newElId}"`);

			if (newElId) {
				const newEl = ea.getElement(newElId);
				if (newEl) {
					newEl.customData = {
						...(newEl.customData || {}),
						latex: trimmed
					};
				}
			} else {
				this.logDebug("convertTextToLaTexElement: ea.addLaTex returned null/falsy");
				// Do not commit deletion of original text element if LaTeX generation failed
				if (el) {
					el.isDeleted = false;
				}
				return;
			}

			// Add the elements to view (with save = false to avoid concurrent save conflicts)
			this.logDebug("convertTextToLaTexElement: Adding elements to view");
			await ea.addElementsToView(false, false, true);

			// Select the new element natively
			ea.selectElementsInView([newElId]);

			// Wait for scene update to settle, then force a clean, sequential save of the finalized view
			await sleep(100);
			await this.waitUntilNotSaving(view);
			if (typeof view.save === "function") {
				this.logDebug("convertTextToLaTexElement: Saving view");
				await view.save(true, true);
			}
			this.logDebug("convertTextToLaTexElement completed successfully");
		} catch (err) {
			const errorMsg = `convertTextToLaTexElement error: ${err.name}: ${err.message}\nStack: ${err.stack}`;
			this.logDebug(errorMsg);
			new Notice("Excalidraw Math Companion error: " + err.message);
		} finally {
			if (ea) {
				try {
					this.logDebug("convertTextToLaTexElement finally: Resetting EA instance");
					ea.reset();
				} catch (resetErr) {
					this.logDebug(`convertTextToLaTexElement finally: Failed to reset EA: ${resetErr.message}`);
				}
			}
		}
	}

	private rebuildVariables(view: any): void {
		const api = this.getExcalidrawAPI(view);
		if (!api) return;
		const elements = api.getSceneElements();
		this.variableStore.rebuildFromElements(elements);
	}

	private handleLaTeXShortcut(e: KeyboardEvent): void {
		if (!this.settings.latexEditorShortcutEnabled) return;

		// Avoid intercepting keypresses when the user is typing in standard text fields
		const activeEl = document.activeElement;
		if (
			activeEl &&
			(activeEl instanceof HTMLInputElement ||
				activeEl instanceof HTMLTextAreaElement ||
				activeEl.classList.contains("cm-content"))
		) {
			return;
		}

		// Check if modifier matches
		const modifier = this.settings.latexEditorShortcutModifier;
		let modifierMatches = false;
		if (modifier === "ctrl" && (e.ctrlKey || e.metaKey)) {
			modifierMatches = true;
		} else if (modifier === "alt" && e.altKey) {
			modifierMatches = true;
		} else if (modifier === "shift" && e.shiftKey) {
			modifierMatches = true;
		}

		if (!modifierMatches) return;

		// Check if key matches
		if (e.key.toLowerCase() !== this.settings.latexEditorShortcutKey.toLowerCase()) return;

		// Check if active leaf is Excalidraw view
		const activeLeaf = this.app.workspace.activeLeaf || (this.app.workspace as any).getActiveLeaf();
		if (!activeLeaf || activeLeaf.view.getViewType() !== "excalidraw") return;

		const view = activeLeaf.view as any;
		const api = this.getExcalidrawAPI(view);
		if (!api) return;

		// Check if exactly one element is selected
		const selectedIds = Object.keys(api.getAppState().selectedElementIds || {});
		if (selectedIds.length !== 1) return;

		const elements = api.getSceneElements();
		const el = elements.find((x: any) => x.id === selectedIds[0] && !x.isDeleted);
		if (!el) return;

		// Check if the selected element is a LaTeX formula
		const isLaTeX = el.type === "image" && (
			el.customData?.latex ||
			(view.excalidrawData && typeof view.excalidrawData.getEquation === "function" && view.excalidrawData.getEquation(el.fileId))
		);

		if (!isLaTeX) return;

		e.preventDefault();
		e.stopPropagation();

		// Calculate viewport coordinates of the element center
		const canvas = view.contentEl.querySelector(".excalidraw__canvas");
		if (!canvas) return;

		const rect = canvas.getBoundingClientRect();
		const appState = api.getAppState();
		const zoom = appState.zoom.value;
		const scrollX = appState.scrollX;
		const scrollY = appState.scrollY;

		const cx = el.x + el.width / 2;
		const cy = el.y + el.height / 2;

		// Correct viewport coordinate transformation formula: (sceneCoord - scrollOffset) * zoom
		const clientX = rect.left + (cx - scrollX) * zoom;
		const clientY = rect.top + (cy - scrollY) * zoom;

		console.log("[ExcalidrawMathCompanion] Triggering LaTeX edit dialog", {
			elementId: el.id,
			zoom,
			scrollX,
			scrollY,
			cx,
			cy,
			clientX,
			clientY
		});

		// Simulate Ctrl + Click on canvas
		const common = {
			clientX,
			clientY,
			screenX: clientX,
			screenY: clientY,
			bubbles: true,
			cancelable: true,
			ctrlKey: true,
			button: 0,
			buttons: 1,
			pointerType: "mouse" as const
		};

		canvas.dispatchEvent(new PointerEvent("pointerdown", common));
		canvas.dispatchEvent(new MouseEvent("mousedown", common));
		canvas.dispatchEvent(new PointerEvent("pointerup", common));
		canvas.dispatchEvent(new MouseEvent("mouseup", common));
		canvas.dispatchEvent(new MouseEvent("click", common));
	}



	// ─── Snippet Loading ───

	private async loadSnippets(): Promise<void> {
		try {
			const latexSuitePlugin = (this.app as any).plugins?.plugins?.["obsidian-latex-suite"];
			if (!latexSuitePlugin) {
				console.log("[EMC] LaTeX Suite not found — snippets disabled");
				return;
			}

			const settings = latexSuitePlugin.settings || latexSuitePlugin.data;
			if (!settings) {
				console.log("[EMC] LaTeX Suite settings not accessible");
				return;
			}

			const snippetsStr = settings.snippets || "";
			const variablesStr = settings.snippetVariables || "{}";

			const defs = parseSnippetDefs(snippetsStr, variablesStr);
			this.snippetEngine.setSnippets(defs);

			// Configure engine with LaTeX Suite settings
			this.snippetEngine.configure({
				wordDelimiters: settings.wordDelimiters,
				autofractionEnabled: settings.autofractionEnabled ?? true,
				autofractionSymbol: settings.autofractionSymbol ?? "\\frac",
				autofractionBreakingChars: settings.autofractionBreakingChars ?? "+-=\t",
				autofractionExcludedEnvs: this.parseExcludedEnvs(settings.autofractionExcludedEnvs),
				taboutEnabled: settings.taboutEnabled ?? true,
				taboutSymbols: this.parseCommaSeparated(settings.taboutClosingSymbols || ""),
				matrixEnabled: settings.matrixShortcutsEnabled ?? true,
				matrixEnvNames: this.parseCommaSeparated(settings.matrixShortcutsEnvNames || ""),
			});

			console.log(`[EMC] Loaded ${defs.length} snippets from LaTeX Suite`);
		} catch (e) {
			console.error("[EMC] Failed to load snippets:", e);
		}
	}

	private parseExcludedEnvs(str: string | undefined): [string, string][] {
		if (!str) return [["^{", "}"], ["\\pu{", "}"]];
		try {
			return new Function(`return (${str})`)() as [string, string][];
		} catch {
			return [["^{", "}"], ["\\pu{", "}"]];
		}
	}

	private parseCommaSeparated(str: string): string[] {
		return str.split(",").map(s => s.trim()).filter(s => s.length > 0);
	}

	// ─── Settings ───

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Settings Tab ───

class CompanionSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ExcalidrawMathCompanion) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		containerEl.createEl("h2", { text: "Excalidraw Math Companion" });

		new Setting(containerEl)
			.setName("LaTeX Suite Snippets")
			.setDesc("Enable snippet auto-completion from LaTeX Suite in Excalidraw text editing")
			.addToggle(t => t
				.setValue(this.plugin.settings.snippetsEnabled)
				.onChange(async v => {
					this.plugin.settings.snippetsEnabled = v;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("CalcLatex Integration")
			.setDesc("Enable CalcLatex evaluation and graphing in Excalidraw text elements")
			.addToggle(t => t
				.setValue(this.plugin.settings.calclatexEnabled)
				.onChange(async v => {
					this.plugin.settings.calclatexEnabled = v;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("Math Preview Tooltip")
			.setDesc("Show a floating LaTeX preview while editing text elements")
			.addToggle(t => t
				.setValue(this.plugin.settings.previewTooltipEnabled)
				.onChange(async v => {
					this.plugin.settings.previewTooltipEnabled = v;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("Math Preview Position")
			.setDesc("Where to display the LaTeX math preview relative to the text element")
			.addDropdown(d => d
				.addOption("above", "Above")
				.addOption("below", "Below")
				.setValue(this.plugin.settings.previewPosition)
				.onChange(async v => {
					this.plugin.settings.previewPosition = v as "above" | "below";
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("Graph Width")
			.setDesc("Default width for rendered graph images (px)")
			.addText(t => t
				.setValue(String(this.plugin.settings.graphWidth))
				.onChange(async v => {
					const n = parseInt(v);
					if (!isNaN(n) && n > 0) {
						this.plugin.settings.graphWidth = n;
						await this.plugin.saveSettings();
					}
				}));

		new Setting(containerEl)
			.setName("Graph Height")
			.setDesc("Default height for rendered graph images (px)")
			.addText(t => t
				.setValue(String(this.plugin.settings.graphHeight))
				.onChange(async v => {
					const n = parseInt(v);
					if (!isNaN(n) && n > 0) {
						this.plugin.settings.graphHeight = n;
						await this.plugin.saveSettings();
					}
				}));

		containerEl.createEl("h3", { text: "LaTeX Editor Shortcut Settings" });

		new Setting(containerEl)
			.setName("Enable LaTeX Editor Shortcut")
			.setDesc("Enable a keybind shortcut to edit the selected LaTeX formula on Excalidraw canvases")
			.addToggle(t => t
				.setValue(this.plugin.settings.latexEditorShortcutEnabled)
				.onChange(async v => {
					this.plugin.settings.latexEditorShortcutEnabled = v;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("LaTeX Editor Shortcut Modifier")
			.setDesc("The modifier key to trigger the LaTeX editor shortcut (Windows only)")
			.addDropdown(d => d
				.addOption("ctrl", "Ctrl")
				.addOption("alt", "Alt")
				.addOption("shift", "Shift")
				.setValue(this.plugin.settings.latexEditorShortcutModifier)
				.onChange(async v => {
					this.plugin.settings.latexEditorShortcutModifier = v as "ctrl" | "alt" | "shift";
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName("LaTeX Editor Shortcut Key")
			.setDesc("The key to trigger the LaTeX editor shortcut (e.g. 'l' for Ctrl+L)")
			.addText(t => t
				.setValue(this.plugin.settings.latexEditorShortcutKey)
				.onChange(async v => {
					if (v.trim().length > 0) {
						this.plugin.settings.latexEditorShortcutKey = v.trim().toLowerCase();
						await this.plugin.saveSettings();
					}
				}));
	}
}
