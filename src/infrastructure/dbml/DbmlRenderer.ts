import { parse, resolveNames } from "@xdbml/parse";
import { renderToSVG, defaultTheme, darkTheme } from "@xdbml/render";
import type { DiagramRenderer } from "../../domain/ports";
import type {
  DiagramDiagnostic,
  RenderContext,
  RenderOutcome,
} from "../../domain/model";
import { getSvgSize, sanitizeSvg } from "../svg";

interface LibPosition {
  line?: number;
  column?: number;
}
interface LibDiagnostic {
  severity?: string;
  message?: string;
  span?: { start?: LibPosition; end?: LibPosition };
}

function toDiagnostic(d: LibDiagnostic): DiagramDiagnostic {
  return {
    severity: d.severity === "warning" ? "warning" : "error",
    message: d.message ?? "Unknown problem",
    line: d.span?.start?.line ?? 1,
    column: d.span?.start?.column ?? 1,
    endLine: d.span?.end?.line,
    endColumn: d.span?.end?.column,
  };
}

function syntaxDiagnostic(e: unknown): DiagramDiagnostic {
  const pos = (e as { position?: LibPosition } | null)?.position;
  return {
    severity: "error",
    message: e instanceof Error ? e.message : String(e),
    line: pos?.line ?? 1,
    column: pos?.column ?? 1,
  };
}

/**
 * Renders DBML (and its xDBML superset) fully offline via @xdbml/render.
 * Diagnostics come from @xdbml/parse: ParseError/LexError carry a position,
 * resolveNames() returns located diagnostics for unresolved refs, duplicates, etc.
 */
export class DbmlRenderer implements DiagramRenderer {
  async render(source: string, ctx: RenderContext): Promise<RenderOutcome> {
    let doc;
    try {
      doc = parse(source);
    } catch (e) {
      return { image: null, diagnostics: [syntaxDiagnostic(e)] };
    }

    const diagnostics = resolveNames(doc).diagnostics.map(toDiagnostic);
    if (diagnostics.some((d) => d.severity === "error")) {
      return { image: null, diagnostics };
    }

    try {
      const base = ctx.theme.dark ? darkTheme : defaultTheme;
      const svg = sanitizeSvg(
        renderToSVG(source, {
          theme: {
            ...base,
            fontSans: ctx.theme.fontSans || base.fontSans,
            fontMono: ctx.theme.fontMono || base.fontMono,
            ref: {
              ...base.ref,
              inactiveRingCore:
                ctx.theme.background || base.ref.inactiveRingCore,
            },
          },
        }),
      );
      const { width, height } = getSvgSize(svg);
      return { image: { format: "svg", svg, width, height }, diagnostics };
    } catch (e) {
      return {
        image: null,
        diagnostics: [
          ...diagnostics,
          {
            severity: "error",
            message: e instanceof Error ? e.message : String(e),
            line: 1,
            column: 1,
          },
        ],
      };
    }
  }
}
