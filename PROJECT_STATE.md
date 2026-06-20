# Project State - Excalidraw Math Companion

Tracking state, features, requirements, and findings for the `excalidraw-math-companion` plugin.

## Project Goal
To enable high-quality, auto-expanding LaTeX snippets and CAS evaluation/graphing directly inside the Excalidraw canvas inside Obsidian, matching the user experience of `obsidian-latex-suite`, `kings-calclatex`, and `kings-calctex`.

## Current Status
*   **Disabled**: The plugin is registered in the Obsidian vault but currently disabled in `community-plugins.json`.
*   **Source Location**: `C:\Users\Kingsley\Documents\Obsidian Vault\Human\030 - Projects\kings-excalidraw-math-companion\`
*   **Built**: The project compiles to `main.js` inside `C:\Users\Kingsley\Documents\Obsidian Vault\.obsidian\plugins\kings-excalidraw-math-companion\`.
*   **External Dependencies**:
    *   `obsidian-latex-suite`: Enabled. Used to extract custom user snippet definitions.
    *   `kings-calclatex`: Enabled. Used for client-side mathematical evaluation.
    *   `obsidian-excalidraw-plugin`: Enabled. The canvas environment.
    *   `kings-calctex` (Python-backend based): Disabled. (Note: `kings-calctex` relies on a Python server running on port 12345).

## Component Map & Files
*   [main.ts](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/src/main.ts): Core lifecycle, registers event hooks on Obsidian workspace, controls load/unload of subsystems.
*   [textarea-interceptor.ts](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/src/textarea-interceptor.ts): Attaches to the active editing textarea. Implements React state bypass for programmatic updates.
*   [snippet-engine.ts](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/src/snippet-engine.ts): Simulates snippet completion engine inside plain HTML textareas.
*   [calclatex-bridge.ts](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/src/calclatex-bridge.ts): Integrates with `kings-calclatex` API for expression parsing and evaluation.
*   [graph-renderer.ts](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/src/graph-renderer.ts): Inserts 2D canvas plots directly into the Excalidraw element scene.

## Known Challenges & Constraints
1.  **Bare Textarea vs. CodeMirror**: Because the text editor in Excalidraw is a basic `<textarea>` element overlay, standard CodeMirror 6 context queries (e.g. tracking document ranges, active decorations, CM6 libraries) do not exist. Math mode detection must be simulated manually.
2.  **React State Syncing**: If the React input state is not bypassed correctly (using native descriptor setters + bubbling events), Excalidraw will discard the programmatically entered text when the user clicks away.
3.  **Blur Handling Race Conditions**: The Excalidraw canvas commits the edited text immediately when focus is lost. To append CAS evaluation results or graphs, the plugin intercepts the `blur` event, yields execution briefly (50ms), and then programmatically edits the newly committed element in the Excalidraw scene.

## Next Steps / Actions
1.  **Enable the plugin**: Add the plugin back to `community-plugins.json` and reload Obsidian to inspect current behavior.
2.  **Verify and Debug Snippet Interception**: Test whether keydown/input events are correctly intercepted in the Excalidraw editor and if snippets expand.
3.  **Test CalcLatex Integration**: Check if formulas ending in `=` or `\approx` evaluate and append results upon submitting the text block.
