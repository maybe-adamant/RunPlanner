// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RoomMapViewport } from '@planner/ui/room-maps/RoomMapViewport';
import { useAppScale } from '@planner/ui/shell/useAppScale';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 500, 400),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderMap(
  width = 1000,
  height = 800,
  controlsPlacement: 'toolbar' | 'overlay' | 'collapsible-overlay' = 'toolbar',
) {
  render(
    <RoomMapViewport
      asset={{
        gameName: 'H_Combat04',
        imageName: 'H_Combat04',
        src: '/map.webp',
        isPlaceholder: false,
      }}
      controlsPlacement={controlsPlacement}
      title="Combat 04"
    />,
  );
  const image = screen.getByRole('img', { name: 'Map of Combat 04' });
  Object.defineProperties(image, {
    naturalWidth: { value: width },
    naturalHeight: { value: height },
  });
  fireEvent.load(image);
  const scroll = screen.getByRole('region', { name: 'Pan map of Combat 04' });
  const frame = image.parentElement;
  const stage = frame?.parentElement;
  if (stage === null || stage === undefined) throw new Error('Map stage is missing');
  let capturedPointer: number | undefined;
  const capture = vi.spyOn(stage, 'setPointerCapture').mockImplementation((id) => {
    capturedPointer = id;
  });
  vi.spyOn(stage, 'hasPointerCapture').mockImplementation((id) => capturedPointer === id);
  vi.spyOn(stage, 'releasePointerCapture').mockImplementation(() => {
    capturedPointer = undefined;
  });
  if (frame === null) throw new Error('Map image frame is missing');
  return { scroll, stage, image, frame, capture };
}

const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 300, clientY: 260 };

describe('RoomMapViewport', () => {
  it('collapses map controls without resetting zoom or pan', () => {
    const { scroll, image, capture } = renderMap(1000, 800, 'collapsible-overlay');
    expect(scroll.hasAttribute('data-pannable')).toBe(false);
    const toggle = screen.getByRole('button', { name: 'Map controls' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Fit' })).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(scroll.hasAttribute('data-pannable')).toBe(true);
    scroll.scrollLeft = 80;
    scroll.scrollTop = 60;
    fireEvent.click(toggle);
    expect(screen.queryByRole('button', { name: 'Zoom in' })).toBeNull();
    expect(image.parentElement?.style.width).toBe('625px');
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([80, 60]);
    fireEvent.pointerDown(toggle, pointer);
    expect(capture).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('125%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(image.parentElement?.style.width).toBe('500px');
  });
  it('zooms from Fit up to four times, never below Fit', () => {
    renderMap();
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' });
    expect(screen.getByText('100%')).toBeTruthy();
    expect(zoomOut).toHaveProperty('disabled', true);
    const shown: (string | null)[] = [];
    for (let count = 0; count < 7; count++) {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      shown.push(screen.getByRole('status').textContent);
    }
    expect(shown).toEqual(['125%', '150%', '200%', '250%', '300%', '400%', '400%']);
    for (let count = 0; count < 6; count++) fireEvent.click(zoomOut);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(zoomOut).toHaveProperty('disabled', true);
  });

  it.each([0.5, 2])('keeps map dragging aligned at %s app scale', (scale) => {
    const { scroll, stage } = renderMap();
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 500 * scale, 400 * scale),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.pointerDown(stage, pointer);
    fireEvent.pointerMove(stage, { ...pointer, clientX: 250, clientY: 230 });
    expect(scroll.scrollLeft).toBeCloseTo(62.5 + 50 / scale);
    expect(scroll.scrollTop).toBeCloseTo(50 + 30 / scale);
  });
  it('keeps overlaid zoom controls outside the scrolling image and its pan gesture', () => {
    const { scroll, image, capture } = renderMap(1000, 800, 'overlay');
    const zoom = screen.getByRole('button', { name: 'Zoom in' });
    const canvas = zoom.closest('.room-map-canvas');
    expect(canvas).not.toBeNull();
    expect(canvas?.contains(scroll)).toBe(true);
    expect(scroll.contains(zoom)).toBe(false);
    fireEvent.click(zoom);
    expect(screen.getByText('125%')).toBeTruthy();
    fireEvent.pointerDown(zoom, pointer);
    fireEvent.pointerMove(zoom, { ...pointer, clientX: 100 });
    fireEvent.pointerUp(zoom, pointer);
    expect(capture).not.toHaveBeenCalled();
    expect(image.parentElement?.style.width).toBe('625px');
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([0, 0]);
    expect(image.parentElement?.style.width).toBe('500px');
  });

  it('drags the zoomed map using pointer capture while retaining native input paths', () => {
    const { scroll, stage, image, capture } = renderMap();
    expect(image.getAttribute('draggable')).toBe('false');
    fireEvent.pointerDown(stage, pointer);
    expect(capture).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([125, 100]);
    fireEvent.pointerDown(stage, { ...pointer, button: 2 });
    fireEvent.pointerDown(stage, { ...pointer, pointerType: 'touch' });
    expect(capture).not.toHaveBeenCalled();

    fireEvent.pointerDown(stage, pointer);
    expect(capture).toHaveBeenCalledWith(1);
    expect(document.activeElement).toBe(scroll);
    expect(stage.getAttribute('data-panning')).toBe('true');
    fireEvent.pointerMove(stage, { ...pointer, clientX: 250, clientY: 230 });
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([175, 130]);
    fireEvent.pointerMove(stage, { ...pointer, pointerId: 2, clientX: 0, clientY: 0 });
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([175, 130]);

    fireEvent.pointerUp(stage, pointer);
    expect(stage.hasPointerCapture(1)).toBe(false);
    expect(stage.hasAttribute('data-panning')).toBe(false);
    fireEvent.pointerMove(stage, { ...pointer, clientX: 200, clientY: 200 });
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([175, 130]);
  });

  it.each(['cancel', 'lost capture'])('ends a drag on %s', (termination) => {
    const { scroll, stage } = renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.pointerDown(stage, pointer);
    if (termination === 'cancel') {
      fireEvent.pointerCancel(stage, pointer);
    } else {
      stage.releasePointerCapture(1);
      fireEvent.lostPointerCapture(stage, pointer);
    }
    fireEvent.pointerMove(stage, { ...pointer, clientX: 0, clientY: 0 });
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([62.5, 50]);
    expect(stage.hasAttribute('data-panning')).toBe(false);
    fireEvent.pointerDown(stage, pointer);
    expect(stage.hasPointerCapture(1)).toBe(true);
  });

  it('keeps the viewed center when zooming a letterboxed image and resets with Fit', () => {
    const { scroll, stage } = renderMap(1600, 800);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([62.5, 0]);
    // Native scrollbar/trackpad positions are also the origin of the next zoom.
    scroll.scrollLeft = 100;
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(scroll.scrollLeft).toBeCloseTo(170);
    expect(scroll.scrollTop).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(scroll.scrollLeft).toBeCloseTo(310);
    expect(scroll.scrollTop).toBeCloseTo(50);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(scroll.scrollLeft).toBeCloseTo(170);
    expect(scroll.scrollTop).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(screen.getByText('100%')).toBeTruthy();
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([0, 0]);
    expect(stage.hasAttribute('data-pannable')).toBe(false);
  });

  it('opens a frame narrower than the readable size there, centred on its focus', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(180);
    render(
      <RoomMapViewport
        asset={{
          gameName: 'H_Combat04',
          imageName: 'H_Combat04',
          src: '/m.webp',
          isPlaceholder: false,
        }}
        focus={{ left: 75, top: 20 }}
        title="Combat 04"
      />,
    );
    const image = screen.getByRole('img', { name: 'Map of Combat 04' });
    Object.defineProperties(image, {
      naturalWidth: { value: 2560 },
      naturalHeight: { value: 1440 },
    });
    fireEvent.load(image);
    const scroll = screen.getByRole('region', { name: 'Pan map of Combat 04' });
    const frame = image.parentElement!;
    // Fit would be 320 wide; the map shows at its readable 448 instead, at 100%.
    expect([frame.style.width, frame.style.height]).toEqual(['448px', '252px']);
    expect(screen.getByRole('status').textContent).toBe('100%');
    expect(scroll.hasAttribute('data-pannable')).toBe(true);
    // 75% of 448 is 336, centred in 320; 20% of 252 is 50.4, held at the top.
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([128, 0]);

    // Steps stay relative to the readable size, and Fit returns to it on the focus.
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(frame.style.width).toBe('560px');
    scroll.scrollLeft = 0;
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(frame.style.width).toBe('448px');
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([128, 0]);
  });

  it('keeps a frame wider than the readable size at its Fit, whatever its focus', () => {
    render(
      <RoomMapViewport
        asset={{
          gameName: 'H_Combat04',
          imageName: 'H_Combat04',
          src: '/m.webp',
          isPlaceholder: false,
        }}
        focus={{ left: 90, top: 90 }}
        title="Combat 04"
      />,
    );
    const image = screen.getByRole('img', { name: 'Map of Combat 04' });
    Object.defineProperties(image, {
      naturalWidth: { value: 2560 },
      naturalHeight: { value: 1440 },
    });
    fireEvent.load(image);
    const scroll = screen.getByRole('region', { name: 'Pan map of Combat 04' });
    expect(image.parentElement?.style.width).toBe('500px');
    expect(scroll.hasAttribute('data-pannable')).toBe(false);
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([0, 0]);
  });

  it('preserves the center when zooming reveals a scrollbar that changes the fit size', () => {
    const { scroll, frame } = renderMap(600, 800);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([0, 100]);
    Object.defineProperty(scroll, 'clientHeight', {
      configurable: true,
      get: () => (Number.parseFloat(frame.style.width) > 500 ? 385 : 400),
    });

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(frame.style.width).toBe('578px');
    expect(frame.style.height).toBe('770px');
    expect([scroll.scrollLeft, scroll.scrollTop]).toEqual([39, 192.5]);
  });
});

describe('RoomMapViewport zoom shortcuts', () => {
  function AppScale() {
    useAppScale();
    return null;
  }
  const appScale = () => document.documentElement.style.getPropertyValue('--app-scale');

  function renderMaps() {
    const asset = {
      gameName: 'H_Combat04',
      imageName: 'H_Combat04',
      src: '/map.webp',
      isPlaceholder: false,
    };
    render(
      <>
        <AppScale />
        <RoomMapViewport asset={asset} title="Timeline" />
        <RoomMapViewport asset={asset} title="Overview" />
        <input aria-label="Elsewhere" />
      </>,
    );
    return (['Timeline', 'Overview'] as const).map((title) => {
      const image = screen.getByRole('img', { name: `Map of ${title}` });
      Object.defineProperties(image, {
        naturalWidth: { value: 1000 },
        naturalHeight: { value: 800 },
      });
      fireEvent.load(image);
      const viewport = screen.getByRole('region', { name: `${title} map viewport` });
      return {
        viewport,
        scroll: within(viewport).getByRole('region', { name: `Pan map of ${title}` }),
        zoom: () => within(viewport).getByRole('status').textContent,
      };
    });
  }

  it('zooms the hovered map with Ctrl-wheel about the pointer, and the app elsewhere', () => {
    const [timeline, overview] = renderMaps();
    fireEvent.pointerEnter(timeline!.viewport);
    expect(fireEvent.wheel(timeline!.scroll, { deltaY: 100 })).toBe(true);
    expect(
      fireEvent.wheel(timeline!.scroll, {
        ctrlKey: true,
        deltaY: -80,
        clientX: 400,
        clientY: 300,
      }),
    ).toBe(false);
    expect(timeline!.zoom()).toBe('125%');
    expect([timeline!.scroll.scrollLeft, timeline!.scroll.scrollTop]).toEqual([100, 75]);
    expect(overview!.zoom()).toBe('100%');
    expect(appScale()).toBe('1');

    // A trackpad pinch's small deltas add up to one step.
    for (let count = 0; count < 3; count++) {
      expect(fireEvent.wheel(timeline!.scroll, { metaKey: true, deltaY: -20 })).toBe(false);
    }
    expect(timeline!.zoom()).toBe('125%');
    fireEvent.wheel(timeline!.scroll, { metaKey: true, deltaY: -20 });
    expect(timeline!.zoom()).toBe('150%');

    fireEvent.pointerLeave(timeline!.viewport);
    expect(fireEvent.wheel(document.body, { ctrlKey: true, deltaY: -100 })).toBe(false);
    expect(appScale()).toBe('1.1');
    expect(timeline!.zoom()).toBe('150%');
  });

  it('gives the zoom keys to the hovered map, else the focused one, else the app', () => {
    const [timeline, overview] = renderMaps();
    const input = screen.getByRole('textbox', { name: 'Elsewhere' });
    fireEvent.pointerEnter(overview!.viewport);
    for (const key of ['=', '+']) {
      expect(fireEvent.keyDown(document.body, { key, ctrlKey: true })).toBe(false);
    }
    expect(overview!.zoom()).toBe('150%');
    expect(fireEvent.keyDown(document.body, { key: '-', metaKey: true })).toBe(false);
    expect(overview!.zoom()).toBe('125%');
    expect(timeline!.zoom()).toBe('100%');
    expect(appScale()).toBe('1');

    // A hovered map takes the keys before one holding focus.
    timeline!.scroll.focus();
    fireEvent.keyDown(timeline!.scroll, { key: '0', ctrlKey: true });
    expect(overview!.zoom()).toBe('100%');
    fireEvent.pointerLeave(overview!.viewport);
    fireEvent.keyDown(timeline!.scroll, { key: '=', ctrlKey: true });
    expect(timeline!.zoom()).toBe('125%');
    expect(overview!.zoom()).toBe('100%');

    // Typing in a field zooms the app, as anywhere outside a map.
    input.focus();
    expect(fireEvent.keyDown(input, { key: '=', ctrlKey: true })).toBe(false);
    expect(appScale()).toBe('1.1');
    expect(timeline!.zoom()).toBe('125%');
  });

  it('keeps a shortcut at the zoom limit on the map without zooming the app', () => {
    const [timeline] = renderMaps();
    fireEvent.pointerEnter(timeline!.viewport);
    for (let count = 0; count < 6; count++) {
      fireEvent.keyDown(document.body, { key: '=', ctrlKey: true });
    }
    expect(timeline!.zoom()).toBe('400%');
    expect(within(timeline!.viewport).getByRole('button', { name: 'Zoom in' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(fireEvent.keyDown(document.body, { key: '=', ctrlKey: true })).toBe(false);
    expect(fireEvent.wheel(timeline!.scroll, { ctrlKey: true, deltaY: -100 })).toBe(false);
    expect(timeline!.zoom()).toBe('400%');
    expect(appScale()).toBe('1');
  });
});
