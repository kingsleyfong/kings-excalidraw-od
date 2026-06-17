import { CalcLatexBridge } from "./calclatex-bridge";
import { TriggerMatch, ExcalidrawElement, CompanionSettings } from "./types";

/**
 * Handles rendering CalcLatex graphs as PNG images and placing them
 * on the Excalidraw canvas as image elements.
 */
export class GraphRenderer {
	constructor(
		private bridge: CalcLatexBridge,
		private settings: CompanionSettings
	) {}

	/**
	 * Render a plot trigger to an image and place it on the Excalidraw canvas.
	 * Returns the image data URL, or null on failure.
	 */
	async renderAndPlace(
		trigger: TriggerMatch,
		sourceElement: ExcalidrawElement,
		ea: any
	): Promise<boolean> {
		// Prepare the plot spec
		const mode = trigger.mode.includes(":") ? trigger.mode.split(":")[0] : trigger.mode;
		const spec = this.bridge.preparePlot(trigger.latex, mode);
		if (!spec.ok || !spec.value) {
			console.warn("[EMC] Plot prep failed:", spec.error);
			return false;
		}

		// Render to image based on plot type
		let dataURL: string | null;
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

		// Place the image on the Excalidraw canvas
		return await this.placeImageOnCanvas(dataURL, sourceElement, ea, trigger);
	}

	/**
	 * Place a rendered graph image on the Excalidraw canvas below the source text element.
	 */
	private async placeImageOnCanvas(
		dataURL: string,
		sourceElement: ExcalidrawElement,
		ea: any,
		trigger: TriggerMatch
	): Promise<boolean> {
		try {
			const fileId = `kcl-graph-${sourceElement.id}-${Date.now()}` as any;

			// Check if there's already a graph for this source element — remove it
			const existingGraphId = sourceElement.customData?.kclGraphId;
			if (existingGraphId) {
				await this.removeExistingGraph(existingGraphId, ea);
			}

			// Register the image in Excalidraw's image dictionary
			ea.imagesDict[fileId] = {
				mimeType: "image/png",
				id: fileId,
				dataURL,
				created: Date.now(),
			};

			// Position the graph below the source text element
			const gap = 20;
			const x = sourceElement.x;
			const y = sourceElement.y + (sourceElement.height || 30) + gap;

			// Create the image element
			ea.style.strokeColor = "transparent";
			ea.style.backgroundColor = "transparent";

			// Use EA's addImage if available, otherwise construct element manually
			const api = ea.getExcalidrawAPI();
			if (!api) return false;

			const imageElement = {
				type: "image" as const,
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
					kclLaTeX: trigger.latex,
				},
			};

			// Update the scene with the new image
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
						scale: [1, 1],
					},
				],
			});

			// Store the graph element ID back on the source text element
			// so we can update/remove it later
			this.updateElementCustomData(sourceElement.id, {
				kclGraphId: imageElement.id,
			}, api);

			return true;
		} catch (e) {
			console.error("[EMC] Failed to place graph on canvas:", e);
			return false;
		}
	}

	private async removeExistingGraph(graphId: string, ea: any): Promise<void> {
		try {
			const api = ea.getExcalidrawAPI();
			if (!api) return;

			const elements = api.getSceneElements();
			const updated = elements.map((el: any) =>
				el.id === graphId ? { ...el, isDeleted: true } : el
			);
			api.updateScene({ elements: updated });
		} catch {
			// Silently fail — the graph may already be gone
		}
	}

	private updateElementCustomData(
		elementId: string,
		data: Record<string, any>,
		api: any
	): void {
		try {
			const elements = api.getSceneElements();
			const updated = elements.map((el: any) => {
				if (el.id === elementId) {
					return {
						...el,
						customData: { ...(el.customData || {}), ...data },
					};
				}
				return el;
			});
			api.updateScene({ elements: updated });
		} catch {
			// Non-critical failure
		}
	}
}
