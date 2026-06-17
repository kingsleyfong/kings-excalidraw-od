import { SnippetDef, MathMode } from "./types";

/**
 * Parse LaTeX Suite's data.json snippet definitions.
 * The `snippets` field is a JavaScript string (not JSON) containing an array
 * with comments, regex literals, and arrow functions.
 */
export function parseSnippetDefs(
	snippetsStr: string,
	variablesStr: string
): SnippetDef[] {
	const variables = parseVariables(variablesStr);
	const raw = evalSnippetString(snippetsStr);
	if (!Array.isArray(raw)) return [];

	return raw.map((entry: any) => {
		let trigger: string | RegExp = entry.trigger;
		let replacement: string | ((m: RegExpExecArray) => string) = entry.replacement;
		const options: string = entry.options || "";

		// Expand snippet variables in trigger if it's a string
		if (typeof trigger === "string") {
			for (const [varName, varPattern] of Object.entries(variables)) {
				trigger = (trigger as string).replaceAll(varName, varPattern);
			}
		}

		// If the options contain 'r', treat trigger as regex
		const isRegex = options.includes("r");
		if (isRegex && typeof trigger === "string") {
			try {
				trigger = new RegExp(trigger);
			} catch {
				// If regex compilation fails, keep as string
			}
		}

		// Expand snippet variables in replacement if it's a string
		if (typeof replacement === "string") {
			for (const [varName, varPattern] of Object.entries(variables)) {
				replacement = (replacement as string).replaceAll(varName, varPattern);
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
			flags,
		};
	});
}

function parseFlags(options: string) {
	return {
		math: options.includes("m"),
		text: options.includes("t"),
		display: options.includes("M"),
		auto: options.includes("A"),
		regex: options.includes("r"),
		word: options.includes("w"),
		visual: options.includes("v"),
	};
}

/**
 * Parse the snippetVariables field from LaTeX Suite data.json.
 * It's a JavaScript string containing a JSON-like object.
 */
function parseVariables(variablesStr: string): Record<string, string> {
	if (!variablesStr) return {};
	try {
		// The variables string is valid JSON (keys and values are all strings)
		return JSON.parse(variablesStr);
	} catch {
		// Try eval as fallback
		try {
			return new Function(`return (${variablesStr})`)() as Record<string, string>;
		} catch {
			return {};
		}
	}
}

/**
 * Evaluate the LaTeX Suite snippets string.
 * This is a JavaScript expression string, NOT valid JSON.
 * It contains: comments, unquoted keys, regex literals, arrow functions.
 */
function evalSnippetString(str: string): any[] {
	if (!str) return [];
	try {
		// Use Function constructor to safely evaluate the JS expression
		return new Function(`return (${str})`)() as any[];
	} catch {
		// Fallback: strip comments and try again
		try {
			const stripped = str
				.replace(/\/\/.*$/gm, "")       // Remove line comments
				.replace(/\/\*[\s\S]*?\*\//g, "") // Remove block comments
				.trim();
			return new Function(`return (${stripped})`)() as any[];
		} catch {
			console.error("[ExcalidrawMathCompanion] Failed to parse snippet definitions");
			return [];
		}
	}
}

/**
 * Determine math mode from text and cursor position.
 * Counts $ delimiters to figure out if we're in text, inline math, or display math.
 */
export function detectMathMode(text: string, cursorPos: number): MathMode {
	let i = 0;
	let inMath = false;
	let isDisplay = false;

	while (i < cursorPos && i < text.length) {
		if (text[i] === "$" && (i === 0 || text[i - 1] !== "\\")) {
			if (text[i + 1] === "$" && !inMath) {
				// Opening $$
				inMath = true;
				isDisplay = true;
				i += 2;
				continue;
			} else if (isDisplay && inMath && text[i + 1] === "$") {
				// Closing $$
				inMath = false;
				isDisplay = false;
				i += 2;
				continue;
			} else if (!isDisplay) {
				// Toggle single $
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

/**
 * Check if a character is a word delimiter (for the 'w' flag).
 */
export function isWordDelimiter(ch: string, delimiters: string): boolean {
	return delimiters.includes(ch) || ch === "" || /\s/.test(ch);
}

/**
 * Resolve ${VISUAL} and ${VISUAL:placeholder} variables in replacement text.
 */
export function resolveVisualPlaceholder(replacement: string, selectedText: string): string {
	return replacement.replace(/\$\{VISUAL(?::([^}]+))?\}/g, (match, defaultValue) => {
		if (selectedText) {
			return selectedText;
		}
		return defaultValue || "";
	});
}
