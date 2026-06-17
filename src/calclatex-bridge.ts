import { App } from "obsidian";
import { TriggerDef, MathBlock, TriggerMatch, KCLPlugin, KCLEngine } from "./types";

// ─── Trigger Patterns (ported from CalcLatex main.js) ───

const TRIGGER_PATTERNS: TriggerDef[] = [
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
	{ pattern: /@convert\s*$/, kind: "evaluate", mode: "convert" },
];

// ─── Math Block Scanner (ported from CalcLatex J3 function) ───

/**
 * Scan text for $...$ and $$...$$ math blocks.
 * Returns an array of MathBlock objects.
 */
export function scanMathBlocks(text: string, offset = 0): MathBlock[] {
	const blocks: MathBlock[] = [];
	let i = 0;

	while (i < text.length) {
		if (text[i] === "$") {
			// Skip escaped $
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
								display: true,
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
							display: false,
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

/**
 * Scan text for CalcLatex trigger matches within math blocks.
 * Ported from CalcLatex's jo function.
 */
export function scanTriggers(text: string, offset = 0): TriggerMatch[] {
	const blocks = scanMathBlocks(text, offset);
	const matches: TriggerMatch[] = [];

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
				mathRange: { from: block.blockFrom, to: block.blockTo },
			});

			break; // Only first trigger match per block
		}
	}

	return matches;
}

// ─── CalcLatex Bridge ───

/**
 * Bridge to the running Kings CalcLatex plugin instance.
 * Provides access to the engine and renderers.
 */
export class CalcLatexBridge {
	private plugin: KCLPlugin | null = null;

	constructor(private app: App) {}

	/** Check if CalcLatex is available */
	isAvailable(): boolean {
		return this.getPlugin() !== null;
	}

	/** Get the CalcLatex engine */
	getEngine(): KCLEngine | null {
		return this.getPlugin()?.engine ?? null;
	}

	/** Evaluate a LaTeX expression */
	async evaluate(latex: string, mode: string): Promise<{ ok: boolean; value?: string; error?: string }> {
		const engine = this.getEngine();
		if (!engine) {
			return { ok: false, error: "Kings CalcLatex plugin not available" };
		}
		try {
			return await engine.evaluate(latex, mode);
		} catch (e: any) {
			return { ok: false, error: e?.message || "Evaluation failed" };
		}
	}

	/** Prepare a plot specification */
	preparePlot(latex: string, mode: string): { ok: boolean; value?: any; error?: string } {
		const engine = this.getEngine();
		if (!engine) {
			return { ok: false, error: "Kings CalcLatex plugin not available" };
		}
		try {
			return engine.preparePlot(latex, mode);
		} catch (e: any) {
			return { ok: false, error: e?.message || "Plot preparation failed" };
		}
	}

	/** Render a 2D graph to PNG data URL */
	async render2DToImage(spec: any, width: number, height: number): Promise<string | null> {
		const plugin = this.getPlugin();
		if (!plugin) return null;

		// Create an offscreen container
		const container = document.createElement("div");
		container.style.width = `${width}px`;
		container.style.height = `${height}px`;
		container.style.position = "absolute";
		container.style.left = "-9999px";
		container.style.top = "-9999px";
		document.body.appendChild(container);

		try {
			plugin.renderer2d.create(container, spec, true);

			// Wait for the canvas to render
			await new Promise<void>(resolve => requestAnimationFrame(() => {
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
	render3DToImage(spec: any): string | null {
		const plugin = this.getPlugin();
		if (!plugin) return null;

		try {
			return plugin.renderer3d.renderSnapshot(spec);
		} catch {
			return null;
		}
	}

	/** Store a variable in the engine */
	persistVariable(name: string, value: any): void {
		const engine = this.getEngine();
		if (engine) {
			engine.variables.set(name, value);
		}
	}

	// ─── Private ───

	private getPlugin(): KCLPlugin | null {
		if (this.plugin) return this.plugin;
		const plugins = (this.app as any).plugins?.plugins;
		if (!plugins) return null;
		const kcl = plugins["kings-calclatex"];
		if (kcl?.engine) {
			this.plugin = kcl as KCLPlugin;
			return this.plugin;
		}
		return null;
	}
}
