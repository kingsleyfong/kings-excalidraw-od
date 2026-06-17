# Excalidraw Math Companion - Agentic Playbook & Handoff Guide

This document is optimized for future AI agents and human developers to instantly understand the architecture, design choices, lessons learned, and standard operating procedures (SOPs) for developing and maintaining the `excalidraw-math-companion` plugin.

---

## 1. Context & Architectural Overview

The `excalidraw-math-companion` plugin turns Excalidraw into a high-efficiency LaTeX editing environment. It bridges three core systems:
1.  **Excalidraw Canvas Editor** (`obsidian-excalidraw-plugin`)
2.  **LaTeX Suite Snippets** (`obsidian-latex-suite`)
3.  **CalcLatex CAS/Evaluation** (`kings-calclatex`)

### Interaction Flow (Creation & Conversion)

```mermaid
sequenceDiagram
    autonumber
    User->>Excalidraw: Double-clicks canvas (creates text element)
    Excalidraw->>DOM: Spawns ephemeral <textarea> overlay
    TextareaInterceptor->>DOM: Detects <textarea> via MutationObserver & Polling
    TextareaInterceptor->>SnippetEngine: Attaches to <textarea>
    User->>textarea: Types math using snippets (e.g. "mk" -> "$ $", "sr" -> "^2")
    SnippetEngine->>textarea: Expands snippets (bypassing React state)
    User->>textarea: Blurs input (clicks away)
    Excalidraw->>Scene Elements: Saves standard text element to scene
    main.ts->>main.ts: Intercepts blur, runs CalcLatex CAS evaluation
    main.ts->>Excalidraw: Deletes standard text element (isDeleted = true)
    main.ts->>ExcalidrawAutomate: Calls ea.addLaTex(x, y, latex)
    ExcalidrawAutomate->>MathJax: Renders LaTeX to SVG dataURL
    ExcalidrawAutomate->>Excalidraw: Inserts native LaTeX formula element at (x, y)
```

---

## 2. Technical Discoveries & Learnings

### A. Excalidraw MathJax API Mechanics
*   **The Problem**: Early implementations attempted to call `plugin.tex2dataURLExternal(latex)`. This failed because `tex2dataURLExternal` is a module-local variable in Excalidraw's compiled `main.js` and is not exposed on the plugin object.
*   **The Fix**: Use the official `ExcalidrawAutomate` API:
    ```typescript
    const ea = plugin.ea;
    ea.setView(view);
    const res = await ea.tex2dataURL(latex); // returns { dataURL, mimeType, size }
    ```
*   **SOP**: Always use `ea.tex2dataURL(latex)` to generate SVGs for preview tooltips or math rendering.

### B. React Synthetic Event State Bypass
*   **The Problem**: Excalidraw uses React. Changing the value of a text input or textarea programmatically via `textarea.value = newValue` will update the DOM, but React's internal state tracker remains unaware of the change. When the element is blurred, React resets or discards the programmatic edits.
*   **The Fix**: Override the native element descriptor value setter and dispatch a bubbling `"input"` event:
    ```typescript
    const prototype = textarea instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype;
    const nativeSet = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    if (nativeSet) nativeSet.call(textarea, value);
    else textarea.value = value;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    ```
*   **SOP**: Never write to `.value` directly for interactive updates. Always use `setTextareaValue()` from `textarea-interceptor.ts`.

### C. Polling and Isolation in Multi-Leaf Workspaces
*   **The Problem**: In Obsidian, multiple Excalidraw leaves can be open in split views or separate windows. Having a single global polling interval or active leaf tracking causes collision events and memory leaks when switching panels.
*   **The Fix**: Use a `Map<WorkspaceLeaf, ReturnType<typeof setInterval>>` to track polling tasks per-leaf, and ensure they are cleaned up in `onDetach` and `onunload`.

### D. Delayed Blur Hook for Scene Alignment
*   **The Problem**: If we immediately try to query scene elements or mutate them on the textarea's `blur` event, Excalidraw hasn't finished committing the user's edits yet.
*   **The Fix**: Introduce a 100ms delay (`await sleep(100)`) inside the blur handler before calling `api.getSceneElements()`. This guarantees we operate on the finalized, updated text element.

---

## 3. Core Features Map

| Feature | Component | File |
| :--- | :--- | :--- |
| **Active Leaf Watcher** | Checks for newly mounted/opened Excalidraw workspace leaves every 1s and registers observers | `src/main.ts` |
| **DOM Input Interceptor** | Hooks into the active editing textareas/inputs using a hybrid MutationObserver & semaphore poller | `src/textarea-interceptor.ts` |
| **Snippet Engine** | Parses LaTeX Suite configuration and processes regex/string substitutions, auto-fractions, and tabstops | `src/snippet-engine.ts` |
| **Auto-LaTeX Conversion** | Detects text wrapping in `$` or `$$` on blur, marks the text element as deleted, and appends a native LaTeX SVG element | `src/main.ts` |
| **Live Preview Tooltip** | Displays a floating HTML preview rendered with MathJax. Positions dynamically above/below with viewport collision checking | `src/preview-tooltip.ts` |
| **Global Modal Hook** | Captures input events inside Excalidraw LaTeX prompt dialogs to enable snippet expansion while editing existing math | `src/main.ts` |

---

## 4. Standard Operating Procedures (SOPs)

### SOP 1: Adding a New Plugin Setting
1.  Add the key, type, and default value in `src/types.ts` inside `CompanionSettings` and `DEFAULT_SETTINGS`.
2.  Update the user settings UI in `CompanionSettingTab` inside `src/main.ts` using Obsidian's `Setting` class.
3.  Inject the new setting into the corresponding subsystem class (e.g. `SnippetEngine` or `PreviewTooltip`) during initialization in `onload()`.

### SOP 2: Modifying Excalidraw Canvas Elements
1.  **Retrieve Excalidraw API**: Always get the API instance using `this.getExcalidrawAPI(view)`.
2.  **Retrieve ExcalidrawAutomate**: Use `this.getEA(view)`. Always run `ea.reset()` at the start of any script.
3.  **Scene Updates**:
    *   To edit properties or delete elements: Modify the element arrays returned by `api.getSceneElements()` and commit using `api.updateScene({ elements })`.
    *   To add new elements (like LaTeX formulas or plotted PNGs): Queued elements in `ea` should be added to the view using `await ea.addElementsToView(false, true, true)`.

### SOP 3: Verifying Code Correctness
1.  Run the build command:
    ```powershell
    npm run build
    ```
2.  Open Obsidian and check the Console tab (`Ctrl+Shift+I` on Windows) for initialization logs:
    *   `[EMC] Loaded X snippets from LaTeX Suite`
    *   `[ExcalidrawMathCompanion] Loaded`
3.  Verify:
    *   **Double-click** canvas -> type `mk` (snippet expands to `$ | $`) -> type `\sin(\theta)` -> blur -> element is converted into a native, high-quality rendered Excalidraw LaTeX formula.
    *   **Ctrl+Click** the LaTeX element -> edit input in the modal (snippets expand inside the modal input) -> hit save -> SVG updates.
    *   Open Settings -> toggle Math Preview Position between **Above** and **Below** -> check tooltip behavior.
