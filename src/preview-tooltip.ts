import { CompanionSettings } from "./types";

/**
 * Floating math preview tooltip that renders LaTeX near the Excalidraw textarea.
 * Uses Excalidraw's built-in MathJax (via ExcalidrawAutomate) to render LaTeX → SVG.
 */
export class PreviewTooltip {
	private tooltip: HTMLDivElement | null = null;
	private debounceTimer: ReturnType<typeof setTimeout> | null = null;
	private currentLatex = "";
	private renderCache = new Map<string, any>();
	private cacheMaxSize = 150;

	constructor(private settings: CompanionSettings) {}

	private setCache(latex: string, element: any): void {
		if (this.renderCache.size >= this.cacheMaxSize) {
			const oldestKey = this.renderCache.keys().next().value;
			if (oldestKey !== undefined) {
				this.renderCache.delete(oldestKey);
			}
		}
		this.renderCache.set(latex, element);
	}

	/** Create and attach the tooltip to the document */
	create(): void {
		if (this.tooltip) return;

		this.tooltip = document.createElement("div");
		this.tooltip.className = "emc-preview-tooltip";
		this.tooltip.style.display = "none";
		document.body.appendChild(this.tooltip);
	}

	/** Remove the tooltip from the document */
	destroy(): void {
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
	update(text: string, textarea: HTMLTextAreaElement | HTMLInputElement, excalidrawView: any): void {
		if (this.debounceTimer) clearTimeout(this.debounceTimer);

		this.debounceTimer = setTimeout(() => {
			this.renderPreview(text, textarea, excalidrawView);
		}, 200);
	}

	/** Hide the tooltip */
	hide(): void {
		if (this.debounceTimer) clearTimeout(this.debounceTimer);
		if (this.tooltip) {
			this.tooltip.style.display = "none";
		}
	}

	// ─── Private ───

	private async renderPreview(
		text: string,
		textarea: HTMLTextAreaElement | HTMLInputElement,
		excalidrawView: any
	): Promise<void> {
		if (!this.tooltip) return;

		// Extract LaTeX from $...$ blocks
		const latex = this.extractLatex(text);
		if (!latex) {
			this.hide();
			return;
		}
		
		if (latex === this.currentLatex && this.tooltip.style.display === "block") {
			return;
		}
		this.currentLatex = latex;

		// Try to render via Excalidraw's MathJax
		const svg = await this.renderLatexToSVG(latex, excalidrawView);
		if (!svg) {
			this.hide();
			return;
		}

		// Position tooltip near the textarea
		const rect = textarea.getBoundingClientRect();
		this.tooltip.innerHTML = "";
		this.tooltip.appendChild(svg);
		this.tooltip.style.display = "block";
		this.tooltip.style.left = `${rect.left}px`;
		
		const position = this.settings?.previewPosition || "below";
		if (position === "above") {
			this.tooltip.style.top = `${rect.top - this.tooltip.offsetHeight - 8}px`;
			// Fallback to below if it goes off screen top
			if (this.tooltip.getBoundingClientRect().top < 0) {
				this.tooltip.style.top = `${rect.bottom + 8}px`;
			}
		} else {
			this.tooltip.style.top = `${rect.bottom + 8}px`;
			// Fallback to above if it goes off screen bottom
			if (this.tooltip.getBoundingClientRect().bottom > window.innerHeight) {
				this.tooltip.style.top = `${rect.top - this.tooltip.offsetHeight - 8}px`;
			}
		}
	}

	private extractLatex(text: string): string | null {
		// Find the last $...$ or $$...$$ block
		const displayMatch = text.match(/\$\$([^$]+)\$\$/);
		if (displayMatch) return displayMatch[1].trim();

		const inlineMatch = text.match(/\$([^$]+)\$/);
		if (inlineMatch) return inlineMatch[1].trim();

		// If text starts or ends with $ but isn't closed, show preview of partial
		if (text.includes("$")) {
			const lastDollar = text.lastIndexOf("$");
			const content = text.slice(lastDollar + 1).trim();
			if (content.length > 0) return content;
		}

		return null;
	}

	private async renderLatexToSVG(
		latex: string,
		excalidrawView: any
	): Promise<SVGElement | null> {
		// Check cache first
		if (this.renderCache.has(latex)) {
			const cached = this.renderCache.get(latex);
			if (cached) {
				return cached.cloneNode(true) as any;
			}
		}

		try {
			// Try Excalidraw's tex2dataURL via EA
			const plugin = excalidrawView?.plugin;
			const ea = plugin?.ea || (window as any).ExcalidrawAutomate;
			if (ea) {
				if (excalidrawView) ea.setView(excalidrawView);
				const res = await ea.tex2dataURL(latex);
				if (res?.dataURL) {
					const img = document.createElement("img");
					img.src = res.dataURL;
					img.style.maxWidth = "400px";
					img.style.maxHeight = "200px";
					this.setCache(latex, img);
					return img.cloneNode(true) as any;
				}
			}

			// Fallback: try window.MathJax if available
			if ((window as any).MathJax?.tex2svg) {
				const node = (window as any).MathJax.tex2svg(latex);
				const svg = node.querySelector("svg");
				if (svg) {
					this.setCache(latex, svg);
					return svg.cloneNode(true) as any;
				}
			}

			return null;
		} catch {
			return null;
		}
	}
}
