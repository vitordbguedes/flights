import type { RefObject } from "preact";
import { useEffect, useState } from "preact/hooks";

/** Largura real do elemento, para o SVG ser desenhado em pixels e o texto não esticar. */
export function useWidth(ref: RefObject<HTMLElement | null>, initial: number): number {
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return width;
}

/** Segue o ponteiro do toque até soltar, no máximo uma vez por quadro. */
export function followPointer(
  event: PointerEvent & { currentTarget: HTMLElement | SVGElement },
  move: (event: PointerEvent) => void,
): void {
  const element = event.currentTarget;
  element.setPointerCapture(event.pointerId);
  let frame = 0;
  const onMove = (next: PointerEvent) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      move(next);
    });
  };
  const onEnd = () => {
    element.removeEventListener("pointermove", onMove as EventListener);
    element.removeEventListener("pointerup", onEnd);
    element.removeEventListener("pointercancel", onEnd);
  };
  element.addEventListener("pointermove", onMove as EventListener);
  element.addEventListener("pointerup", onEnd);
  element.addEventListener("pointercancel", onEnd);
  move(event);
}
