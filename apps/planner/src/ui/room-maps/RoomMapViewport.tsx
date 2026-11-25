import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';

import type { RoomMapAsset } from './roomMapAssets';
import { hintProps } from '@planner/ui/controls/hint';
import { useMapZoomShortcuts } from './useMapZoomShortcuts';

/** A map image shows its whole room at 100%, its Fit; zooming only enlarges it. */
const minimumZoom = 100;
const maximumZoom = 400;
const zoomSteps = [minimumZoom, 125, 150, 200, 250, 300, maximumZoom];
/**
 * The map width, in CSS pixels, at which its marks show at their own size: a room map's in a
 * 1440 by 900 window at 100% app zoom. Marks grow and shrink with the map from there.
 */
const markReferenceWidth = 465;
/** Marks are drawn at this share of their reference size against the map as shown. */
const markScaleFactor = 0.6;

export function RoomMapViewport({
  asset,
  legend,
  overlay,
  title,
  toolbarTitle,
  toolbarActions,
  toolbarEnd,
  controlsPlacement = 'toolbar',
  mirrored = false,
  viewportOverlay,
}: {
  readonly asset: RoomMapAsset | undefined;
  /** The map's key, on the line above the map that its folded controls end. */
  readonly legend?: ReactNode;
  /** Drawn in the displayed-image coordinate space, never the scrollport. */
  readonly overlay?: ReactNode;
  readonly title: string;
  readonly toolbarTitle?: string;
  readonly toolbarActions?: ReactNode;
  readonly toolbarEnd?: ReactNode;
  /** `key-line` folds the controls to one button ending the key's line, off the image. */
  readonly controlsPlacement?: 'toolbar' | 'overlay' | 'key-line';
  /** The room is flipped: its image shows mirrored, under an overlay placed for it. */
  readonly mirrored?: boolean;
  /** Fixed beside overlaid controls, outside the image's pan/zoom space. */
  readonly viewportOverlay?: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<
    | {
        readonly pointerId: number;
        readonly x: number;
        readonly y: number;
        readonly left: number;
        readonly top: number;
      }
    | undefined
  >(undefined);
  /** The image point, as fractions of its size, to keep at a viewport offset (else its centre). */
  const zoomCenterRef = useRef<
    | {
        readonly x: number;
        readonly y: number;
        readonly view?: { readonly x: number; readonly y: number };
      }
    | undefined
  >(undefined);
  const [panning, setPanning] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [imageSize, setImageSize] = useState<{ readonly height: number; readonly width: number }>();
  const [viewportSize, setViewportSize] = useState<{
    readonly height: number;
    readonly width: number;
  }>();
  const [zoom, setZoom] = useState(100);
  const [controlsExpanded, setControlsExpanded] = useState(false);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll === null) return;
    const measure = () =>
      setViewportSize({ height: scroll.clientHeight, width: scroll.clientWidth });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroll);
    return () => observer.disconnect();
  }, []);

  const fittedScale =
    imageSize === undefined ||
    viewportSize === undefined ||
    viewportSize.width === 0 ||
    viewportSize.height === 0
      ? undefined
      : Math.min(viewportSize.width / imageSize.width, viewportSize.height / imageSize.height);
  const displayedImageSize =
    fittedScale === undefined || imageSize === undefined
      ? undefined
      : {
          height: (zoom <= 100 ? Math.floor : Math.round)(
            imageSize.height * fittedScale * (zoom / 100),
          ),
          width: (zoom <= 100 ? Math.floor : Math.round)(
            imageSize.width * fittedScale * (zoom / 100),
          ),
        };
  const canPan =
    displayedImageSize !== undefined &&
    viewportSize !== undefined &&
    (displayedImageSize.width > viewportSize.width ||
      displayedImageSize.height > viewportSize.height);

  const changeZoom = (next: number) => {
    const scroll = scrollRef.current;
    zoomCenterRef.current =
      scroll === null || displayedImageSize === undefined
        ? { x: 0.5, y: 0.5 }
        : {
            x:
              (scroll.scrollLeft + Math.min(scroll.clientWidth, displayedImageSize.width) / 2) /
              displayedImageSize.width,
            y:
              (scroll.scrollTop + Math.min(scroll.clientHeight, displayedImageSize.height) / 2) /
              displayedImageSize.height,
          };
    setZoom(next);
  };

  const zoomAt = (next: number, client: { readonly x: number; readonly y: number }) => {
    const scroll = scrollRef.current;
    const frame = scroll?.querySelector('.room-map-image-frame');
    if (scroll === null || frame === null || frame === undefined) {
      changeZoom(next);
      return;
    }
    const image = frame.getBoundingClientRect();
    const port = scroll.getBoundingClientRect();
    if (image.width === 0 || image.height === 0 || scroll.offsetWidth === 0) {
      changeZoom(next);
      return;
    }
    // Pointer coordinates include app scale; scroll offsets are local CSS pixels.
    const scale = port.width / scroll.offsetWidth;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    zoomCenterRef.current = {
      x: clamp((client.x - image.left) / image.width),
      y: clamp((client.y - image.top) / image.height),
      view: { x: (client.x - port.left) / scale, y: (client.y - port.top) / scale },
    };
    setZoom(next);
  };
  const steppedZoom = (direction: 1 | -1) =>
    direction > 0
      ? (zoomSteps.find((step) => step > zoom) ?? maximumZoom)
      : (zoomSteps.findLast((step) => step < zoom) ?? minimumZoom);

  const displayedWidth = displayedImageSize?.width;
  const displayedHeight = displayedImageSize?.height;
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const center = zoomCenterRef.current;
    if (
      scroll === null ||
      center === undefined ||
      displayedWidth === undefined ||
      displayedHeight === undefined
    )
      return;
    // A newly visible scrollbar can change the fit size during this zoom.
    if (viewportSize?.width !== scroll.clientWidth || viewportSize.height !== scroll.clientHeight) {
      setViewportSize({ width: scroll.clientWidth, height: scroll.clientHeight });
      return;
    }
    const view = center.view ?? { x: scroll.clientWidth / 2, y: scroll.clientHeight / 2 };
    scroll.scrollLeft = Math.max(0, center.x * displayedWidth - view.x);
    scroll.scrollTop = Math.max(0, center.y * displayedHeight - view.y);
    zoomCenterRef.current = undefined;
  }, [displayedWidth, displayedHeight, viewportSize]);

  const startPan = (event: PointerEvent<HTMLDivElement>) => {
    const scroll = scrollRef.current;
    if (
      !canPan ||
      scroll === null ||
      event.button !== 0 ||
      event.pointerType === 'touch' ||
      (event.target instanceof Element &&
        event.target.closest('[data-room-map-overlay-control]')) ||
      panRef.current !== undefined
    )
      return;
    event.preventDefault();
    scroll.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    panRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: scroll.scrollLeft,
      top: scroll.scrollTop,
    };
    setPanning(true);
  };

  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    const scroll = scrollRef.current;
    const pan = panRef.current;
    if (scroll === null || pan === undefined || pan.pointerId !== event.pointerId) return;
    // Pointer coordinates include app scale; scroll offsets are local CSS pixels.
    const scale = scroll.getBoundingClientRect().width / scroll.offsetWidth;
    scroll.scrollLeft = pan.left + (pan.x - event.clientX) / scale;
    scroll.scrollTop = pan.top + (pan.y - event.clientY) / scale;
  };

  const endPan = (event: PointerEvent<HTMLDivElement>) => {
    if (panRef.current?.pointerId !== event.pointerId) return;
    panRef.current = undefined;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const fit = () => {
    zoomCenterRef.current = undefined;
    setZoom(100);
    const scroll = scrollRef.current;
    if (scroll === null) return;
    scroll.scrollLeft = 0;
    scroll.scrollTop = 0;
  };

  const zoomSurfaceRef = useMapZoomShortcuts({
    // At a limit the shortcut is still the map's, and does nothing.
    step: (direction) => {
      if (steppedZoom(direction) !== zoom) changeZoom(steppedZoom(direction));
    },
    stepAt: (direction, client) => {
      if (steppedZoom(direction) !== zoom) zoomAt(steppedZoom(direction), client);
    },
    reset: fit,
  });

  if (asset === undefined) {
    return (
      <p className="room-map-load-error" role="status">
        This room does not have a packaged map image.
      </p>
    );
  }

  const controls = (
    <div className="room-map-controls">
      {controlsPlacement === 'key-line' ? (
        <button
          aria-label="Map controls"
          aria-expanded={controlsExpanded}
          className="quiet-action action-compact"
          {...hintProps(controlsExpanded ? 'Hide map controls' : 'Show map controls')}
          onClick={() => setControlsExpanded((expanded) => !expanded)}
          type="button"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="10" cy="10" r="6" />
            <path d="m15 15 6 6" />
          </svg>
        </button>
      ) : null}
      {controlsPlacement !== 'key-line' || controlsExpanded ? (
        <>
          <button className="quiet-action action-compact" onClick={fit} type="button">
            Fit
          </button>
          <button
            aria-label="Zoom out"
            className="quiet-action action-compact"
            disabled={zoom <= minimumZoom}
            onClick={() => changeZoom(steppedZoom(-1))}
            type="button"
          >
            −
          </button>
          <output aria-live="polite" className="room-map-zoom">
            {zoom}%
          </output>
          <button
            aria-label="Zoom in"
            className="quiet-action action-compact"
            disabled={zoom >= maximumZoom}
            onClick={() => changeZoom(steppedZoom(1))}
            type="button"
          >
            +
          </button>
          {toolbarActions}
        </>
      ) : null}
    </div>
  );
  const map = (
    <div
      aria-label={`Pan map of ${title}`}
      className="room-map-scroll"
      data-pannable={canPan || undefined}
      ref={scrollRef}
      role="region"
      tabIndex={0}
    >
      <div
        className="room-map-image-stage"
        data-pannable={canPan || undefined}
        data-panning={panning || undefined}
        onLostPointerCapture={endPan}
        onPointerCancel={endPan}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
      >
        <div
          className="room-map-image-frame"
          {...(displayedImageSize === undefined
            ? {}
            : {
                style: {
                  ...displayedImageSize,
                  '--map-control-scale':
                    (markScaleFactor * displayedImageSize.width) / markReferenceWidth,
                } as CSSProperties,
              })}
        >
          <img
            alt={`Map of ${title}`}
            className="room-map-image"
            data-mirrored={mirrored || undefined}
            draggable={false}
            onError={() => setImageFailed(true)}
            onLoad={(event) => {
              setImageSize({
                height: event.currentTarget.naturalHeight,
                width: event.currentTarget.naturalWidth,
              });
            }}
            src={asset.src}
          />
          {overlay}
        </div>
      </div>
    </div>
  );

  return (
    <section
      aria-label={`${title} map viewport`}
      className="room-map-viewport"
      ref={zoomSurfaceRef}
    >
      {controlsPlacement === 'toolbar' || toolbarTitle !== undefined || toolbarEnd !== undefined ? (
        <header className="room-map-toolbar">
          {toolbarTitle === undefined ? null : <h4>{toolbarTitle}</h4>}
          {controlsPlacement === 'toolbar' ? controls : null}
          {toolbarEnd}
        </header>
      ) : null}
      {controlsPlacement === 'key-line' ? (
        <div className="room-map-key-line">
          {legend}
          {controls}
        </div>
      ) : null}
      {controlsPlacement === 'toolbar' ? (
        map
      ) : (
        <div className="room-map-canvas">
          {controlsPlacement === 'overlay' || viewportOverlay !== undefined ? (
            <div className="room-map-viewport-overlay">
              {controlsPlacement === 'overlay' ? controls : null}
              {viewportOverlay}
            </div>
          ) : null}
          {map}
        </div>
      )}
      {imageFailed ? (
        <p className="room-map-load-error" role="status">
          Unable to load this map image.
        </p>
      ) : null}
    </section>
  );
}
