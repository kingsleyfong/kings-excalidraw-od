# King's Excalidraw OD (Overdrive Edition)

> [!NOTE]
> **Merged into King's CalcLatex v2.2.0+**:
> All features of King's Excalidraw OD (snippet auto-expansion, live MathJax preview tooltips, Ctrl+L edit shortcut, color bar, `\bbox` panel, and Excalidraw canvas plot injection) have been **natively consolidated** into [King's CalcLatex](https://github.com/kingsleyfong/King-s-CalcLatex).
> You can now use a single plugin for all Markdown and Excalidraw math features!

**King's Excalidraw OD** is a high-performance productivity plugin for Obsidian that turns the native Excalidraw canvas into a fluid, math-heavy note-taking and diagramming workspace. 

It bridges the gap between Excalidraw text editing and Obsidian's primary math ecosystems: **LaTeX Suite** (for rapid snippets) and **CalcLatex** (for CAS math evaluations and plotting).

---

## 🚀 Key Features

### 1. Equation Boxing (`\bbox`)
Fully customize the appearance of your math equations directly within the LaTeX prompt modal using a premium box-styling panel:
* **Segmented Controls**: Easily toggle border thickness (`1px`, `1.5px`, `2px`, `3px`), border style (`solid`, `dashed`, `dotted`), and padding.
* **Dynamic Border Color Dots**: Choose from curated colors or select the **Sync** dot, which dynamically inherits your active text color.
* **Background Fill Colors**: Apply subtle pastel highlighters to emphasize key equations or theorems.
* **Bidirectional Editor Sync**: Editing the `\bbox` macro directly in the LaTeX text input will immediately update the styling panel, and vice versa.

### 2. Premium Color Bar Selector
Select color presets directly from a row of clean, vibrant color dots at the top of the LaTeX modal to wrap equations in standard `\color{...}` macros instantly.

### 3. LaTeX Suite Snippet Interception
Enables high-speed typing of formulas inside the Excalidraw editing environment. Snippets defined in the Obsidian **LaTeX Suite** settings (like `mk` to `$ $`, `sr` to `^2`, etc.) are intercepted and expanded in real-time inside Excalidraw's editing textareas.

### 4. Interactive Live Preview Tooltip
A floating MathJax preview window that follows your cursor during editing and repositioning. It aligns above the text editor box to prevent overlapping your typing space.

### 5. CalcLatex CAS Integration
Evaluate mathematical formulas on the fly. When you edit a text block on the canvas ending in `=` or `\approx` and click away:
* The plugin queries the **CalcLatex** API.
* It calculates the result (or plots 2D graphs) and inserts the resolved SVG or image elements directly back into your Excalidraw canvas.

---

## 🛠️ Build & Installation

For development and local testing:

1. Clone or move the repository into your Obsidian Vault's plugin directory:
   ```bash
   cd "Obsidian Vault/Human/030 - Projects/kings-excalidraw-math-companion"
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the production compiler:
   ```bash
   npm run build
   ```
   *This compiles the source files and mirrors `main.js`, `manifest.json`, and `styles.css` directly to `.obsidian/plugins/kings-excalidraw-math-companion/` inside your vault.*
4. Reload the plugin in Obsidian settings.

---

## 📂 Architecture Overview

* **`main.ts`**: Coordinates plugin lifecycle, registers leaf change observers, and hooks workspace events.
* **`latex-modal-enhancer.ts`**: Intercepts the native Excalidraw LaTeX input prompt. Handles the AST parsing of `\color` and `\bbox` wrappers, updates cursor positions, and injects the boxing UI.
* **`textarea-interceptor.ts`**: Monitors canvas editing hooks using a MutationObserver/semaphore polling hybrid to catch active text boxes.
* **`snippet-engine.ts`**: Simulates the snippet expansion engine over standard textareas.
* **`preview-tooltip.ts`**: Renders the SVG MathJax preview and controls viewport placement.

---

## 📝 License
MIT License. Developed by Kingsley.
