import { flatten, parse, resolveNames } from "@xdbml/parse";
import {
  applyUserPositions,
  autoArrange,
  buildDiagram,
  CANVAS_MARGIN,
  defaultTheme,
  darkTheme,
  layoutDeps,
  layoutSupertypeGroups,
  renderToSVG,
  type DiagramModel,
} from "@xdbml/render";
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

function svgFontFamily(value: string, fallback: string): string {
  for (const candidate of value.split(",")) {
    const family = candidate
      .trim()
      .replace(/^(['"])(.*)\1$/u, "$2")
      .trim();
    // @xdbml/render writes the font family directly into a quoted XML
    // attribute. Keep a single safe family so quotes from CSS font stacks
    // cannot make the exported SVG malformed.
    if (family && /^[\p{L}\p{N} _.-]+$/u.test(family)) return family;
  }
  return svgFontFamily(fallback, "sans-serif");
}

/**
 * autoArrange can leave the model's original pre-arrange height on the canvas.
 * Recompute the canvas bounds from the arranged boxes and their path geometry.
 */
function fitCanvas(model: DiagramModel): DiagramModel {
  let right = 0;
  let bottom = 0;
  const point = (x: number, y: number) => {
    if (Number.isFinite(x)) right = Math.max(right, x);
    if (Number.isFinite(y)) bottom = Math.max(bottom, y);
  };
  const rect = (bounds: { x: number; y: number; width: number; height: number }) =>
    point(bounds.x + bounds.width, bounds.y + bounds.height);
  const path = (d: string) => {
    const values = d.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    if (!values) return;
    for (let i = 0; i + 1 < values.length; i += 2) {
      point(Number(values[i]), Number(values[i + 1]));
    }
  };

  for (const container of model.containers) rect(container.bounds);
  for (const entity of model.entities) rect(entity.bounds);
  for (const edge of model.edges) rect(edge.box.bounds);
  for (const note of model.notes ?? []) rect(note.bounds);

  for (const group of layoutSupertypeGroups(model)) {
    point(group.cx + group.r, group.baseY);
    path(group.stem);
    path(group.branches);
    if (group.cross) path(group.cross.d);
    if (group.bar) path(group.bar.d);
    point(group.label.x, group.label.y);
  }
  for (const dep of layoutDeps(model.deps ?? [], model.entities)) {
    for (const curve of dep.curves) path(curve.d);
    for (const trunk of dep.trunks) path(trunk);
    for (const arrow of dep.arrows) path(arrow);
    for (const junction of dep.junctions) point(junction.x, junction.y);
    for (const pill of dep.pills) point(pill.x, pill.y);
    if (dep.label) point(dep.label.x, dep.label.y);
  }

  if (right <= 0 || bottom <= 0) return model;

  return {
    ...model,
    width: Math.max(1, Math.ceil(right + CANVAS_MARGIN)),
    height: Math.max(1, Math.ceil(bottom + CANVAS_MARGIN)),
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
      doc = flatten(parse(source));
    } catch (e) {
      return { image: null, diagnostics: [syntaxDiagnostic(e)] };
    }

    const diagnostics = resolveNames(doc).diagnostics.map(toDiagnostic);

    if (diagnostics.some((d) => d.severity === "error")) {
      return { image: null, diagnostics };
    }

    try {
      const base = ctx.theme.dark ? darkTheme : defaultTheme;

      const baseModel = buildDiagram(doc);
      const arranged = applyUserPositions(
        baseModel,
        autoArrange(baseModel, "relational"),
      );
      const model = fitCanvas(arranged);
      const svg = sanitizeSvg(
        renderToSVG(model, {
          theme: {
            ...base,
            fontSans: svgFontFamily(ctx.theme.fontSans, base.fontSans),
            fontMono: svgFontFamily(ctx.theme.fontMono, base.fontMono),
            ref: {
              ...base.ref,
              inactiveRingCore:
                ctx.theme.background || base.ref.inactiveRingCore,
            },
          },
        }),
      );

      const { width, height } = getSvgSize(svg);

      return {
        image: { format: "svg", svg, width, height },
        diagnostics,
      };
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
