// ─── Snippet Types ───

export interface SnippetDef {
	trigger: string | RegExp;
	replacement: string | ((match: RegExpExecArray) => string);
	options: string;
	priority?: number;
	description?: string;
	flags?: {
		/** math mode */       math: boolean;
		/** text mode */       text: boolean;
		/** display math */    display: boolean;
		/** auto-expand */     auto: boolean;
		/** regex trigger */   regex: boolean;
		/** word boundary */   word: boolean;
		/** visual mode */     visual: boolean;
	};
}

export interface SnippetExpansion {
	newText: string;
	cursorPos: number;
	tabstops: Tabstop[];
}

export interface Tabstop {
	index: number;
	from: number;
	to: number;
	placeholder: string;
}

export type MathMode = "text" | "math" | "display";

// ─── CalcLatex Types ───

export interface TriggerDef {
	pattern: RegExp;
	kind: "evaluate" | "plot" | "persist";
	mode: string;
	captureArg?: boolean;
}

export interface MathBlock {
	content: string;
	contentFrom: number;
	contentTo: number;
	blockFrom: number;
	blockTo: number;
	display: boolean;
}

export interface TriggerMatch {
	kind: "evaluate" | "plot" | "persist";
	latex: string;
	mode: string;
	from: number;
	to: number;
	mathRange: { from: number; to: number };
}

// ─── Excalidraw Types (minimal, duck-typed) ───

export interface ExcalidrawElement {
	id: string;
	type: string;
	x: number;
	y: number;
	width: number;
	height: number;
	text?: string;
	rawText?: string;
	originalText?: string;
	customData?: Record<string, any>;
	[key: string]: any;
}

export interface ExcalidrawAutomate {
	getSceneElements(): ExcalidrawElement[];
	copyViewElementsToEAforEditing(elements: ExcalidrawElement[]): void;
	addElementsToView(
		repositionToCursor?: boolean,
		save?: boolean,
		newElementsOnTop?: boolean
	): Promise<boolean>;
	addImage(
		topX: number,
		topY: number,
		imageFile: any,
		scale?: boolean
	): string;
	imagesDict: Record<string, any>;
	getExcalidrawAPI(): any;
	targetView: any;
	setView(view: any): any;
	reset(): void;
	style: any;
}

// ─── CalcLatex Engine (duck-typed from built plugin) ───

export interface KCLEngine {
	evaluate(latex: string, mode: string): Promise<{ ok: boolean; value?: string; error?: string }>;
	preparePlot(latex: string, mode: string): { ok: boolean; value?: any; error?: string };
	variables: Map<string, any>;
	clearVariables(): void;
	getStatus(): { cortexLoaded: boolean; variableCount: number };
}

export interface KCLPlugin {
	engine: KCLEngine;
	renderer2d: {
		create(container: HTMLElement, spec: any, showPOIs?: boolean): any;
	};
	renderer3d: {
		create(container: HTMLElement, spec: any): any;
		renderSnapshot(spec: any): string;
	};
	settings: any;
}

// ─── Plugin Settings ───

export interface CompanionSettings {
	snippetsEnabled: boolean;
	calclatexEnabled: boolean;
	previewTooltipEnabled: boolean;
	previewPosition: "above" | "below";
	graphWidth: number;
	graphHeight: number;
	latexEditorShortcutEnabled: boolean;
	latexEditorShortcutKey: string;
	latexEditorShortcutModifier: "ctrl" | "alt" | "shift";
}

export const DEFAULT_SETTINGS: CompanionSettings = {
	snippetsEnabled: true,
	calclatexEnabled: true,
	previewTooltipEnabled: true,
	previewPosition: "below",
	graphWidth: 500,
	graphHeight: 350,
	latexEditorShortcutEnabled: true,
	latexEditorShortcutKey: "l",
	latexEditorShortcutModifier: "ctrl",
};
