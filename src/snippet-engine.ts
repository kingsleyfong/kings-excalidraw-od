import { SnippetDef, SnippetExpansion, MathMode, Tabstop } from "./types";
import { detectMathMode, isWordDelimiter, resolveVisualPlaceholder } from "./snippet-parser";
import { TabstopManager, parseTabstops } from "./tabstop-manager";
import { setTextareaValue, setTextareaCursor, updateTextarea } from "./textarea-interceptor";

const DEFAULT_WORD_DELIMITERS = "., +-\n\t:;!?\\/{}[]()=~$'\"|`<>*^%#@&";

/**
 * Standalone snippet engine that works with a plain textarea.
 * Ports LaTeX Suite's matching logic without any CM6 dependency.
 */
export class SnippetEngine {
	private snippets: SnippetDef[] = [
		{
			trigger: "mk",
			replacement: "$$0$",
			options: "tA",
			flags: {
				math: false,
				text: true,
				display: false,
				auto: true,
				regex: false,
				word: true,
				visual: false
			}
		}
	];
	private tabstopMgr = new TabstopManager();
	private textarea: HTMLTextAreaElement | HTMLInputElement | null = null;
	private wordDelimiters = DEFAULT_WORD_DELIMITERS;
	private lastExpansion: {
		beforeText: string;
		beforeStart: number;
		beforeEnd: number;
		afterText: string;
		afterStart: number;
		afterEnd: number;
	} | null = null;

	// Bound handlers for cleanup
	private handleInput: ((e: Event) => void) | null = null;
	private handleKeydown: ((e: KeyboardEvent) => void) | null = null;
	private isExpanding = false;

	// Auto-fraction settings
	private autofractionEnabled = true;
	private autofractionSymbol = "\\frac";
	private autofractionBreakingChars = "+-=\t";
	private autofractionExcludedEnvs: [string, string][] = [["^{", "}"], ["\\pu{", "}"]];

	// Tab-out settings
	private taboutEnabled = true;
	private taboutSymbols: string[] = [];

	// Matrix settings
	private matrixEnabled = true;
	private matrixEnvNames: string[] = [];

	setSnippets(snippets: SnippetDef[]): void {
		const builtin: SnippetDef[] = [
			{
				trigger: "mk",
				replacement: "$$0$",
				options: "tA",
				flags: {
					math: false,
					text: true,
					display: false,
					auto: true,
					regex: false,
					word: true,
					visual: false
				}
			}
		];
		const allSnippets = [...builtin, ...snippets];
		this.snippets = allSnippets.sort((a, b) => {
			const pA = a.priority ?? 0;
			const pB = b.priority ?? 0;
			if (pA !== pB) return pB - pA;
			const lenA = typeof a.trigger === "string" ? a.trigger.length : 0;
			const lenB = typeof b.trigger === "string" ? b.trigger.length : 0;
			return lenB - lenA;
		});
	}

	configure(settings: {
		wordDelimiters?: string;
		autofractionEnabled?: boolean;
		autofractionSymbol?: string;
		autofractionBreakingChars?: string;
		autofractionExcludedEnvs?: [string, string][];
		taboutEnabled?: boolean;
		taboutSymbols?: string[];
		matrixEnabled?: boolean;
		matrixEnvNames?: string[];
	}): void {
		if (settings.wordDelimiters != null) this.wordDelimiters = settings.wordDelimiters;
		if (settings.autofractionEnabled != null) this.autofractionEnabled = settings.autofractionEnabled;
		if (settings.autofractionSymbol != null) this.autofractionSymbol = settings.autofractionSymbol;
		if (settings.autofractionBreakingChars != null) this.autofractionBreakingChars = settings.autofractionBreakingChars;
		if (settings.autofractionExcludedEnvs != null) this.autofractionExcludedEnvs = settings.autofractionExcludedEnvs;
		if (settings.taboutEnabled != null) this.taboutEnabled = settings.taboutEnabled;
		if (settings.taboutSymbols != null) this.taboutSymbols = settings.taboutSymbols;
		if (settings.matrixEnabled != null) this.matrixEnabled = settings.matrixEnabled;
		if (settings.matrixEnvNames != null) this.matrixEnvNames = settings.matrixEnvNames;
	}

	getTextarea(): HTMLTextAreaElement | HTMLInputElement | null {
		return this.textarea;
	}

	/** Attach to a textarea and start intercepting keystrokes */
	attach(textarea: HTMLTextAreaElement | HTMLInputElement): void {
		this.detach();
		this.textarea = textarea;

		this.handleInput = (e: Event) => this.onInput(e as InputEvent);
		this.handleKeydown = (e: KeyboardEvent) => this.onKeydown(e);

		// Use capture phase so we get first crack at events
		textarea.addEventListener("input", this.handleInput, true);
		textarea.addEventListener("keydown", this.handleKeydown, true);
	}

	/** Detach from textarea and clean up */
	detach(): void {
		if (this.textarea) {
			if (this.handleInput) {
				this.textarea.removeEventListener("input", this.handleInput, true);
			}
			if (this.handleKeydown) {
				this.textarea.removeEventListener("keydown", this.handleKeydown, true);
			}
		}
		this.textarea = null;
		this.handleInput = null;
		this.handleKeydown = null;
		this.tabstopMgr.clear();
	}

	// ─── Event Handlers ───

	private onInput(_e: InputEvent): void {
		if (!this.textarea) return;
		if (this.isExpanding) return;

		const text = this.textarea.value;
		const cursor = this.textarea.selectionStart;
		const mode = detectMathMode(text, cursor);

		// Try auto-expand snippets (ones with 'A' flag)
		this.tryAutoExpand(text, cursor, mode);
	}

	private onKeydown(e: KeyboardEvent): void {
		if (!this.textarea) return;

		const text = this.textarea.value;
		const cursor = this.textarea.selectionStart;
		const mode = detectMathMode(text, cursor);

		// Handle Backspace undo
		if (e.key === "Backspace" && !e.ctrlKey && !e.altKey && !e.metaKey) {
			if (this.lastExpansion) {
				const currentStart = this.textarea.selectionStart;
				const currentEnd = this.textarea.selectionEnd;

				// Verify the text and cursor are still at the post-expansion state
				if (
					this.textarea.value === this.lastExpansion.afterText &&
					currentStart === this.lastExpansion.afterStart &&
					currentEnd === this.lastExpansion.afterEnd
				) {
					e.preventDefault();
					e.stopPropagation();

					// Restore state before expansion
					this.updateTextareaPrivate(
						this.lastExpansion.beforeText,
						this.lastExpansion.beforeStart,
						this.lastExpansion.beforeEnd
					);

					this.lastExpansion = null;
					this.tabstopMgr.clear(); // Clear active tabstops as we undid the snippet
					return;
				}
			}
		}

		// If any other key is pressed, clear the last expansion state
		if (e.key !== "Backspace") {
			this.lastExpansion = null;
		}

		// Visual snippets: when there is selected text, and the user presses a character key
		const selectionStart = this.textarea.selectionStart;
		const selectionEnd = this.textarea.selectionEnd;
		if (selectionStart !== null && selectionEnd !== null && selectionStart !== selectionEnd) {
			if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
				const char = e.key;
				const selectedText = text.slice(selectionStart, selectionEnd);
				const selectionMode = detectMathMode(text, selectionStart);

				for (const snippet of this.snippets) {
					if (!snippet.flags?.visual) continue;
					if (!this.modeMatches(snippet, selectionMode)) continue;

					let isMatch = false;
					if (typeof snippet.trigger === "string" && snippet.trigger === char) {
						isMatch = true;
					} else if (snippet.trigger instanceof RegExp) {
						isMatch = snippet.trigger.test(char);
					}

					if (isMatch) {
						e.preventDefault();
						e.stopPropagation();
						this.applyExpansion(selectionStart, selectionEnd, snippet.replacement as string, text, selectedText);
						return;
					}
				}
			}
		}

		// Tab key handling (priority order)
		if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) {
			const isShift = e.shiftKey;

			// 1. Tabstop navigation (highest priority)
			if (this.tabstopMgr.isActive()) {
				e.preventDefault();
				e.stopPropagation();
				const ts = isShift ? this.tabstopMgr.prev() : this.tabstopMgr.next();
				if (ts) {
					this.updateTextareaPrivate(this.textarea.value, ts.from, ts.to);
				}
				return;
			}

			if (!isShift) {
				// 2. Matrix mode: Tab → & in matrix environments
				if (this.matrixEnabled && mode !== "text" && this.isInMatrixEnv(text, cursor)) {
					e.preventDefault();
					e.stopPropagation();
					this.insertAtCursor(" & ");
					return;
				}

				// 3. Tab-triggered snippet expansion
				const expansion = this.tryTabExpand(text, cursor, mode);
				if (expansion) {
					e.preventDefault();
					e.stopPropagation();
					return;
				}

				// 4. Tab-out (jump past closing bracket)
				if (this.taboutEnabled && this.tryTabout(text, cursor)) {
					e.preventDefault();
					e.stopPropagation();
					return;
				}
			}
		}

		// Enter key: in matrix env, insert \\ + newline
		if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey) {
			if (this.matrixEnabled && mode !== "text" && this.isInMatrixEnv(text, cursor)) {
				e.preventDefault();
				e.stopPropagation();
				this.insertAtCursor(" \\\\\n");
				return;
			}
		}

		// Auto-fraction: intercept '/' in math mode
		if (e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey) {
			if (this.autofractionEnabled && mode !== "text") {
				if (this.tryAutoFraction(text, cursor)) {
					e.preventDefault();
					e.stopPropagation();
					return;
				}
			}
		}
	}

	// ─── Snippet Matching ───

	/**
	 * Try to auto-expand a snippet (triggered on every input, for snippets with 'A' flag).
	 */
	private tryAutoExpand(text: string, cursor: number, mode: MathMode): boolean {
		const textBefore = text.slice(0, cursor);

		for (const snippet of this.snippets) {
			if (!snippet.flags?.auto) continue;
			if (snippet.flags?.visual) continue;
			if (!this.modeMatches(snippet, mode)) continue;

			const match = this.matchSnippet(snippet, textBefore, mode);
			if (match) {
				this.applyExpansion(match.triggerStart, cursor, match.replacement, text);
				return true;
			}
		}
		return false;
	}

	/**
	 * Try to expand a snippet on Tab press (non-auto snippets).
	 */
	private tryTabExpand(text: string, cursor: number, mode: MathMode): boolean {
		const textBefore = text.slice(0, cursor);

		for (const snippet of this.snippets) {
			// Tab-triggered snippets are those without the 'A' flag
			if (snippet.flags?.auto) continue;
			if (snippet.flags?.visual) continue;
			if (!this.modeMatches(snippet, mode)) continue;

			const match = this.matchSnippet(snippet, textBefore, mode);
			if (match) {
				this.applyExpansion(match.triggerStart, cursor, match.replacement, text);
				return true;
			}
		}
		return false;
	}

	private matchSnippet(
		snippet: SnippetDef,
		textBefore: string,
		mode: MathMode
	): { triggerStart: number; replacement: string } | null {
		if (snippet.flags?.regex && snippet.trigger instanceof RegExp) {
			return this.matchRegexSnippet(snippet, textBefore);
		}

		if (typeof snippet.trigger === "string") {
			return this.matchStringSnippet(snippet, textBefore);
		}

		// RegExp trigger without 'r' flag (shouldn't happen but handle it)
		if (snippet.trigger instanceof RegExp) {
			return this.matchRegexSnippet(snippet, textBefore);
		}

		return null;
	}

	private matchStringSnippet(
		snippet: SnippetDef,
		textBefore: string
	): { triggerStart: number; replacement: string } | null {
		const trigger = snippet.trigger as string;
		if (!textBefore.endsWith(trigger)) return null;

		const triggerStart = textBefore.length - trigger.length;

		// Word boundary check
		if (snippet.flags?.word) {
			if (triggerStart > 0) {
				const charBefore = textBefore[triggerStart - 1];
				if (!isWordDelimiter(charBefore, this.wordDelimiters)) return null;
			}
		}

		const replacement = typeof snippet.replacement === "string"
			? snippet.replacement
			: "";

		return { triggerStart, replacement };
	}

	private matchRegexSnippet(
		snippet: SnippetDef,
		textBefore: string
	): { triggerStart: number; replacement: string } | null {
		const regex = snippet.trigger as RegExp;

		// Ensure regex matches at end of text
		const pattern = new RegExp(regex.source + "$", regex.flags.replace("g", ""));
		const match = pattern.exec(textBefore);
		if (!match) return null;

		const triggerStart = match.index;

		let replacement: string;
		if (typeof snippet.replacement === "function") {
			try {
				replacement = snippet.replacement(match as RegExpExecArray);
			} catch {
				return null;
			}
		} else {
			// Interpolate capture groups: [[0]], [[1]], etc.
			// In LaTeX Suite, [[0]] refers to capture group 1, [[1]] refers to group 2, etc.
			replacement = snippet.replacement as string;
			for (let i = 1; i < match.length; i++) {
				replacement = replacement.replaceAll(`[[${i - 1}]]`, match[i] || "");
			}
		}

		return { triggerStart, replacement };
	}

	// ─── Apply Expansion ───

	private applyExpansion(
		triggerStart: number,
		triggerEnd: number,
		replacement: string,
		fullText: string,
		selectedText: string = ""
	): void {
		if (!this.textarea) return;

		// Save state before expansion
		const beforeText = fullText;
		const beforeStart = this.textarea.selectionStart;
		const beforeEnd = this.textarea.selectionEnd;

		// Resolve ${VISUAL} or ${VISUAL:placeholder} variables in replacement
		const resolvedReplacement = resolveVisualPlaceholder(replacement, selectedText);

		const { text: expandedText, tabstops } = parseTabstops(resolvedReplacement, triggerStart);
		const newText = fullText.slice(0, triggerStart) + expandedText + fullText.slice(triggerEnd);

		let newCursorStart = triggerStart + expandedText.length;
		let newCursorEnd = newCursorStart;

		if (tabstops.length > 0) {
			this.tabstopMgr.setTabstops(tabstops);
			const first = this.tabstopMgr.next();
			if (first) {
				newCursorStart = first.from;
				newCursorEnd = first.to;
				this.updateTextareaPrivate(newText, first.from, first.to);
			} else {
				this.updateTextareaPrivate(newText, newCursorStart, newCursorStart);
			}
		} else {
			// Place cursor at end of expansion
			this.updateTextareaPrivate(newText, newCursorStart, newCursorStart);
		}

		// Save state after expansion
		this.lastExpansion = {
			beforeText,
			beforeStart,
			beforeEnd,
			afterText: newText,
			afterStart: newCursorStart,
			afterEnd: newCursorEnd
		};
	}

	// ─── Auto-Fraction ───

	private tryAutoFraction(text: string, cursor: number): boolean {
		if (!this.textarea) return false;

		const textBefore = text.slice(0, cursor);

		// Check if we're in an excluded environment
		for (const [open, close] of this.autofractionExcludedEnvs) {
			const lastOpen = textBefore.lastIndexOf(open);
			if (lastOpen >= 0) {
				const afterOpen = textBefore.slice(lastOpen + open.length);
				if (!afterOpen.includes(close)) {
					return false; // We're inside an excluded env
				}
			}
		}

		// Walk backwards to find the numerator
		const numerator = this.findNumerator(textBefore);
		if (!numerator || numerator.text.length === 0) return false;

		const fracStr = `${this.autofractionSymbol}{${numerator.text}}{$0}$1`;
		const { text: expanded, tabstops } = parseTabstops(fracStr, numerator.start);

		const newText = text.slice(0, numerator.start) + expanded + text.slice(cursor);

		if (tabstops.length > 0) {
			this.tabstopMgr.setTabstops(tabstops);
			const first = this.tabstopMgr.next();
			if (first) {
				this.updateTextareaPrivate(newText, first.from, first.to);
			} else {
				const endPos = numerator.start + expanded.length;
				this.updateTextareaPrivate(newText, endPos, endPos);
			}
		} else {
			const endPos = numerator.start + expanded.length;
			this.updateTextareaPrivate(newText, endPos, endPos);
		}

		return true;
	}

	private findNumerator(textBefore: string): { text: string; start: number } | null {
		let i = textBefore.length - 1;
		let depth = 0;

		while (i >= 0) {
			const ch = textBefore[i];

			// Track bracket depth
			if (ch === ")" || ch === "]" || ch === "}") {
				depth++;
				i--;
				continue;
			}
			if (ch === "(" || ch === "[" || ch === "{") {
				if (depth > 0) {
					depth--;
					i--;
					continue;
				}
				break; // Unmatched opening bracket — stop
			}

			// If at bracket depth 0, check for breaking chars
			if (depth === 0 && this.autofractionBreakingChars.includes(ch)) {
				break;
			}

			// If at bracket depth 0, check for whitespace
			if (depth === 0 && /\s/.test(ch)) {
				break;
			}

			i--;
		}

		i++; // Move past the breaking char

		const text = textBefore.slice(i).trim();
		if (text.length === 0) return null;

		return { text, start: i };
	}

	// ─── Tab-out ───

	private tryTabout(text: string, cursor: number): boolean {
		if (!this.textarea) return false;
		if (cursor >= text.length) return false;

		const charAfter = text.slice(cursor);

		for (const sym of this.taboutSymbols) {
			if (charAfter.startsWith(sym)) {
				const newCursor = cursor + sym.length;
				this.updateTextareaPrivate(text, newCursor, newCursor);
				return true;
			}
		}

		// Also check single closing chars
		const ch = text[cursor];
		if (ch === ")" || ch === "]" || ch === "}") {
			const newCursor = cursor + 1;
			this.updateTextareaPrivate(text, newCursor, newCursor);
			return true;
		}

		return false;
	}

	// ─── Matrix Mode ───

	private isInMatrixEnv(text: string, cursor: number): boolean {
		const textBefore = text.slice(0, cursor);

		for (const envName of this.matrixEnvNames) {
			const openTag = `\\begin{${envName}}`;
			const closeTag = `\\end{${envName}}`;
			const lastOpen = textBefore.lastIndexOf(openTag);
			if (lastOpen < 0) continue;

			// Check that there's no matching close tag between the open and cursor
			const afterOpen = textBefore.slice(lastOpen + openTag.length);
			const closeInBetween = afterOpen.lastIndexOf(closeTag);
			if (closeInBetween < 0) {
				return true; // We're inside an unclosed matrix env
			}
		}

		return false;
	}

	// ─── Helpers ───

	private modeMatches(snippet: SnippetDef, mode: MathMode): boolean {
		const f = snippet.flags;
		if (!f) return true;

		// If no mode flags set, match everything
		if (!f.math && !f.text && !f.display) return true;

		switch (mode) {
			case "text": return f.text;
			case "math": return f.math || f.display;
			case "display": return f.display || f.math;
		}
	}

	private updateTextareaPrivate(
		value: string,
		selectionStart: number,
		selectionEnd: number
	): void {
		if (!this.textarea) return;
		try {
			this.isExpanding = true;
			updateTextarea(this.textarea, value, selectionStart, selectionEnd);
		} finally {
			this.isExpanding = false;
		}
	}

	private insertAtCursor(insert: string): void {
		if (!this.textarea) return;
		const text = this.textarea.value;
		const cursor = this.textarea.selectionStart;
		const newText = text.slice(0, cursor) + insert + text.slice(cursor);
		const newCursor = cursor + insert.length;
		this.updateTextareaPrivate(newText, newCursor, newCursor);
	}
}
