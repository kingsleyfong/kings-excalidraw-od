import { CalcLatexBridge, scanMathBlocks, scanTriggers } from "./calclatex-bridge";

/**
 * Per-drawing variable persistence.
 * Scans text elements for @persist triggers, extracts variable assignments,
 * and injects them into the CalcLatex engine before evaluation.
 */
export class VariableStore {
	private variables = new Map<string, string>();

	constructor(private bridge: CalcLatexBridge) {}

	/**
	 * Rebuild the variable store from all text elements in the current drawing.
	 * Call this on drawing open and after any @persist trigger fires.
	 */
	rebuildFromElements(elements: any[]): void {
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
	private extractAssignments(latex: string): void {
		// Pattern: variable := value  or  variable = value (when used with @persist)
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
	async injectIntoEngine(): Promise<void> {
		const engine = this.bridge.getEngine();
		if (!engine) return;

		for (const [name, latex] of this.variables) {
			try {
				// Evaluate the value expression and store it
				const result = await engine.evaluate(latex, "exact");
				if (result.ok && result.value) {
					engine.variables.set(name, result.value);
				}
			} catch {
				// Skip variables that fail to evaluate
			}
		}
	}

	/**
	 * Process a @persist trigger — store the variable and inject into engine.
	 */
	async processPersist(latex: string): Promise<void> {
		this.extractAssignments(latex);
		await this.injectIntoEngine();
	}

	/** Get all stored variable names */
	getVariableNames(): string[] {
		return Array.from(this.variables.keys());
	}

	/** Clear all variables */
	clear(): void {
		this.variables.clear();
	}
}
