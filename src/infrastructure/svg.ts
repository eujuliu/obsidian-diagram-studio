export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son\w+\s*=\s*'[^']*'/gi, "")
    .replace(/javascript:/gi, "");
}

export function getSvgSize(svg: string): { width: number; height: number } {
  const fallback = { width: 800, height: 600 };

  try {
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const root = doc.documentElement;

    if (!root || root.nodeName.toLowerCase() === "parsererror") return fallback;

    const w = parseFloat(root.getAttribute("width") ?? "");
    const h = parseFloat(root.getAttribute("height") ?? "");

    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0)
      return { width: w, height: h };

    const viewBox = root.getAttribute("viewBox");

    if (viewBox) {
      const parts = viewBox.split(/[\s,]+/).map(Number);
      const vw = parts[2];
      const vh = parts[3];

      if (vw && vh && vw > 0 && vh > 0) return { width: vw, height: vh };
    }

    return fallback;
  } catch {
    return fallback;
  }
}
