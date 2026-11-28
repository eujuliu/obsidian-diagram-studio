import {
  arrayBufferToBase64,
  requestUrl,
  type RequestUrlResponse,
} from "obsidian";
import type { DiagramRenderer } from "../../domain/ports";
import type { RenderContext, RenderOutcome } from "../../domain/model";
import { encodePlantuml } from "./plantumlEncoding";
import { getSvgSize, sanitizeSvg } from "../svg";

function lowercaseHeaders(
  headers: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(headers))
    out[key.toLowerCase()] = headers[key] ?? "";
  return out;
}

function getPngSize(bytes: ArrayBuffer): { width: number; height: number } {
  if (bytes.byteLength >= 24) {
    const view = new DataView(bytes);
    if (view.getUint32(0) === 0x89504e47) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
  }
  return { width: 800, height: 600 };
}

/**
 * Renders via the official PlantUML server protocol (the plantuml/plantuml project).
 * requestUrl bypasses CORS and works on mobile. Syntax errors come back as HTTP 400
 * with X-PlantUML-Diagram-Error / X-PlantUML-Diagram-Error-Line headers.
 */
export class PlantumlRenderer implements DiagramRenderer {
  async render(source: string, ctx: RenderContext): Promise<RenderOutcome> {
    if (!/@start[a-z]+/i.test(source)) {
      return {
        image: null,
        diagnostics: [
          {
            severity: "error",
            message: "Expected a @startuml ... @enduml block.",
            line: 1,
            column: 1,
          },
        ],
      };
    }

    const format = ctx.plantuml.format;
    const encoded = await encodePlantuml(source);
    const base = ctx.plantuml.server.trim().replace(/\/+$/, "");
    const url = `${base}/${format}/${encoded}`;

    let response: RequestUrlResponse;
    try {
      response = await requestUrl({ url, method: "GET", throw: false });
    } catch (e) {
      return {
        image: null,
        diagnostics: [],
        error: `PlantUML server unreachable: ${e instanceof Error ? e.message : String(e)}`,
      };
    }

    const headers = lowercaseHeaders(response.headers);
    const diagramError = headers["x-plantuml-diagram-error"];
    if (diagramError) {
      const rawLine = parseInt(
        headers["x-plantuml-diagram-error-line"] ?? "0",
        10,
      );
      const line = Number.isFinite(rawLine) ? Math.max(1, rawLine + 1) : 1;
      return {
        image: null,
        diagnostics: [
          { severity: "error", message: diagramError, line, column: 1 },
        ],
      };
    }
    if (response.status !== 200) {
      return {
        image: null,
        diagnostics: [],
        error: `PlantUML server returned HTTP ${response.status}.`,
      };
    }

    if (format === "svg") {
      const svg = sanitizeSvg(response.text);
      const { width, height } = getSvgSize(svg);
      return { image: { format: "svg", svg, width, height }, diagnostics: [] };
    }
    const bytes = response.arrayBuffer;
    const { width, height } = getPngSize(bytes);
    return {
      image: {
        format: "png",
        bytes,
        dataUrl: `data:image/png;base64,${arrayBufferToBase64(bytes)}`,
        width,
        height,
      },
      diagnostics: [],
    };
  }
}
