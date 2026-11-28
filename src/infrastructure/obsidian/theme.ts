import type { EditorTheme } from "../../domain/model";

/** Bridges the active Obsidian theme into the renderers (dark/light + fonts). */
export function probeTheme(): EditorTheme {
  const styles = getComputedStyle(document.body);
  const read = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    dark: document.body.hasClass("theme-dark"),
    background: read("--background-primary", "#ffffff"),
    fontSans: read("--font-text", "system-ui, sans-serif"),
    fontMono: read("--font-monospace", "monospace"),
  };
}
