import type { RenderContext, RenderOutcome } from './model';

export interface DiagramRenderer {
	render(source: string, ctx: RenderContext): Promise<RenderOutcome>;
}

/** Saves exported binaries into the vault; returns the path written. */
export interface ExportSink {
	saveBinary(baseName: string, extension: string, data: ArrayBuffer): Promise<string>;
}

export type PngRasterizer = (svg: string, width: number, height: number) => Promise<ArrayBuffer>;
