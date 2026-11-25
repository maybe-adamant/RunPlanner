import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';

import type { RoomMapAsset } from './roomMapAssets';
import { hintProps } from '@planner/ui/controls/hint';
import { useMapZoomShortcuts } from './useMapZoomShortcuts';

/**
 * The least size a map shows at, in CSS pixels: the image fits this box at the least. Marks
 * keep their size, so a map shown smaller would crowd them. It sits just under a map's Fit
 * beside its controls in a 1440px window, so only a narrower panel enlarges a map past Fit.
 */
const readableSize = { width: 448, height: 252 } as const;
/**
 * 100% is the map at its Fit, or at the readable size where Fit is smaller; zooming only
 * enlarges it.
 */
const minimumZoom = 100;
const maximumZoom = 400;
const zoomSteps = [minimumZoom, 125, 150, 200, 250, 300, maximumZoom];

export function RoomMapViewport({
  asset,
  overlay,
  title,
  toolbarTitle,
  toolbarActions,
  toolbarEnd,
  controlsPlacement = 'toolbar',
  mirrored = false,
  focus,
  viewportOverlay,
}: {
  readonly asset: RoomMapAsset | undefined;
  /** Drawn in the displayed-image coordinate space, never the scrollport. */
  readonly overlay?: ReactNode;
  readonly title: string;
  readonly toolbarTitle?: string;
  readonly toolbarActions?: ReactNode;
  readonly toolbarEnd?: ReactNode;
  readonly controlsPlacement?: 'toolbar' | 'overlay' | 'collapsible-overlay';
  /** The room is flipped: its image shows mirrored, under an overlay placed for it. */
  readonly mirrored?: boolean;
  /** Fixed beside overlaid controls, outside the image's pan/zoom space. */
  readonly viewportOverlay?: ReactNode;
  /**
   * Where the map opens centred, in percent of the image, when it shows larger than its
   * frame; absent, its middle.
   */
  readonly focus?: { readonly left: number; readonly top: number } | undefined;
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
  /** Bumped to re-apply a centre when the displayed size does not change. */
  const [recentred, setRecentred] = useState(0);
  const openedRef = useRef(false);
  const shownSizeRef = useRef<{ readonly height: number; readonly width: number }>(undefined);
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
  const baseScale =
    fittedScale === undefined || imageSize === undefined
      ? undefined
      : Math.max(
          fittedScale,
          Math.min(readableSize.width / imageSize.width, readableSize.height / imageSize.height),
        );
  // At Fit the size rounds down, so the image never overflows its frame.
  const size = zoom <= 100 && baseScale === fittedScale ? Math.floor : Math.round;
  const displayedImageSize =
    baseScale === undefined || imageSize === undefined
      ? undefined
      : {
          height: size(imageSize.height * baseScale * (zoom / 100)),
          width: size(imageSize.width * baseScale * (zoom / 100)),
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
  const openingX = focus === undefined ? 0.5 : focus.left / 100;
  const openingY = focus === undefined ? 0.5 : focus.top / 100;
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (scroll === null || displayedWidth === undefined || displayedHeight === undefined) return;
    const shown = shownSizeRef.current;
    // The map opens on its focus; a resized frame keeps the point it was centred on.
    if (zoomCenterRef.current === undefined && !openedRef.current) {
      zoomCenterRef.current = { x: openingX, y: openingY };
    } else if (
      zoomCenterRef.current === undefined &&
      shown !== undefined &&
      (shown.width !== displayedWidth || shown.height !== displayedHeight)
    ) {
      zoomCenterRef.current = {
        x: (scroll.scrollLeft + Math.min(scroll.clientWidth, shown.width) / 2) / shown.width,
        y: (scroll.scrollTop + Math.min(scroll.clientHeight, shown.height) / 2) / shown.height,
      };
    }
    openedRef.current = true;
    shownSizeRef.current = { width: displayedWidth, height: displayedHeight };
    const center = zoomCenterRef.current;
    if (center === undefined) return;
    // A newly visible scrollbar can change the fit size during this zoom.
    if (viewportSize?.width !== scroll.clientWidth || viewportSize.height !== scroll.clientHeight) {
      setViewportSize({ width: scroll.clientWidth, height: scroll.clientHeight });
      return;
    }
    const view = center.view ?? { x: scroll.clientWidth / 2, y: scroll.clientHeight / 2 };
    const within = (value: number, room: number) => Math.max(0, Math.min(room, value));
    scroll.scrollLeft = within(
      center.x * displayedWidth - view.x,
      displayedWidth - scroll.clientWidth,
    );
    scroll.scrollTop = within(
      center.y * displayedHeight - view.y,
      displayedHeight - scroll.clientHeight,
    );
    zoomCenterRef.current = undefined;
    // The focus is read when the map opens or resets; a later one leaves the view alone.
  }, [displayedWidth, displayedHeight, viewportSize, recentred, openingX, openingY]);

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

  /** Back to 100%, centred where the map opens. */
  const fit = () => {
    zoomCenterRef.current = { x: openingX, y: openingY };
    setZoom(100);
    setRecentred((count) => count + 1);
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
      {controlsPlacement === 'collapsible-overlay' ? (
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
      {controlsPlacement !== 'collapsible-overlay' || controlsExpanded ? (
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
          {...(displayedImageSize === undefined ? {} : { style: displayedImageSize })}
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
      {controlsPlacement !== 'toolbar' ? (
        <div className="room-map-canvas">
          <div className="room-map-viewport-overlay">
            {controls}
            {viewportOverlay}
          </div>
          {map}
        </div>
      ) : (
        map
      )}
      {imageFailed ? (
        <p className="room-map-load-error" role="status">
          Unable to load this map image.
        </p>
      ) : null}
    </section>
  );
}
