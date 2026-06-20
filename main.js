var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ExcalidrawMathCompanion
});
module.exports = __toCommonJS(main_exports);
var import_obsidian = require("obsidian");

// src/textarea-interceptor.ts
var TextareaInterceptor = class {
  constructor(onAttach, onDetach) {
    this.onAttach = onAttach;
    this.onDetach = onDetach;
    this.observers = /* @__PURE__ */ new Map();
    this.activeTextarea = null;
    this.pollIntervals = /* @__PURE__ */ new Map();
  }
  /** Start watching a specific Excalidraw leaf */
  watchLeaf(leaf) {
    if (this.observers.has(leaf)) return;
    const view = leaf.view;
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
          this.handleAttach(textarea, view);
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
    this.startPolling(leaf, view, container);
  }
  /** Stop watching a specific leaf */
  unwatchLeaf(leaf) {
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
  destroy() {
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
  getExcalidrawContainer(view) {
    try {
      if (view.excalidrawWrapperRef?.current) {
        return view.excalidrawWrapperRef.current;
      }
      if (view.excalidrawContainer) {
        return view.excalidrawContainer;
      }
      if (view.contentEl) {
        return view.contentEl.querySelector(".excalidraw-wrapper") || view.contentEl.querySelector(".excalidraw") || view.contentEl;
      }
    } catch {
    }
    return null;
  }
  checkForTextarea(node, view) {
    if (this.activeTextarea) return;
    if (node instanceof HTMLTextAreaElement) {
      if (!node.closest(".modal-container") && !node.closest(".excalidraw-prompt") && !node.closest(".excalidraw-dialog")) {
        this.handleAttach(node, view);
      }
      return;
    }
    if (node instanceof HTMLElement) {
      const textarea = node.querySelector("textarea");
      if (textarea && !textarea.closest(".modal-container") && !textarea.closest(".excalidraw-prompt") && !textarea.closest(".excalidraw-dialog")) {
        this.handleAttach(textarea, view);
      }
    }
  }
  handleAttach(textarea, view) {
    if (this.activeTextarea === textarea) return;
    this.activeTextarea = textarea;
    this.onAttach(textarea, view);
  }
  handleDetach() {
    this.activeTextarea = null;
    this.onDetach();
  }
  nodeContains(parent, target) {
    if (parent === target) return true;
    if (parent instanceof HTMLElement) {
      return parent.contains(target);
    }
    return false;
  }
  startPolling(leaf, view, container) {
    if (this.pollIntervals.has(leaf)) return;
    let wasEditing = false;
    const interval = setInterval(() => {
      const isEditing = view.semaphores?.isEditingText === true || view.excalidrawAPI?.getAppState?.()?.editingElement?.type === "text";
      if (isEditing && !wasEditing && !this.activeTextarea) {
        const textarea = container.querySelector("textarea");
        if (textarea && !textarea.closest(".modal-container") && !textarea.closest(".excalidraw-prompt") && !textarea.closest(".excalidraw-dialog")) {
          this.handleAttach(textarea, view);
        }
      } else if (!isEditing && wasEditing && this.activeTextarea) {
        this.handleDetach();
      }
      wasEditing = isEditing;
    }, 100);
    this.pollIntervals.set(leaf, interval);
  }
};
function updateTextarea(textarea, value, selectionStart, selectionEnd) {
  const prototype = textarea instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  const nativeSet = Object.getOwnPropertyDescriptor(
    prototype,
    "value"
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
  for (const delay of [0, 10, 30]) {
    setTimeout(() => {
      if (textarea && typeof textarea.setSelectionRange === "function") {
        textarea.setSelectionRange(selectionStart, selectionEnd);
        textarea.focus();
      }
    }, delay);
  }
}

// src/snippet-parser.ts
function parseSnippetDefs(snippetsStr, variablesStr) {
  const variables = parseVariables(variablesStr);
  const raw = evalSnippetString(snippetsStr);
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    let trigger = entry.trigger;
    let replacement = entry.replacement;
    const options = entry.options || "";
    if (typeof trigger === "string") {
      for (const [varName, varPattern] of Object.entries(variables)) {
        trigger = trigger.replaceAll(varName, varPattern);
      }
    }
    const isRegex = options.includes("r");
    if (isRegex && typeof trigger === "string") {
      try {
        trigger = new RegExp(trigger);
      } catch {
      }
    }
    if (typeof replacement === "string") {
      for (const [varName, varPattern] of Object.entries(variables)) {
        replacement = replacement.replaceAll(varName, varPattern);
      }
    }
    const flags = parseFlags(options);
    if (typeof replacement === "string" && replacement.includes("${VISUAL}")) {
      flags.visual = true;
    }
    return {
      trigger,
      replacement,
      options,
      priority: entry.priority ?? 0,
      description: entry.description,
      flags
    };
  });
}
function parseFlags(options) {
  return {
    math: options.includes("m"),
    text: options.includes("t"),
    display: options.includes("M"),
    auto: options.includes("A"),
    regex: options.includes("r"),
    word: options.includes("w"),
    visual: options.includes("v")
  };
}
function parseVariables(variablesStr) {
  if (!variablesStr) return {};
  try {
    return JSON.parse(variablesStr);
  } catch {
    try {
      return new Function(`return (${variablesStr})`)();
    } catch {
      return {};
    }
  }
}
function evalSnippetString(str) {
  if (!str) return [];
  try {
    return new Function(`return (${str})`)();
  } catch {
    try {
      const stripped = str.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
      return new Function(`return (${stripped})`)();
    } catch {
      console.error("[ExcalidrawMathCompanion] Failed to parse snippet definitions");
      return [];
    }
  }
}
function detectMathMode(text, cursorPos) {
  let i = 0;
  let inMath = false;
  let isDisplay = false;
  while (i < cursorPos && i < text.length) {
    if (text[i] === "$" && (i === 0 || text[i - 1] !== "\\")) {
      if (text[i + 1] === "$" && !inMath) {
        inMath = true;
        isDisplay = true;
        i += 2;
        continue;
      } else if (isDisplay && inMath && text[i + 1] === "$") {
        inMath = false;
        isDisplay = false;
        i += 2;
        continue;
      } else if (!isDisplay) {
        inMath = !inMath;
        isDisplay = false;
        i++;
        continue;
      }
    }
    i++;
  }
  if (!inMath) return "text";
  return isDisplay ? "display" : "math";
}
function isWordDelimiter(ch, delimiters) {
  return delimiters.includes(ch) || ch === "" || /\s/.test(ch);
}
function resolveVisualPlaceholder(replacement, selectedText) {
  return replacement.replace(/\$\{VISUAL(?::([^}]+))?\}/g, (match, defaultValue) => {
    if (selectedText) {
      return selectedText;
    }
    return defaultValue || "";
  });
}

// src/tabstop-manager.ts
var TabstopManager = class {
  constructor() {
    this.tabstops = [];
    this.currentIndex = -1;
    this.active = false;
  }
  /** Set new tabstops from a snippet expansion. Sorted by index ascending. */
  setTabstops(tabstops) {
    this.tabstops = tabstops.sort((a, b) => a.index - b.index);
    this.currentIndex = -1;
    this.active = tabstops.length > 0;
  }
  /** Whether there are active tabstops to navigate */
  isActive() {
    return this.active;
  }
  /** Advance to next tabstop. Returns the tabstop or null if exhausted. */
  next() {
    if (!this.active || this.tabstops.length === 0) return null;
    this.currentIndex++;
    if (this.currentIndex >= this.tabstops.length) {
      this.clear();
      return null;
    }
    return this.tabstops[this.currentIndex];
  }
  /** Go back to previous tabstop. Returns the tabstop or null. */
  prev() {
    if (!this.active || this.currentIndex <= 0) return null;
    this.currentIndex--;
    return this.tabstops[this.currentIndex];
  }
  /** Get current tabstop without advancing */
  current() {
    if (!this.active || this.currentIndex < 0 || this.currentIndex >= this.tabstops.length) {
      return null;
    }
    return this.tabstops[this.currentIndex];
  }
  /** Adjust all tabstop positions after a text edit */
  adjustForEdit(editFrom, oldLen, newLen) {
    const delta = newLen - oldLen;
    for (const ts of this.tabstops) {
      if (ts.from >= editFrom + oldLen) {
        ts.from += delta;
        ts.to += delta;
      } else if (ts.from >= editFrom) {
        ts.to = ts.from + Math.max(0, ts.to - ts.from + delta);
      }
    }
  }
  /** Clear all tabstops */
  clear() {
    this.tabstops = [];
    this.currentIndex = -1;
    this.active = false;
  }
};
function parseTabstops(replacement, insertionOffset) {
  const tabstops = [];
  let result = "";
  let i = 0;
  while (i < replacement.length) {
    if (replacement[i] === "$") {
      const placeholderMatch = replacement.slice(i).match(/^\$\{(\d+):([^}]*)\}/);
      if (placeholderMatch) {
        const index = parseInt(placeholderMatch[1]);
        const placeholder = placeholderMatch[2];
        const from = insertionOffset + result.length;
        result += placeholder;
        const to = insertionOffset + result.length;
        tabstops.push({ index, from, to, placeholder });
        i += placeholderMatch[0].length;
        continue;
      }
      const simpleMatch = replacement.slice(i).match(/^\$(\d+)/);
      if (simpleMatch) {
        const index = parseInt(simpleMatch[1]);
        const pos = insertionOffset + result.length;
        tabstops.push({ index, from: pos, to: pos, placeholder: "" });
        i += simpleMatch[0].length;
        continue;
      }
    }
    result += replacement[i];
    i++;
  }
  return { text: result, tabstops };
}

// src/snippet-engine.ts
var DEFAULT_WORD_DELIMITERS = "., +-\n	:;!?\\/{}[]()=~$'\"|`<>*^%#@&";
var SnippetEngine = class {
  constructor() {
    this.snippets = [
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
    this.tabstopMgr = new TabstopManager();
    this.textarea = null;
    this.wordDelimiters = DEFAULT_WORD_DELIMITERS;
    this.lastExpansion = null;
    // Bound handlers for cleanup
    this.handleInput = null;
    this.handleKeydown = null;
    this.isExpanding = false;
    // Auto-fraction settings
    this.autofractionEnabled = true;
    this.autofractionSymbol = "\\frac";
    this.autofractionBreakingChars = "+-=	";
    this.autofractionExcludedEnvs = [["^{", "}"], ["\\pu{", "}"]];
    // Tab-out settings
    this.taboutEnabled = true;
    this.taboutSymbols = [];
    // Matrix settings
    this.matrixEnabled = true;
    this.matrixEnvNames = [];
  }
  setSnippets(snippets) {
    const builtin = [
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
  configure(settings) {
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
  getTextarea() {
    return this.textarea;
  }
  /** Attach to a textarea and start intercepting keystrokes */
  attach(textarea) {
    this.detach();
    this.textarea = textarea;
    this.handleInput = (e) => this.onInput(e);
    this.handleKeydown = (e) => this.onKeydown(e);
    textarea.addEventListener("input", this.handleInput, true);
    textarea.addEventListener("keydown", this.handleKeydown, true);
  }
  /** Detach from textarea and clean up */
  detach() {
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
  onInput(_e) {
    if (!this.textarea) return;
    if (this.isExpanding) return;
    const text = this.textarea.value;
    const cursor = this.textarea.selectionStart;
    const mode = detectMathMode(text, cursor);
    this.tryAutoExpand(text, cursor, mode);
  }
  onKeydown(e) {
    if (!this.textarea) return;
    const text = this.textarea.value;
    const cursor = this.textarea.selectionStart;
    const mode = detectMathMode(text, cursor);
    if (e.key === "Backspace" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      if (this.lastExpansion) {
        const currentStart = this.textarea.selectionStart;
        const currentEnd = this.textarea.selectionEnd;
        if (this.textarea.value === this.lastExpansion.afterText && currentStart === this.lastExpansion.afterStart && currentEnd === this.lastExpansion.afterEnd) {
          e.preventDefault();
          e.stopPropagation();
          this.updateTextareaPrivate(
            this.lastExpansion.beforeText,
            this.lastExpansion.beforeStart,
            this.lastExpansion.beforeEnd
          );
          this.lastExpansion = null;
          this.tabstopMgr.clear();
          return;
        }
      }
    }
    if (e.key !== "Backspace") {
      this.lastExpansion = null;
    }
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
            this.applyExpansion(selectionStart, selectionEnd, snippet.replacement, text, selectedText);
            return;
          }
        }
      }
    }
    if (e.key === "Tab" && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const isShift = e.shiftKey;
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
        if (this.matrixEnabled && mode !== "text" && this.isInMatrixEnv(text, cursor)) {
          e.preventDefault();
          e.stopPropagation();
          this.insertAtCursor(" & ");
          return;
        }
        const expansion = this.tryTabExpand(text, cursor, mode);
        if (expansion) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (this.taboutEnabled && this.tryTabout(text, cursor)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey) {
      if (this.matrixEnabled && mode !== "text" && this.isInMatrixEnv(text, cursor)) {
        e.preventDefault();
        e.stopPropagation();
        this.insertAtCursor(" \\\\\n");
        return;
      }
    }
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
  tryAutoExpand(text, cursor, mode) {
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
  tryTabExpand(text, cursor, mode) {
    const textBefore = text.slice(0, cursor);
    for (const snippet of this.snippets) {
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
  matchSnippet(snippet, textBefore, mode) {
    if (snippet.flags?.regex && snippet.trigger instanceof RegExp) {
      return this.matchRegexSnippet(snippet, textBefore);
    }
    if (typeof snippet.trigger === "string") {
      return this.matchStringSnippet(snippet, textBefore);
    }
    if (snippet.trigger instanceof RegExp) {
      return this.matchRegexSnippet(snippet, textBefore);
    }
    return null;
  }
  matchStringSnippet(snippet, textBefore) {
    const trigger = snippet.trigger;
    if (!textBefore.endsWith(trigger)) return null;
    const triggerStart = textBefore.length - trigger.length;
    if (snippet.flags?.word) {
      if (triggerStart > 0) {
        const charBefore = textBefore[triggerStart - 1];
        if (!isWordDelimiter(charBefore, this.wordDelimiters)) return null;
      }
    }
    const replacement = typeof snippet.replacement === "string" ? snippet.replacement : "";
    return { triggerStart, replacement };
  }
  matchRegexSnippet(snippet, textBefore) {
    const regex = snippet.trigger;
    const pattern = new RegExp(regex.source + "$", regex.flags.replace("g", ""));
    const match = pattern.exec(textBefore);
    if (!match) return null;
    const triggerStart = match.index;
    let replacement;
    if (typeof snippet.replacement === "function") {
      try {
        replacement = snippet.replacement(match);
      } catch {
        return null;
      }
    } else {
      replacement = snippet.replacement;
      for (let i = 1; i < match.length; i++) {
        replacement = replacement.replaceAll(`[[${i - 1}]]`, match[i] || "");
      }
    }
    return { triggerStart, replacement };
  }
  // ─── Apply Expansion ───
  applyExpansion(triggerStart, triggerEnd, replacement, fullText, selectedText = "") {
    if (!this.textarea) return;
    const beforeText = fullText;
    const beforeStart = this.textarea.selectionStart;
    const beforeEnd = this.textarea.selectionEnd;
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
      this.updateTextareaPrivate(newText, newCursorStart, newCursorStart);
    }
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
  tryAutoFraction(text, cursor) {
    if (!this.textarea) return false;
    const textBefore = text.slice(0, cursor);
    for (const [open, close] of this.autofractionExcludedEnvs) {
      const lastOpen = textBefore.lastIndexOf(open);
      if (lastOpen >= 0) {
        const afterOpen = textBefore.slice(lastOpen + open.length);
        if (!afterOpen.includes(close)) {
          return false;
        }
      }
    }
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
  findNumerator(textBefore) {
    let i = textBefore.length - 1;
    let depth = 0;
    while (i >= 0) {
      const ch = textBefore[i];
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
        break;
      }
      if (depth === 0 && this.autofractionBreakingChars.includes(ch)) {
        break;
      }
      if (depth === 0 && /\s/.test(ch)) {
        break;
      }
      i--;
    }
    i++;
    const text = textBefore.slice(i).trim();
    if (text.length === 0) return null;
    return { text, start: i };
  }
  // ─── Tab-out ───
  tryTabout(text, cursor) {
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
    const ch = text[cursor];
    if (ch === ")" || ch === "]" || ch === "}") {
      const newCursor = cursor + 1;
      this.updateTextareaPrivate(text, newCursor, newCursor);
      return true;
    }
    return false;
  }
  // ─── Matrix Mode ───
  isInMatrixEnv(text, cursor) {
    const textBefore = text.slice(0, cursor);
    for (const envName of this.matrixEnvNames) {
      const openTag = `\\begin{${envName}}`;
      const closeTag = `\\end{${envName}}`;
      const lastOpen = textBefore.lastIndexOf(openTag);
      if (lastOpen < 0) continue;
      const afterOpen = textBefore.slice(lastOpen + openTag.length);
      const closeInBetween = afterOpen.lastIndexOf(closeTag);
      if (closeInBetween < 0) {
        return true;
      }
    }
    return false;
  }
  // ─── Helpers ───
  modeMatches(snippet, mode) {
    const f = snippet.flags;
    if (!f) return true;
    if (!f.math && !f.text && !f.display) return true;
    switch (mode) {
      case "text":
        return f.text;
      case "math":
        return f.math || f.display;
      case "display":
        return f.display || f.math;
    }
  }
  updateTextareaPrivate(value, selectionStart, selectionEnd) {
    if (!this.textarea) return;
    try {
      this.isExpanding = true;
      updateTextarea(this.textarea, value, selectionStart, selectionEnd);
    } finally {
      this.isExpanding = false;
    }
  }
  insertAtCursor(insert) {
    if (!this.textarea) return;
    const text = this.textarea.value;
    const cursor = this.textarea.selectionStart;
    const newText = text.slice(0, cursor) + insert + text.slice(cursor);
    const newCursor = cursor + insert.length;
    this.updateTextareaPrivate(newText, newCursor, newCursor);
  }
};

// src/calclatex-bridge.ts
var TRIGGER_PATTERNS = [
  { pattern: /\\approx\s*$/, kind: "evaluate", mode: "approximate" },
  { pattern: /\\equiv\s*$/, kind: "evaluate", mode: "simplify" },
  { pattern: /(?<![=\\!<>])=\s*$/, kind: "evaluate", mode: "exact" },
  { pattern: /@diff\s*$/, kind: "evaluate", mode: "differentiate" },
  { pattern: /@int\s*$/, kind: "evaluate", mode: "integrate" },
  { pattern: /@solve\s*$/, kind: "evaluate", mode: "solve" },
  { pattern: /@factor\s*$/, kind: "evaluate", mode: "factor" },
  { pattern: /@px\s*$/, kind: "evaluate", mode: "partial_x" },
  { pattern: /@py\s*$/, kind: "evaluate", mode: "partial_y" },
  { pattern: /@pz\s*$/, kind: "evaluate", mode: "partial_z" },
  { pattern: /@grad\s*$/, kind: "evaluate", mode: "gradient" },
  { pattern: /@normal\s*$/, kind: "evaluate", mode: "normal" },
  { pattern: /@limit\s*$/, kind: "evaluate", mode: "limit" },
  { pattern: /@taylor\s*$/, kind: "evaluate", mode: "taylor" },
  { pattern: /@partfrac\s*$/, kind: "evaluate", mode: "partfrac" },
  { pattern: /@expand\s*$/, kind: "evaluate", mode: "expand" },
  { pattern: /@steps\s*$/, kind: "evaluate", mode: "steps" },
  { pattern: /@laplace\s*$/, kind: "evaluate", mode: "laplace" },
  { pattern: /@ilaplace\s*$/, kind: "evaluate", mode: "ilaplace" },
  { pattern: /@plot3d\s*$/, kind: "plot", mode: "plot3d" },
  { pattern: /@plot2d\s*$/, kind: "plot", mode: "plot2d" },
  { pattern: /@geom\s*$/, kind: "plot", mode: "geometry" },
  { pattern: /@contour\s*$/, kind: "plot", mode: "contour" },
  { pattern: /@vecfield(?:\s+(\d+(?:\.\d+)?))?\s*$/, kind: "plot", mode: "vecfield", captureArg: true },
  { pattern: /@gradient\s*$/, kind: "plot", mode: "gradient" },
  { pattern: /@tangent\s*$/, kind: "plot", mode: "tangent" },
  { pattern: /@region\s*$/, kind: "plot", mode: "region" },
  { pattern: /@phase\s*$/, kind: "plot", mode: "phase" },
  { pattern: /@ode\s*$/, kind: "plot", mode: "ode" },
  { pattern: /@persist\s*$/, kind: "persist", mode: "persist" },
  { pattern: /@convert\s*$/, kind: "evaluate", mode: "convert" }
];
function scanMathBlocks(text, offset = 0) {
  const blocks = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === "$") {
      if (i > 0 && text[i - 1] === "\\") {
        i++;
        continue;
      }
      const isDisplay = text[i + 1] === "$";
      const delimLen = isDisplay ? 2 : 1;
      const contentStart = i + delimLen;
      let j = contentStart;
      let found = false;
      while (j < text.length) {
        if (text[j] === "$" && text[j - 1] !== "\\") {
          if (isDisplay) {
            if (text[j + 1] === "$") {
              blocks.push({
                content: text.slice(contentStart, j),
                contentFrom: offset + contentStart,
                contentTo: offset + j,
                blockFrom: offset + i,
                blockTo: offset + j + 2,
                display: true
              });
              i = j + 2;
              found = true;
              break;
            }
            j++;
          } else {
            blocks.push({
              content: text.slice(contentStart, j),
              contentFrom: offset + contentStart,
              contentTo: offset + j,
              blockFrom: offset + i,
              blockTo: offset + j + 1,
              display: false
            });
            i = j + 1;
            found = true;
            break;
          }
        } else {
          j++;
        }
      }
      if (!found) {
        i += delimLen;
      }
    } else {
      i++;
    }
  }
  return blocks;
}
function scanTriggers(text, offset = 0) {
  const blocks = scanMathBlocks(text, offset);
  const matches = [];
  for (const block of blocks) {
    const content = block.content;
    for (const def of TRIGGER_PATTERNS) {
      const m = def.pattern.exec(content);
      if (!m) continue;
      const latex = content.slice(0, m.index).trim();
      let mode = def.mode;
      if (def.captureArg && m[1]) {
        mode = `${def.mode}:${m[1]}`;
      }
      const from = block.contentFrom + m.index;
      const to = block.contentFrom + m.index + m[0].length;
      matches.push({
        kind: def.kind,
        latex,
        mode,
        from,
        to,
        mathRange: { from: block.blockFrom, to: block.blockTo }
      });
      break;
    }
  }
  return matches;
}
var CalcLatexBridge = class {
  constructor(app) {
    this.app = app;
    this.plugin = null;
  }
  /** Check if CalcLatex is available */
  isAvailable() {
    return this.getPlugin() !== null;
  }
  /** Get the CalcLatex engine */
  getEngine() {
    return this.getPlugin()?.engine ?? null;
  }
  /** Evaluate a LaTeX expression */
  async evaluate(latex, mode) {
    const engine = this.getEngine();
    if (!engine) {
      return { ok: false, error: "Kings CalcLatex plugin not available" };
    }
    try {
      return await engine.evaluate(latex, mode);
    } catch (e) {
      return { ok: false, error: e?.message || "Evaluation failed" };
    }
  }
  /** Prepare a plot specification */
  preparePlot(latex, mode) {
    const engine = this.getEngine();
    if (!engine) {
      return { ok: false, error: "Kings CalcLatex plugin not available" };
    }
    try {
      return engine.preparePlot(latex, mode);
    } catch (e) {
      return { ok: false, error: e?.message || "Plot preparation failed" };
    }
  }
  /** Render a 2D graph to PNG data URL */
  async render2DToImage(spec, width, height) {
    const plugin = this.getPlugin();
    if (!plugin) return null;
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    container.style.position = "absolute";
    container.style.left = "-9999px";
    container.style.top = "-9999px";
    document.body.appendChild(container);
    try {
      plugin.renderer2d.create(container, spec, true);
      await new Promise((resolve) => requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      }));
      const canvas = container.querySelector("canvas");
      if (!canvas) return null;
      return canvas.toDataURL("image/png");
    } finally {
      container.remove();
    }
  }
  /** Render a 3D graph to PNG data URL */
  render3DToImage(spec) {
    const plugin = this.getPlugin();
    if (!plugin) return null;
    try {
      return plugin.renderer3d.renderSnapshot(spec);
    } catch {
      return null;
    }
  }
  /** Store a variable in the engine */
  persistVariable(name, value) {
    const engine = this.getEngine();
    if (engine) {
      engine.variables.set(name, value);
    }
  }
  // ─── Private ───
  getPlugin() {
    if (this.plugin) return this.plugin;
    const plugins = this.app.plugins?.plugins;
    if (!plugins) return null;
    const kcl = plugins["kings-calclatex"];
    if (kcl?.engine) {
      this.plugin = kcl;
      return this.plugin;
    }
    return null;
  }
};

// src/graph-renderer.ts
var GraphRenderer = class {
  constructor(bridge, settings) {
    this.bridge = bridge;
    this.settings = settings;
  }
  /**
   * Render a plot trigger to an image and place it on the Excalidraw canvas.
   * Returns the image data URL, or null on failure.
   */
  async renderAndPlace(trigger, sourceElement, ea) {
    const mode = trigger.mode.includes(":") ? trigger.mode.split(":")[0] : trigger.mode;
    const spec = this.bridge.preparePlot(trigger.latex, mode);
    if (!spec.ok || !spec.value) {
      console.warn("[EMC] Plot prep failed:", spec.error);
      return false;
    }
    let dataURL;
    const is3D = ["plot3d", "geometry", "tangent"].includes(mode);
    if (is3D) {
      dataURL = this.bridge.render3DToImage(spec.value);
    } else {
      dataURL = await this.bridge.render2DToImage(
        spec.value,
        this.settings.graphWidth,
        this.settings.graphHeight
      );
    }
    if (!dataURL) {
      console.warn("[EMC] Graph render failed for:", trigger.latex);
      return false;
    }
    return await this.placeImageOnCanvas(dataURL, sourceElement, ea, trigger);
  }
  /**
   * Place a rendered graph image on the Excalidraw canvas below the source text element.
   */
  async placeImageOnCanvas(dataURL, sourceElement, ea, trigger) {
    try {
      const fileId = `kcl-graph-${sourceElement.id}-${Date.now()}`;
      const existingGraphId = sourceElement.customData?.kclGraphId;
      if (existingGraphId) {
        await this.removeExistingGraph(existingGraphId, ea);
      }
      ea.imagesDict[fileId] = {
        mimeType: "image/png",
        id: fileId,
        dataURL,
        created: Date.now()
      };
      const gap = 20;
      const x = sourceElement.x;
      const y = sourceElement.y + (sourceElement.height || 30) + gap;
      ea.style.strokeColor = "transparent";
      ea.style.backgroundColor = "transparent";
      const api = ea.getExcalidrawAPI();
      if (!api) return false;
      const imageElement = {
        type: "image",
        id: `kcl-img-${Date.now()}`,
        x,
        y,
        width: this.settings.graphWidth,
        height: this.settings.graphHeight,
        fileId,
        status: "saved",
        customData: {
          kclSourceId: sourceElement.id,
          kclTriggerMode: trigger.mode,
          kclLaTeX: trigger.latex
        }
      };
      const elements = api.getSceneElements();
      api.updateScene({
        elements: [
          ...elements,
          {
            ...imageElement,
            version: 1,
            versionNonce: Math.floor(Math.random() * 1e9),
            isDeleted: false,
            fillStyle: "solid",
            strokeWidth: 0,
            strokeStyle: "solid",
            roughness: 0,
            opacity: 100,
            angle: 0,
            strokeColor: "transparent",
            backgroundColor: "transparent",
            seed: Math.floor(Math.random() * 1e9),
            groupIds: [],
            frameId: null,
            roundness: null,
            boundElements: null,
            updated: Date.now(),
            link: null,
            locked: false,
            scale: [1, 1]
          }
        ]
      });
      this.updateElementCustomData(sourceElement.id, {
        kclGraphId: imageElement.id
      }, api);
      return true;
    } catch (e) {
      console.error("[EMC] Failed to place graph on canvas:", e);
      return false;
    }
  }
  async removeExistingGraph(graphId, ea) {
    try {
      const api = ea.getExcalidrawAPI();
      if (!api) return;
      const elements = api.getSceneElements();
      const updated = elements.map(
        (el) => el.id === graphId ? { ...el, isDeleted: true } : el
      );
      api.updateScene({ elements: updated });
    } catch {
    }
  }
  updateElementCustomData(elementId, data, api) {
    try {
      const elements = api.getSceneElements();
      const updated = elements.map((el) => {
        if (el.id === elementId) {
          return {
            ...el,
            customData: { ...el.customData || {}, ...data }
          };
        }
        return el;
      });
      api.updateScene({ elements: updated });
    } catch {
    }
  }
};

// src/variable-store.ts
var VariableStore = class {
  constructor(bridge) {
    this.bridge = bridge;
    this.variables = /* @__PURE__ */ new Map();
  }
  /**
   * Rebuild the variable store from all text elements in the current drawing.
   * Call this on drawing open and after any @persist trigger fires.
   */
  rebuildFromElements(elements) {
    this.variables.clear();
    for (const el of elements) {
      if (el.type !== "text" || el.isDeleted) continue;
      const text = el.originalText || el.rawText || el.text || "";
      const triggers = scanTriggers(text);
      for (const trigger of triggers) {
        if (trigger.kind === "persist") {
          this.extractAssignments(trigger.latex);
        }
      }
    }
  }
  /**
   * Extract variable assignments from a LaTeX expression.
   * Supports patterns like: a := 5, a = 5, f(x) := x^2
   */
  extractAssignments(latex) {
    const assignMatch = latex.match(/^([a-zA-Z_]\w*)\s*(?::=|=)\s*(.+)$/);
    if (assignMatch) {
      const name = assignMatch[1];
      const value = assignMatch[2].trim();
      this.variables.set(name, value);
    }
  }
  /**
   * Inject stored variables into the CalcLatex engine before evaluation.
   */
  async injectIntoEngine() {
    const engine = this.bridge.getEngine();
    if (!engine) return;
    for (const [name, latex] of this.variables) {
      try {
        const result = await engine.evaluate(latex, "exact");
        if (result.ok && result.value) {
          engine.variables.set(name, result.value);
        }
      } catch {
      }
    }
  }
  /**
   * Process a @persist trigger — store the variable and inject into engine.
   */
  async processPersist(latex) {
    this.extractAssignments(latex);
    await this.injectIntoEngine();
  }
  /** Get all stored variable names */
  getVariableNames() {
    return Array.from(this.variables.keys());
  }
  /** Clear all variables */
  clear() {
    this.variables.clear();
  }
};

// src/preview-tooltip.ts
var PreviewTooltip = class {
  constructor(settings) {
    this.settings = settings;
    this.tooltip = null;
    this.debounceTimer = null;
    this.currentLatex = "";
    this.renderCache = /* @__PURE__ */ new Map();
    this.cacheMaxSize = 150;
  }
  setCache(latex, element) {
    if (this.renderCache.size >= this.cacheMaxSize) {
      const oldestKey = this.renderCache.keys().next().value;
      if (oldestKey !== void 0) {
        this.renderCache.delete(oldestKey);
      }
    }
    this.renderCache.set(latex, element);
  }
  /** Create and attach the tooltip to the document */
  create() {
    if (this.tooltip) return;
    this.tooltip = document.createElement("div");
    this.tooltip.className = "emc-preview-tooltip";
    this.tooltip.style.display = "none";
    document.body.appendChild(this.tooltip);
  }
  /** Remove the tooltip from the document */
  destroy() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.tooltip) {
      this.tooltip.remove();
      this.tooltip = null;
    }
  }
  /**
   * Update the preview with new text from the textarea.
   * Debounced to avoid excessive rendering.
   */
  update(text, textarea, excalidrawView) {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.renderPreview(text, textarea, excalidrawView);
    }, 200);
  }
  /** Hide the tooltip */
  hide() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.tooltip) {
      this.tooltip.style.display = "none";
    }
  }
  // ─── Private ───
  async renderPreview(text, textarea, excalidrawView) {
    if (!this.tooltip) return;
    const latex = this.extractLatex(text);
    if (!latex) {
      this.hide();
      return;
    }
    if (latex === this.currentLatex && this.tooltip.style.display === "block") {
      return;
    }
    this.currentLatex = latex;
    const svg = await this.renderLatexToSVG(latex, excalidrawView);
    if (!svg) {
      this.hide();
      return;
    }
    const rect = textarea.getBoundingClientRect();
    this.tooltip.innerHTML = "";
    this.tooltip.appendChild(svg);
    this.tooltip.style.display = "block";
    this.tooltip.style.left = `${rect.left}px`;
    const position = this.settings?.previewPosition || "below";
    if (position === "above") {
      this.tooltip.style.top = `${rect.top - this.tooltip.offsetHeight - 8}px`;
      if (this.tooltip.getBoundingClientRect().top < 0) {
        this.tooltip.style.top = `${rect.bottom + 8}px`;
      }
    } else {
      this.tooltip.style.top = `${rect.bottom + 8}px`;
      if (this.tooltip.getBoundingClientRect().bottom > window.innerHeight) {
        this.tooltip.style.top = `${rect.top - this.tooltip.offsetHeight - 8}px`;
      }
    }
  }
  extractLatex(text) {
    const displayMatch = text.match(/\$\$([^$]+)\$\$/);
    if (displayMatch) return displayMatch[1].trim();
    const inlineMatch = text.match(/\$([^$]+)\$/);
    if (inlineMatch) return inlineMatch[1].trim();
    if (text.includes("$")) {
      const lastDollar = text.lastIndexOf("$");
      const content = text.slice(lastDollar + 1).trim();
      if (content.length > 0) return content;
    }
    return null;
  }
  async renderLatexToSVG(latex, excalidrawView) {
    if (this.renderCache.has(latex)) {
      const cached = this.renderCache.get(latex);
      if (cached) {
        return cached.cloneNode(true);
      }
    }
    try {
      const plugin = excalidrawView?.plugin;
      const ea = plugin?.ea || window.ExcalidrawAutomate;
      if (ea) {
        if (excalidrawView) ea.setView(excalidrawView);
        const res = await ea.tex2dataURL(latex);
        if (res?.dataURL) {
          const img = document.createElement("img");
          img.src = res.dataURL;
          img.style.maxWidth = "400px";
          img.style.maxHeight = "200px";
          this.setCache(latex, img);
          return img.cloneNode(true);
        }
      }
      if (window.MathJax?.tex2svg) {
        const node = window.MathJax.tex2svg(latex);
        const svg = node.querySelector("svg");
        if (svg) {
          this.setCache(latex, svg);
          return svg.cloneNode(true);
        }
      }
      return null;
    } catch {
      return null;
    }
  }
};

// src/types.ts
var DEFAULT_SETTINGS = {
  snippetsEnabled: true,
  calclatexEnabled: true,
  previewTooltipEnabled: true,
  previewPosition: "below",
  graphWidth: 500,
  graphHeight: 350
};

// src/latex-modal-enhancer.ts
var COMMON_COLORS = [
  { name: "red", hex: "#ff4d4d", latex: "red" },
  { name: "orange", hex: "#ff9f43", latex: "orange" },
  { name: "yellow", hex: "#feca57", latex: "yellow" },
  { name: "green", hex: "#1dd1a1", latex: "green" },
  { name: "blue", hex: "#54a0ff", latex: "blue" },
  { name: "purple", hex: "#5f27cd", latex: "purple" },
  { name: "pink", hex: "#ff9ff3", latex: "pink" },
  { name: "cyan", hex: "#00d2d3", latex: "cyan" }
];
function getOuterBBox(text) {
  const match = text.match(/^\\bbox\[([^\]]*)\]\{/);
  if (!match) return null;
  const options = match[1];
  const startIndex = match[0].length;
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
function parseBBoxOptions(optionsStr) {
  const opts = {
    enabled: true,
    padding: "6px",
    borderThickness: "1.5px",
    borderStyle: "solid",
    borderColor: "sync",
    background: "transparent"
  };
  const parts = optionsStr.split(",").map((p) => p.trim()).filter(Boolean);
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
function buildBBox(content, opts) {
  if (!opts.enabled) return content;
  const parts = [];
  if (opts.background && opts.background !== "transparent") {
    parts.push(opts.background);
  }
  if (opts.padding && opts.padding !== "0px") {
    parts.push(opts.padding);
  }
  const borderParts = [];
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
function parseDocument(text) {
  let color = null;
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
function rebuildDocument(color, box, content) {
  let result = content;
  if (box && box.enabled) {
    result = buildBBox(result, box);
  }
  if (color) {
    result = `\\color{${color}} ${result}`;
  }
  return result;
}
function getUpdatedCursor(oldText, newText, oldContent, newContent, currentCursor) {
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
var LaTexModalEnhancer = class {
  constructor(plugin, settings) {
    this.plugin = plugin;
    this.settings = settings;
    this.observer = null;
    this.modalObserver = null;
  }
  /** Start observing document.body for the LaTeX modal container */
  start() {
    if (this.observer) return;
    this.observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (let i = 0; i < m.addedNodes.length; i++) {
          const node = m.addedNodes[i];
          if (node instanceof HTMLElement) {
            if (node.classList.contains("modal-container")) {
              this.watchModalContainer(node);
            } else {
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
    const existingContainer = document.querySelector(".modal-container");
    if (existingContainer) {
      this.watchModalContainer(existingContainer);
    }
  }
  /** Stop observing */
  destroy() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.unwatchModalContainer();
  }
  // ─── Private Helpers ───
  watchModalContainer(container) {
    this.unwatchModalContainer();
    this.checkForModal(container);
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
  unwatchModalContainer() {
    if (this.modalObserver) {
      this.modalObserver.disconnect();
      this.modalObserver = null;
    }
  }
  checkForModal(node) {
    const modalEl = node.classList.contains("excalidraw-LatexPrompt") ? node : node.querySelector(".excalidraw-LatexPrompt");
    if (modalEl) {
      this.enhanceModal(modalEl);
    }
  }
  enhanceModal(modalEl) {
    setTimeout(() => {
      const cmContent = modalEl.querySelector(".cm-content");
      const editorView = cmContent?.cmView?.view;
      if (!editorView) return;
      const initialText = editorView.state.doc.toString();
      this.injectColorBar(modalEl, editorView);
      this.injectBoxPanel(modalEl, editorView);
      this.setupAutoSave(modalEl, initialText);
      const activeTooltips = /* @__PURE__ */ new Set();
      const attrObservers = [];
      const positionTooltip = (t) => {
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
  injectColorBar(modalEl, editorView) {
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
        editorView.dispatch({
          changes: { from: 0, to: editorView.state.doc.length, insert: newText },
          selection: { anchor: cursor, head: cursor }
        });
        refreshActiveState();
        const syncFn = modalEl._emcSyncUI;
        if (syncFn) syncFn();
        editorView.focus();
      };
      dotsContainer.appendChild(dot);
    }
    const clearDot = document.createElement("div");
    clearDot.className = "emc-latex-color-clear";
    clearDot.textContent = "\xD7";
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
      const syncFn = modalEl._emcSyncUI;
      if (syncFn) syncFn();
      editorView.focus();
    };
    colorBar.appendChild(clearDot);
    buttonBar.parentNode?.insertBefore(colorBar, buttonBar);
    refreshActiveState();
    const cmContent = modalEl.querySelector(".cm-content");
    if (cmContent) {
      cmContent.addEventListener("keyup", refreshActiveState);
      cmContent.addEventListener("input", refreshActiveState);
    }
  }
  injectBoxPanel(modalEl, editorView) {
    if (modalEl.querySelector(".emc-latex-box-panel")) return;
    const colorBar = modalEl.querySelector(".emc-latex-color-bar");
    const buttonBar = modalEl.querySelector(".excalidraw-prompt-buttonbar-bottom");
    if (!buttonBar) return;
    const boxPanel = document.createElement("div");
    boxPanel.className = "emc-latex-box-panel";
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
    const settingsGrid = document.createElement("div");
    settingsGrid.className = "emc-latex-box-settings-grid";
    boxPanel.appendChild(settingsGrid);
    const createSettingsRow = (labelText, contentEl) => {
      const row = document.createElement("div");
      row.className = "emc-latex-box-row";
      const label = document.createElement("span");
      label.className = "emc-latex-box-row-label";
      label.textContent = labelText;
      row.appendChild(label);
      row.appendChild(contentEl);
      return row;
    };
    const borderColorContainer = document.createElement("div");
    borderColorContainer.className = "emc-border-colors-container";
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
    const syncModalUI = () => {
      const text = editorView.state.doc.toString();
      const parsed = parseDocument(text);
      if (parsed.box && parsed.box.enabled) {
        toggleBtn.classList.add("is-active");
        settingsGrid.style.display = "flex";
        boxPanel.querySelectorAll(".emc-latex-border-color-dot").forEach((dot) => {
          const c = dot.getAttribute("data-color");
          if (c === parsed.box?.borderColor) {
            dot.classList.add("is-active");
          } else {
            dot.classList.remove("is-active");
          }
        });
        boxPanel.querySelectorAll(".emc-latex-bg-dot").forEach((dot) => {
          const c = dot.getAttribute("data-color");
          if (c === parsed.box?.background) {
            dot.classList.add("is-active");
          } else {
            dot.classList.remove("is-active");
          }
        });
        const syncGroup = (selector, val) => {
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
    modalEl._emcSyncUI = syncModalUI;
    const updateBoxSetting = (updater) => {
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
    toggleBtn.onclick = () => {
      const text = editorView.state.doc.toString();
      const parsed = parseDocument(text);
      const currentCursor = editorView.state.selection.main.head;
      let newBox = null;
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
    const setupGroupHandlers = (selector, key) => {
      boxPanel.querySelectorAll(`${selector} .emc-btn`).forEach((btn) => {
        btn.addEventListener("click", () => {
          const val = btn.getAttribute("data-value");
          if (val) {
            updateBoxSetting((b) => {
              b[key] = val;
            });
          }
        });
      });
    };
    setupGroupHandlers(".emc-thickness-group", "borderThickness");
    setupGroupHandlers(".emc-style-group", "borderStyle");
    setupGroupHandlers(".emc-padding-group", "padding");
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
    if (colorBar) {
      colorBar.parentNode?.insertBefore(boxPanel, colorBar.nextSibling);
    } else {
      buttonBar.parentNode?.insertBefore(boxPanel, buttonBar);
    }
    syncModalUI();
    const cmContent = modalEl.querySelector(".cm-content");
    if (cmContent) {
      cmContent.addEventListener("keyup", syncModalUI);
      cmContent.addEventListener("input", syncModalUI);
    }
  }
  applyColor(text, color) {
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
  setupAutoSave(modalEl, initialText) {
    let isSettled = false;
    const tryAutoSave = (e) => {
      if (isSettled) return;
      const cmContent = modalEl.querySelector(".cm-content");
      const editorView = cmContent?.cmView?.view;
      if (editorView) {
        const currentText = editorView.state.doc.toString();
        if (currentText.trim().length > 0 && currentText !== initialText) {
          const okButton = modalEl.querySelector(".excalidraw-prompt-buttonbar-bottom button.mod-cta");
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
    const handleMouseDown = (e) => {
      if (!modalEl.contains(e.target)) {
        tryAutoSave(e);
        cleanup();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        tryAutoSave(e);
        cleanup();
      }
    };
    let removalObserver;
    const cleanup = () => {
      window.removeEventListener("mousedown", handleMouseDown, { capture: true });
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      if (removalObserver) {
        removalObserver.disconnect();
      }
    };
    window.addEventListener("mousedown", handleMouseDown, { capture: true });
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    removalObserver = new MutationObserver(() => {
      if (!document.contains(modalEl)) {
        cleanup();
      }
    });
    removalObserver.observe(document.body, { childList: true, subtree: true });
  }
};

// src/sidebar-style-enhancer.ts
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var SidebarStyleEnhancer = class {
  constructor(plugin) {
    this.plugin = plugin;
    this.observers = /* @__PURE__ */ new Map();
  }
  watchLeaf(leaf) {
    if (this.observers.has(leaf)) return;
    const view = leaf.view;
    const container = this.getExcalidrawContainer(view);
    if (!container) return;
    const observer = new MutationObserver(() => {
      this.checkAndEnhance(container, view);
    });
    observer.observe(container, { childList: true, subtree: true });
    this.observers.set(leaf, observer);
    this.checkAndEnhance(container, view);
  }
  unwatchLeaf(leaf) {
    const observer = this.observers.get(leaf);
    if (observer) {
      observer.disconnect();
      this.observers.delete(leaf);
    }
  }
  destroy() {
    for (const [leaf, observer] of this.observers) {
      observer.disconnect();
    }
    this.observers.clear();
  }
  getExcalidrawContainer(view) {
    try {
      if (view.excalidrawWrapperRef?.current) {
        return view.excalidrawWrapperRef.current;
      }
      if (view.excalidrawContainer) {
        return view.excalidrawContainer;
      }
      if (view.contentEl) {
        return view.contentEl.querySelector(".excalidraw-wrapper") || view.contentEl.querySelector(".excalidraw") || view.contentEl;
      }
    } catch {
    }
    return null;
  }
  checkAndEnhance(container, view) {
    const api = this.plugin.getExcalidrawAPI(view);
    if (!api) return;
    this.syncUnderlineProperties(api);
    const panel = container.querySelector(".selected-shape-actions");
    if (!panel) return;
    const panelColumn = panel.querySelector(".panelColumn");
    if (!panelColumn) return;
    if (panelColumn.querySelector(".emc-text-styles-container")) return;
    const selectedElements = api.getSceneElements().filter(
      (el) => !el.isDeleted && api.getAppState().selectedElementIds[el.id]
    );
    const hasTextSelected = selectedElements.some((el) => el.type === "text");
    if (!hasTextSelected) return;
    let targetRow = null;
    const headers = panelColumn.querySelectorAll("h3, legend, .control-label");
    for (const h of headers) {
      const text = h.textContent?.trim().toLowerCase();
      if (text === "font family" || text === "font size" || text === "text align") {
        targetRow = h.closest("div") || h.closest("fieldset") || h.parentElement;
        break;
      }
    }
    if (!targetRow) return;
    const stylesRow = document.createElement("div");
    stylesRow.className = "emc-text-styles-container";
    const isUnderlined = selectedElements.some(
      (el) => el.type === "text" && el.customData?.emcUnderlineLineId
    );
    stylesRow.innerHTML = `
			<h3 class="control-label">Text Styles</h3>
			<div class="buttonList">
				<button type="button" class="emc-underline-btn ${isUnderlined ? "is-active" : ""}" title="Underline">
					<svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" style="display: block;">
						<path d="M6 3v7a6 6 0 0 0 6 6 6 6 0 0 0 6 -6V3"></path>
						<line x1="4" y1="21" x2="20" y2="21"></line>
					</svg>
				</button>
			</div>
		`;
    const btn = stylesRow.querySelector(".emc-underline-btn");
    if (btn) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleUnderline(view);
      });
    }
    targetRow.insertAdjacentElement("afterend", stylesRow);
  }
  async toggleUnderline(view) {
    const api = this.plugin.getExcalidrawAPI(view);
    if (!api) return;
    const elements = api.getSceneElements();
    const selectedElements = elements.filter(
      (el) => el.type === "text" && !el.isDeleted && api.getAppState().selectedElementIds[el.id]
    );
    if (selectedElements.length === 0) return;
    let updatedElements = [...elements];
    const elementsToAdd = [];
    const idsToRemove = /* @__PURE__ */ new Set();
    for (const textEl of selectedElements) {
      const existingLineId = textEl.customData?.emcUnderlineLineId;
      let lineEl = existingLineId ? elements.find((el) => el.id === existingLineId) : null;
      if (lineEl && lineEl.isDeleted) {
        lineEl = null;
      }
      if (lineEl) {
        idsToRemove.add(existingLineId);
        updatedElements = updatedElements.map((el) => {
          if (el.id === textEl.id) {
            const nextGroupIds = (el.groupIds || []).filter(
              (gId) => gId !== lineEl.groupIds?.[0]
            );
            return {
              ...el,
              groupIds: nextGroupIds,
              customData: {
                ...el.customData || {},
                emcUnderlineLineId: void 0
              }
            };
          }
          return el;
        });
      } else {
        const lineId = `emc-line-${textEl.id}-${Date.now()}`;
        const groupId = textEl.groupIds && textEl.groupIds.length > 0 ? textEl.groupIds[0] : `emc-group-${textEl.id}-${Date.now()}`;
        const cx = textEl.x + textEl.width / 2;
        const cy = textEl.y + textEl.height / 2;
        const localCX = 0;
        const localCY = textEl.height / 2 + 4;
        const cos = Math.cos(textEl.angle);
        const sin = Math.sin(textEl.angle);
        const rotatedCX = localCX * cos - localCY * sin;
        const rotatedCY = localCX * sin + localCY * cos;
        const globalLineCX = cx + rotatedCX;
        const globalLineCY = cy + rotatedCY;
        const lineX = globalLineCX - textEl.width / 2;
        const lineY = globalLineCY;
        const newLineEl = {
          type: "line",
          id: lineId,
          x: lineX,
          y: lineY,
          width: textEl.width,
          height: 0,
          angle: textEl.angle,
          strokeColor: textEl.strokeColor,
          backgroundColor: "transparent",
          fillStyle: "solid",
          strokeWidth: textEl.fontSize > 30 ? 2 : 1.5,
          strokeStyle: "solid",
          roughness: textEl.roughness,
          opacity: textEl.opacity,
          seed: Math.floor(Math.random() * 1e9),
          version: 1,
          versionNonce: Math.floor(Math.random() * 1e9),
          isDeleted: false,
          groupIds: [groupId],
          frameId: textEl.frameId,
          roundness: null,
          boundElements: null,
          updated: Date.now(),
          link: null,
          locked: false,
          points: [[0, 0], [textEl.width, 0]],
          customData: {
            emcUnderlineForTextId: textEl.id
          }
        };
        elementsToAdd.push(newLineEl);
        updatedElements = updatedElements.map((el) => {
          if (el.id === textEl.id) {
            return {
              ...el,
              groupIds: el.groupIds && el.groupIds.includes(groupId) ? el.groupIds : [...el.groupIds || [], groupId],
              customData: {
                ...el.customData || {},
                emcUnderlineLineId: lineId
              }
            };
          }
          return el;
        });
      }
    }
    updatedElements = updatedElements.map((el) => {
      if (idsToRemove.has(el.id)) {
        return { ...el, isDeleted: true };
      }
      return el;
    });
    updatedElements.push(...elementsToAdd);
    api.updateScene({ elements: updatedElements });
    api.refresh();
  }
  async updateUnderlineIfPresent(view, textVal) {
    const api = this.plugin.getExcalidrawAPI(view);
    if (!api) return;
    await sleep(50);
    const elements = api.getSceneElements();
    let textEl = elements.find((el) => el.type === "text" && !el.isDeleted && el.text === textVal);
    if (!textEl) {
      textEl = elements.find((el) => el.type === "text" && !el.isDeleted && el.customData?.emcUnderlineLineId);
    }
    if (!textEl || !textEl.customData?.emcUnderlineLineId) return;
    const lineId = textEl.customData.emcUnderlineLineId;
    const lineEl = elements.find((el) => el.id === lineId);
    if (!lineEl || lineEl.isDeleted) return;
    const cx = textEl.x + textEl.width / 2;
    const cy = textEl.y + textEl.height / 2;
    const localCX = 0;
    const localCY = textEl.height / 2 + 4;
    const cos = Math.cos(textEl.angle);
    const sin = Math.sin(textEl.angle);
    const rotatedCX = localCX * cos - localCY * sin;
    const rotatedCY = localCX * sin + localCY * cos;
    const globalLineCX = cx + rotatedCX;
    const globalLineCY = cy + rotatedCY;
    const lineX = globalLineCX - textEl.width / 2;
    const lineY = globalLineCY;
    const updatedElements = elements.map((el) => {
      if (el.id === lineId) {
        return {
          ...el,
          x: lineX,
          y: lineY,
          width: textEl.width,
          angle: textEl.angle,
          points: [[0, 0], [textEl.width, 0]],
          strokeColor: textEl.strokeColor,
          opacity: textEl.opacity,
          roughness: textEl.roughness,
          strokeWidth: textEl.fontSize > 30 ? 2 : 1.5
        };
      }
      return el;
    });
    api.updateScene({ elements: updatedElements });
  }
  syncUnderlineProperties(api) {
    const allElements = api.getSceneElements();
    let needsSync = false;
    const updatedElements = allElements.map((el) => {
      if (el.type === "line" && !el.isDeleted && el.customData?.emcUnderlineForTextId) {
        const textId = el.customData.emcUnderlineForTextId;
        const textEl = allElements.find((t) => t.id === textId);
        if (!textEl || textEl.isDeleted) {
          needsSync = true;
          return { ...el, isDeleted: true };
        }
        const strokeWidth = textEl.fontSize > 30 ? 2 : 1.5;
        if (el.strokeColor !== textEl.strokeColor || el.opacity !== textEl.opacity || el.roughness !== textEl.roughness || el.strokeWidth !== strokeWidth || el.angle !== textEl.angle || el.width !== textEl.width) {
          needsSync = true;
          const cx = textEl.x + textEl.width / 2;
          const cy = textEl.y + textEl.height / 2;
          const localCX = 0;
          const localCY = textEl.height / 2 + 4;
          const cos = Math.cos(textEl.angle);
          const sin = Math.sin(textEl.angle);
          const rotatedCX = localCX * cos - localCY * sin;
          const rotatedCY = localCX * sin + localCY * cos;
          const globalLineCX = cx + rotatedCX;
          const globalLineCY = cy + rotatedCY;
          const lineX = globalLineCX - textEl.width / 2;
          const lineY = globalLineCY;
          return {
            ...el,
            x: lineX,
            y: lineY,
            width: textEl.width,
            angle: textEl.angle,
            points: [[0, 0], [textEl.width, 0]],
            strokeColor: textEl.strokeColor,
            opacity: textEl.opacity,
            roughness: textEl.roughness,
            strokeWidth
          };
        }
      }
      return el;
    });
    if (needsSync) {
      api.updateScene({ elements: updatedElements });
    }
  }
};

// src/main.ts
var EXCALIDRAW_VIEW_TYPE = "excalidraw";
var ExcalidrawMathCompanion = class extends import_obsidian.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS };
    this.activeView = null;
    this.activeTextarea = null;
    this.inputListenerForPreview = null;
    this.activeBlurHandler = null;
    this.leafWatchInterval = null;
  }
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new CompanionSettingTab(this.app, this));
    this.bridge = new CalcLatexBridge(this.app);
    this.graphRenderer = new GraphRenderer(this.bridge, this.settings);
    this.variableStore = new VariableStore(this.bridge);
    this.snippetEngine = new SnippetEngine();
    this.previewTooltip = new PreviewTooltip(this.settings);
    this.previewTooltip.create();
    this.sidebarEnhancer = new SidebarStyleEnhancer(this);
    this.modalEnhancer = new LaTexModalEnhancer(this, this.settings);
    this.modalEnhancer.start();
    this.loadSnippets();
    this.interceptor = new TextareaInterceptor(
      (textarea, view) => this.onTextareaAttach(textarea, view),
      () => this.onTextareaDetach()
    );
    this.registerEvent(
      this.app.workspace.on("layout-change", () => this.watchExcalidrawLeaves())
    );
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => this.watchExcalidrawLeaves())
    );
    this.app.workspace.onLayoutReady(() => {
      this.watchExcalidrawLeaves();
    });
    this.leafWatchInterval = setInterval(() => {
      this.watchExcalidrawLeaves();
    }, 1e3);
    this.addCommand({
      id: "reload-snippets",
      name: "Reload LaTeX Suite snippets",
      callback: () => {
        this.loadSnippets();
        new import_obsidian.Notice("Excalidraw Math Companion: Snippets reloaded");
      }
    });
    this.addCommand({
      id: "check-status",
      name: "Check integration status",
      callback: () => {
        const kclOk = this.bridge.isAvailable();
        const snippetCount = this.snippetEngine ? "loaded" : "not loaded";
        new import_obsidian.Notice(
          `EMC Status:
CalcLatex: ${kclOk ? "connected" : "not found"}
Snippets: ${snippetCount}`
        );
      }
    });
    this.addCommand({
      id: "inspect-selected-element",
      name: "Inspect selected element properties",
      callback: () => {
        const leaves = this.app.workspace.getLeavesOfType(EXCALIDRAW_VIEW_TYPE);
        const activeLeaf = leaves.find((l) => l === this.app.workspace.activeLeaf || this.app.workspace.getActiveLeaf() === l);
        const targetView = activeLeaf ? activeLeaf.view : leaves[0] ? leaves[0].view : null;
        if (!targetView) {
          new import_obsidian.Notice("No active Excalidraw view found");
          return;
        }
        const api = this.getExcalidrawAPI(targetView);
        if (!api) {
          new import_obsidian.Notice("Excalidraw API not found on active view");
          return;
        }
        const selectedIds = Object.keys(api.getAppState().selectedElementIds || {});
        if (selectedIds.length === 0) {
          new import_obsidian.Notice("No element selected on the canvas");
          return;
        }
        const elements = api.getSceneElements();
        const el = elements.find((x) => x.id === selectedIds[0]);
        if (!el) {
          new import_obsidian.Notice("Selected element not found in scene");
          return;
        }
        console.log("EMC Inspected Element:", el);
        const eq = targetView.excalidrawData && typeof targetView.excalidrawData.getEquation === "function" ? targetView.excalidrawData.getEquation(el.fileId) : null;
        new import_obsidian.Notice(
          `ID: ${el.id}
Type: ${el.type}
customData: ${JSON.stringify(el.customData || null)}
Native Eq: ${eq ? JSON.stringify(eq) : "none"}
fileId: ${el.fileId || "none"}`
        );
      }
    });
    console.log("[ExcalidrawMathCompanion] Loaded");
  }
  onunload() {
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
  watchExcalidrawLeaves() {
    const leaves = this.app.workspace.getLeavesOfType(EXCALIDRAW_VIEW_TYPE);
    for (const leaf of leaves) {
      this.interceptor.watchLeaf(leaf);
      this.sidebarEnhancer.watchLeaf(leaf);
    }
  }
  // ─── Textarea Lifecycle ───
  onTextareaAttach(textarea, view) {
    this.activeView = view;
    this.activeTextarea = textarea;
    if (this.settings.snippetsEnabled) {
      this.snippetEngine.attach(textarea);
    }
    if (this.settings.previewTooltipEnabled) {
      this.inputListenerForPreview = () => {
        this.previewTooltip.update(textarea.value, textarea, view);
      };
      textarea.addEventListener("input", this.inputListenerForPreview);
      this.previewTooltip.update(textarea.value, textarea, view);
    }
    if (this.settings.calclatexEnabled) {
      this.rebuildVariables(view);
    }
    const originalText = textarea.value;
    if (textarea instanceof HTMLTextAreaElement) {
      textarea.dataset.emcOriginal = originalText;
    }
    this.stripPreviousResult(textarea, view);
    this.activeBlurHandler = async () => {
      if (this.activeTextarea && this.activeBlurHandler) {
        this.activeTextarea.removeEventListener("blur", this.activeBlurHandler);
      }
      this.activeBlurHandler = null;
      const textVal = textarea.value;
      await this.processOnSubmit(textVal, view);
      await this.convertTextToLaTexElement(view, textVal);
      await this.sidebarEnhancer.updateUnderlineIfPresent(view, textVal);
    };
    textarea.addEventListener("blur", this.activeBlurHandler);
  }
  onTextareaDetach() {
    this.snippetEngine.detach();
    if (this.activeTextarea && this.inputListenerForPreview) {
      this.activeTextarea.removeEventListener("input", this.inputListenerForPreview);
      this.inputListenerForPreview = null;
    }
    if (this.activeTextarea && this.activeBlurHandler) {
      this.activeTextarea.removeEventListener("blur", this.activeBlurHandler);
      this.activeBlurHandler = null;
    }
    this.previewTooltip.hide();
    this.activeTextarea = null;
    this.activeView = null;
  }
  // ─── CalcLatex Processing ───
  /**
   * Process the submitted text for CalcLatex triggers.
   * Called when the textarea loses focus (text editing ends).
   */
  async processOnSubmit(text, view) {
    if (!this.settings.calclatexEnabled) return;
    if (!this.bridge.isAvailable()) return;
    const triggers = scanTriggers(text);
    if (triggers.length === 0) return;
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
  async processEvaluation(trigger, fullText, view) {
    const result = await this.bridge.evaluate(trigger.latex, trigger.mode);
    if (!result.ok || !result.value) {
      new import_obsidian.Notice(`CalcLatex error: ${result.error || "evaluation failed"}`);
      return;
    }
    const api = this.getExcalidrawAPI(view);
    if (!api) return;
    await sleep2(50);
    const elements = api.getSceneElements();
    const editingId = this.findRecentlyEditedTextElement(elements, fullText);
    if (!editingId) return;
    const resultStr = ` ${result.value}`;
    const updated = elements.map((el) => {
      if (el.id === editingId) {
        const originalText = el.originalText || el.text || "";
        const newText = this.insertResultIntoText(originalText, trigger, resultStr);
        return {
          ...el,
          text: newText,
          originalText: newText,
          rawText: newText,
          customData: {
            ...el.customData || {},
            kclSource: fullText,
            kclResultLen: resultStr.length
          }
        };
      }
      return el;
    });
    api.updateScene({ elements: updated });
    api.refresh();
  }
  async processPlot(trigger, view) {
    const api = this.getExcalidrawAPI(view);
    if (!api) return;
    await sleep2(50);
    const elements = api.getSceneElements();
    const sourceEl = this.findRecentlyEditedTextElement(elements);
    if (!sourceEl) return;
    const element = elements.find((el) => el.id === sourceEl);
    if (!element) return;
    const ea = this.getEA(view);
    if (!ea) return;
    await this.graphRenderer.renderAndPlace(trigger, element, ea);
  }
  // ─── Helper Methods ───
  insertResultIntoText(text, trigger, result) {
    const insertPos = trigger.to;
    if (insertPos > 0 && insertPos <= text.length) {
      return text.slice(0, insertPos) + result + text.slice(insertPos);
    }
    const closingPatterns = [/(\$\$)\s*$/, /(\$)\s*$/];
    for (const pat of closingPatterns) {
      const m = text.match(pat);
      if (m && m.index !== void 0) {
        return text.slice(0, m.index) + result + text.slice(m.index);
      }
    }
    return text + result;
  }
  findRecentlyEditedTextElement(elements, textContent) {
    let best = null;
    let bestTime = -1;
    if (textContent) {
      const trimmedContent = textContent.trim();
      for (const el of elements) {
        if (el.type !== "text" || el.isDeleted) continue;
        const elText = (el.originalText || el.text || "").trim();
        if (elText === trimmedContent) {
          return el.id;
        }
      }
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
  stripPreviousResult(textarea, view) {
    const api = this.getExcalidrawAPI(view);
    if (!api) return;
    const elements = api.getSceneElements();
    const text = textarea.value;
    for (const el of elements) {
      if (el.type !== "text" || el.isDeleted) continue;
      const elText = el.originalText || el.text || "";
      if (elText !== text) continue;
      if (el.customData?.kclSource) {
        const source = el.customData.kclSource;
        updateTextarea(textarea, source, source.length, source.length);
        return;
      }
    }
  }
  getExcalidrawAPI(view) {
    try {
      if (view.excalidrawAPI) return view.excalidrawAPI;
      if (view.getExcalidrawAPI) return view.getExcalidrawAPI();
      const ea = this.getEA(view);
      if (ea) return ea.getExcalidrawAPI();
    } catch {
    }
    return null;
  }
  getEA(view) {
    try {
      const plugin = view.plugin;
      if (plugin?.ea) {
        plugin.ea.setView(view);
        return plugin.ea;
      }
      if (window.ExcalidrawAutomate) {
        const ea = window.ExcalidrawAutomate;
        ea.setView(view);
        return ea;
      }
    } catch (err) {
      this.logDebug(`getEA error: ${err.message}
Stack: ${err.stack}`);
    }
    return null;
  }
  async waitUntilNotSaving(view) {
    while (view.semaphores?.saving || view.semaphores?.autosaving || view.semaphores?.forceSaving) {
      await sleep2(50);
    }
  }
  logDebug(message) {
    console.log("[EMC]", message);
    this.app.vault.adapter.append("emc_debug.log", `[${(/* @__PURE__ */ new Date()).toISOString()}] ${message}
`).catch((err) => {
      console.error("Failed to write to emc_debug.log:", err);
    });
  }
  async convertTextToLaTexElement(view, textContent) {
    this.logDebug("convertTextToLaTexElement start");
    const api = this.getExcalidrawAPI(view);
    if (!api) {
      this.logDebug("convertTextToLaTexElement: No Excalidraw API found");
      return;
    }
    let ea = null;
    try {
      await this.waitUntilNotSaving(view);
      await sleep2(100);
      await this.waitUntilNotSaving(view);
      const elements = api.getSceneElements();
      const editingId = this.findRecentlyEditedTextElement(elements, textContent);
      if (!editingId) {
        this.logDebug(`convertTextToLaTexElement: No recently edited text element found (textContent: "${textContent || "undefined"}")`);
        return;
      }
      const textElement = elements.find((el2) => el2.id === editingId);
      if (!textElement) {
        this.logDebug(`convertTextToLaTexElement: Element ${editingId} not found`);
        return;
      }
      const text = textElement.text || "";
      const trimmed = text.trim();
      this.logDebug(`convertTextToLaTexElement: Editing element ${editingId}, text: "${text}"`);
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
      const el = ea.getElement(textElement.id);
      if (el) {
        el.isDeleted = true;
      }
      const x = textElement.x;
      const y = textElement.y;
      this.logDebug(`convertTextToLaTexElement: Calling ea.addLaTex(${x}, ${y}, "${latex}")`);
      const newElId = await ea.addLaTex(x, y, latex);
      this.logDebug(`convertTextToLaTexElement: ea.addLaTex returned newElId: "${newElId}"`);
      if (newElId) {
        const newEl = ea.getElement(newElId);
        if (newEl) {
          newEl.customData = {
            ...newEl.customData || {},
            latex: trimmed
          };
        }
      } else {
        this.logDebug("convertTextToLaTexElement: ea.addLaTex returned null/falsy");
        if (el) {
          el.isDeleted = false;
        }
        return;
      }
      this.logDebug("convertTextToLaTexElement: Adding elements to view");
      await ea.addElementsToView(false, false, true);
      ea.selectElementsInView([newElId]);
      await sleep2(100);
      await this.waitUntilNotSaving(view);
      if (typeof view.save === "function") {
        this.logDebug("convertTextToLaTexElement: Saving view");
        await view.save(true, true);
      }
      this.logDebug("convertTextToLaTexElement completed successfully");
    } catch (err) {
      const errorMsg = `convertTextToLaTexElement error: ${err.name}: ${err.message}
Stack: ${err.stack}`;
      this.logDebug(errorMsg);
      new import_obsidian.Notice("Excalidraw Math Companion error: " + err.message);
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
  rebuildVariables(view) {
    const api = this.getExcalidrawAPI(view);
    if (!api) return;
    const elements = api.getSceneElements();
    this.variableStore.rebuildFromElements(elements);
  }
  // ─── Snippet Loading ───
  async loadSnippets() {
    try {
      const latexSuitePlugin = this.app.plugins?.plugins?.["obsidian-latex-suite"];
      if (!latexSuitePlugin) {
        console.log("[EMC] LaTeX Suite not found \u2014 snippets disabled");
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
      this.snippetEngine.configure({
        wordDelimiters: settings.wordDelimiters,
        autofractionEnabled: settings.autofractionEnabled ?? true,
        autofractionSymbol: settings.autofractionSymbol ?? "\\frac",
        autofractionBreakingChars: settings.autofractionBreakingChars ?? "+-=	",
        autofractionExcludedEnvs: this.parseExcludedEnvs(settings.autofractionExcludedEnvs),
        taboutEnabled: settings.taboutEnabled ?? true,
        taboutSymbols: this.parseCommaSeparated(settings.taboutClosingSymbols || ""),
        matrixEnabled: settings.matrixShortcutsEnabled ?? true,
        matrixEnvNames: this.parseCommaSeparated(settings.matrixShortcutsEnvNames || "")
      });
      console.log(`[EMC] Loaded ${defs.length} snippets from LaTeX Suite`);
    } catch (e) {
      console.error("[EMC] Failed to load snippets:", e);
    }
  }
  parseExcludedEnvs(str) {
    if (!str) return [["^{", "}"], ["\\pu{", "}"]];
    try {
      return new Function(`return (${str})`)();
    } catch {
      return [["^{", "}"], ["\\pu{", "}"]];
    }
  }
  parseCommaSeparated(str) {
    return str.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
  }
  // ─── Settings ───
  async loadSettings() {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
};
function sleep2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
var CompanionSettingTab = class extends import_obsidian.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Excalidraw Math Companion" });
    new import_obsidian.Setting(containerEl).setName("LaTeX Suite Snippets").setDesc("Enable snippet auto-completion from LaTeX Suite in Excalidraw text editing").addToggle((t) => t.setValue(this.plugin.settings.snippetsEnabled).onChange(async (v) => {
      this.plugin.settings.snippetsEnabled = v;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("CalcLatex Integration").setDesc("Enable CalcLatex evaluation and graphing in Excalidraw text elements").addToggle((t) => t.setValue(this.plugin.settings.calclatexEnabled).onChange(async (v) => {
      this.plugin.settings.calclatexEnabled = v;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Math Preview Tooltip").setDesc("Show a floating LaTeX preview while editing text elements").addToggle((t) => t.setValue(this.plugin.settings.previewTooltipEnabled).onChange(async (v) => {
      this.plugin.settings.previewTooltipEnabled = v;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Math Preview Position").setDesc("Where to display the LaTeX math preview relative to the text element").addDropdown((d) => d.addOption("above", "Above").addOption("below", "Below").setValue(this.plugin.settings.previewPosition).onChange(async (v) => {
      this.plugin.settings.previewPosition = v;
      await this.plugin.saveSettings();
    }));
    new import_obsidian.Setting(containerEl).setName("Graph Width").setDesc("Default width for rendered graph images (px)").addText((t) => t.setValue(String(this.plugin.settings.graphWidth)).onChange(async (v) => {
      const n = parseInt(v);
      if (!isNaN(n) && n > 0) {
        this.plugin.settings.graphWidth = n;
        await this.plugin.saveSettings();
      }
    }));
    new import_obsidian.Setting(containerEl).setName("Graph Height").setDesc("Default height for rendered graph images (px)").addText((t) => t.setValue(String(this.plugin.settings.graphHeight)).onChange(async (v) => {
      const n = parseInt(v);
      if (!isNaN(n) && n > 0) {
        this.plugin.settings.graphHeight = n;
        await this.plugin.saveSettings();
      }
    }));
  }
};
