import esbuild from "esbuild";
import process from "process";
import fs from "fs";
import path from "path";

const prod = process.argv[2] === "production";

// Output directly to the Obsidian vault's plugin folder relative to Projects directory
const vaultPluginDir = path.join(
	path.resolve("."),
	"..", "..", "..",
	".obsidian", "plugins", "kings-excalidraw-math-companion"
);

// Ensure output directory exists
fs.mkdirSync(vaultPluginDir, { recursive: true });

// Copy manifest.json and styles.css only if we are outputting to a different directory
if (vaultPluginDir !== "." && vaultPluginDir !== "") {
	fs.copyFileSync("manifest.json", path.join(vaultPluginDir, "manifest.json"));
	if (fs.existsSync("styles.css")) {
		fs.copyFileSync("styles.css", path.join(vaultPluginDir, "styles.css"));
	}
}

const ctx = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: ["obsidian", "@codemirror/state", "@codemirror/view"],
	format: "cjs",
	target: "es2020",
	logLevel: "info",
	sourcemap: prod ? false : "inline",
	treeShaking: true,
	outfile: path.join(vaultPluginDir, "main.js"),
});

if (prod) {
	await ctx.rebuild();
	process.exit(0);
} else {
	await ctx.watch();
}
