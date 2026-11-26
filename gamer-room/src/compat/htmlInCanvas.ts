// Copyright 2026, Opera Norway AS
// SPDX-License-Identifier: Apache-2.0

import type { HtmlInCanvasApi } from '../capabilities';

type GL = WebGL2RenderingContext & Record<string, unknown>;
type DrawCanvas = HTMLCanvasElement & {
  getElementImageDefaultSize?: (el: Element) => { width: number; height: number };
  updateElementGeometry?: (el: Element, options: { canvasTransform: DOMMatrixInit }) => void;
};

/**
 * Makes three.js's HTMLTexture upload path work on builds that only expose
 * the newer texElementSubImage2D. three calls texElementImage2D(target,
 * internalFormat, element) when the function's arity is 3.
 */
export function installShim(gl: GL, api: HtmlInCanvasApi): void {
  if (api !== 'texElementSubImage2D') return;
  if (typeof gl.texElementImage2D === 'function') return;

  const sub = gl.texElementSubImage2D as (target: number, level: number, x: number, y: number, el: Element) => void;

  const shim = function (this: GL, target: number, internalFormat: number, element: HTMLElement) {
    // Builds that have it give the image's own size (it can be fractional: round up so the whole image fits).
    const size = (this.canvas as DrawCanvas | undefined)?.getElementImageDefaultSize?.(element);
    const w = Math.max(1, Math.ceil(size?.width ?? element.offsetWidth));
    const h = Math.max(1, Math.ceil(size?.height ?? element.offsetHeight));
    this.texImage2D(target, 0, internalFormat, w, h, 0, this.RGBA, this.UNSIGNED_BYTE, null);
    sub.call(this, target, 0, 0, 0, element);
  };
  Object.defineProperty(shim, 'length', { value: 3 });
  gl.texElementImage2D = shim;
}

/** Sets both the old (layoutsubtree) and new (content=drawable + drawable) attributes. */
export function markDrawable(canvas: HTMLCanvasElement, element: HTMLElement): void {
  if (!canvas.hasAttribute('layoutsubtree')) canvas.setAttribute('layoutsubtree', 'true');
  if (canvas.getAttribute('content') !== 'drawable') canvas.setAttribute('content', 'drawable');
  element.setAttribute('drawable', '');
}

const lastGeometry = new WeakMap<Element, string>();

/**
 * three's InteractionManager lines each element up with its mesh through a CSS matrix3d, which is where older builds
 * hit-test it. Current builds (Chromium 157+, with getElementImageDefaultSize) instead draw a canvas child's CSS
 * transform into its image, and hit-test the canvas transform (in CSS px). There, call this after every
 * InteractionManager update: it moves the matrix into the canvas transform and clears the CSS one.
 */
export function moveTransformToGeometry(canvas: HTMLCanvasElement, element: HTMLElement): void {
  const c = canvas as DrawCanvas;
  if (typeof c.getElementImageDefaultSize !== 'function' || typeof c.updateElementGeometry !== 'function') return;
  const transform = element.style.transform;
  if (!transform) return;
  element.style.transform = '';
  if (lastGeometry.get(element) === transform) return;
  lastGeometry.set(element, transform);
  c.updateElementGeometry(element, { canvasTransform: new DOMMatrix(transform) });
}
