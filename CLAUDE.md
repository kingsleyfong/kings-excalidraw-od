# Excalidraw Math Companion - Developer Guide (CLAUDE.md)

This guide documents the development commands, architecture, and coding guidelines for the `excalidraw-math-companion` plugin. For a comprehensive AI agent playbook, architectural deep dives, lessons learned, and detailed SOPs, refer to [AGENT_PLAYBOOK.md](file:///C:/Users/Kingsley/Documents/Obsidian%20Vault/Human/030%20-%20Projects/kings-excalidraw-math-companion/AGENT_PLAYBOOK.md).

## Development Commands

All commands should be run from the root of the repository (`C:\Users\Kingsley\Documents\Obsidian Vault\Human\030 - Projects\kings-excalidraw-math-companion`).

*   **Install dependencies**:
    ```bash
    npm install
    ```
*   **Build the plugin** (development watch mode):
    ```bash
    npm run dev
    ```
    This compiles `main.js` and copies it into the Obsidian vault's plugin directory: `C:\Users\Kingsley\Documents\Obsidian Vault\.obsidian\plugins\kings-excalidraw-math-companion/`.
*   **Production build**:
    ```bash
    npm run build
    ```

## Architecture & System Overview

The plugin bridges the gap between Excalidraw text editing and Obsidian's math plugins (`obsidian-latex-suite` for snippets and `kings-calclatex` for CAS evaluation/graphing).

```mermaid
graph TD
    A[Excalidraw Active Canvas] -->|Text Editing Mode| B[Ephemeral Textarea]
    B -->|MutationObserver / Polling| C[TextareaInterceptor]
    C -->|onAttach| D[ExcalidrawMathCompanion Plugin]
    D -->|Instantiates & Binds| E[SnippetEngine]
    D -->|Query/Evaluate| F[CalcLatexBridge]
    D -->|Render & Place Image| G[GraphRenderer]
    E -->|Bypasses React| H[setTextareaValue]
    F -->|Accesses Global Plugin| I[kings-calclatex API]
```

### Core Components

1.  **`main.ts` (Entry Point)**:
    Coordinates lifecycle. Manages leaf-watching, loads settings/snippets, and delegates events from the intercepted textarea to subclasses.
2.  **`textarea-interceptor.ts` (DOM hook)**:
    Watches the Excalidraw view for the ephemeral `<textarea>` overlay spawned during text editing. Combines `MutationObserver` with a 100ms polling fallback checking `view.semaphores.isEditingText`.
3.  **`snippet-engine.ts` (Snippet Parser & Manager)**:
    Standalone snippet processor that simulates CodeMirror-style snippet expansion (including auto-fractions, tabstops, and matrix shortcuts) on a raw `<textarea>`.
4.  **`calclatex-bridge.ts` (CAS integration)**:
    Communicates with `kings-calclatex` by checking `app.plugins.plugins['kings-calclatex']` and calling its mathematical evaluation engines.
5.  **`graph-renderer.ts` (Scene Injector)**:
    Renders 2D math plots by injecting a hidden container, calling the CalcLatex canvas renderer, exporting the PNG Data URL, and inserting it into the Excalidraw scene using the ExcalidrawAutomate (`ea`) helper.

## Key Constraints & Implementation Quirks

*   **React Controlled Inputs**: Editing the `<textarea>` value via standard DOM APIs (`el.value = ...`) will cause React to discard the edits upon blur. You **must** use `setTextareaValue()` (defined in `textarea-interceptor.ts`), which overrides the native property setter descriptor and dispatches a bubbling `"input"` event.
*   **CodeMirror API Bypassing**: Because Excalidraw's editing environment is a plain HTML `<textarea>` rather than a CodeMirror 6 editor instance, all `EditorView`-based LaTeX Suite snippets will fail. Only string and regex-based snippets are supported.
*   **Blur Timing**: When the textarea is blurred, Excalidraw commits the text to the scene element immediately. The plugin intercepts the `blur` event, waits 50ms (via `sleep(50)`), queries the updated Excalidraw scene elements, matches the recently modified text, and updates it.

## Coding Style & Patterns

*   **TypeScript**: Use TypeScript strictly. Declare return types on functions, and avoid using `any` where a concrete type can be extracted or defined.
*   **File Naming**: Use lowercase kebab-case for source files (e.g. `textarea-interceptor.ts`).
*   **Braces**: Use standard Egyptian brackets (curly brace on same line as condition).
*   **Imports**: Use absolute/relative relative imports within the `src` directory. Avoid external Node dependencies if possible to keep the plugin lightweight.
*   **Error Handling**: Wrap external plugin queries and API accesses (`getExcalidrawAPI()`, `getEA()`) in `try/catch` blocks to prevent the plugin from throwing unhandled errors when Excalidraw updates or changes its internal API structure.
