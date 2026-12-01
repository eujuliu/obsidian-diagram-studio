import { useRef } from 'react';
import type { DiagramImage } from '../../domain/model';
import { Icon } from './Icon';
import { usePanZoom } from './usePanZoom';

export function ViewerPane({ image, rendering, renderError, fitKey, onOpenSource }: {
  image: DiagramImage | null;
  rendering: boolean;
  renderError: string | null;
  fitKey: string;
  onOpenSource?: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const { zoom, api } = usePanZoom(
    viewportRef, contentRef,
    image ? { width: image.width, height: image.height } : null,
    fitKey,
  );

  return (
    <div className="dgs-viewer" ref={viewportRef} data-ignore-swipe>
      {rendering && <div className="dgs-progress" />}
      {image ? (
        image.format === 'svg' ? (
          <div key="svg" className="dgs-canvas" ref={contentRef}
            style={{ width: image.width, height: image.height }}
            dangerouslySetInnerHTML={{ __html: image.svg }} />
        ) : (
          <div key="png" className="dgs-canvas" ref={contentRef}
            style={{ width: image.width, height: image.height }}>
            <img src={image.dataUrl} alt="Diagram" draggable={false} />
          </div>
        )
      ) : (
        <div className="dgs-empty">{renderError ?? 'Start typing to see your diagram.'}</div>
      )}
      {image && renderError && <div className="dgs-error-note">{renderError}</div>}
      <div className="dgs-zoombar">
        <button className="clickable-icon" aria-label="Zoom out" title="Zoom out"
          onClick={() => api.zoomBy(1 / 1.25)}>
          <Icon name="zoom-out" />
        </button>
        <button className="dgs-zoom-label" title="Reset to 100%" onClick={() => api.zoomTo(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button className="clickable-icon" aria-label="Zoom in" title="Zoom in"
          onClick={() => api.zoomBy(1.25)}>
          <Icon name="zoom-in" />
        </button>
        <button className="clickable-icon" aria-label="Fit to view" title="Fit to view"
          onClick={() => api.fit()}>
          <Icon name="maximize" />
        </button>
        {onOpenSource && (
          <>
            <span className="dgs-zoombar-sep" aria-hidden="true" />
            <button className="clickable-icon" aria-label="Open source file"
              title="Open source file" onClick={onOpenSource}>
              <Icon name="external-link" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
