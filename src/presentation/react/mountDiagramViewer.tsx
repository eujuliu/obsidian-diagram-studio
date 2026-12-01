import { createRoot, type Root } from "react-dom/client";
import type { DiagramImage } from "../../domain/model";
import { ViewerPane } from "./ViewerPane";

export interface EmbedViewerState {
  image: DiagramImage | null;
  rendering: boolean;
  renderError: string | null;
  fitKey: string;
}

export interface MountedEmbedViewer {
  update(state: EmbedViewerState): void;
  destroy(): void;
}

export interface MountedEmbedViewerOptions {
  hostClass?: string;
  /** Shows the "open source file" button in the zoom bar when provided. */
  onOpenSource?: () => void;
}

export function mountDiagramViewer(
  container: HTMLElement,
  initial: EmbedViewerState,
  options: MountedEmbedViewerOptions = {},
): MountedEmbedViewer {
  container.empty();
  const host = container.createDiv({
    cls: options.hostClass ?? "dgs-embed-viewer-host",
  });
  const root: Root = createRoot(host);

  const update = (state: EmbedViewerState) => {
    if (state.image) {
      host.style.aspectRatio = `${state.image.width} / ${state.image.height}`;
    } else {
      host.style.aspectRatio = "16 / 9";
    }
    root.render(
      <ViewerPane
        image={state.image}
        rendering={state.rendering}
        renderError={state.renderError}
        fitKey={state.fitKey}
        onOpenSource={options.onOpenSource}
      />,
    );
  };

  update(initial);
  return {
    update,
    destroy() {
      root.unmount();
      host.remove();
    },
  };
}
