import { useEffect, type RefObject } from 'react';

interface ElasticOverscrollOptions {
  maxStretch?: number;
  resistance?: number;
  stiffness?: number;
  damping?: number;
  enabled?: boolean;
}

function rubberBandDistance(distance: number, coefficient: number, dimension: number): number {
  if (distance <= 0 || dimension <= 0) return 0;
  return (distance * coefficient * dimension) / (dimension + distance * coefficient);
}

/**
 * 60fps iOS-style rubber-band overscroll and damped spring return for React scroll containers.
 */
export function useElasticOverscroll(
  scrollRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  options: ElasticOverscrollOptions = {}
): void {
  const {
    maxStretch = 110,
    resistance = 0.55,
    stiffness = 290,
    damping = 30,
    enabled = true,
  } = options;

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!enabled || !scroller || !content) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    let offset = 0;
    let velocity = 0;
    let rafId: number | null = null;
    let lastFrameTime = 0;
    let wheelIdleTimer: number | null = null;

    let isTouching = false;
    let directionLocked: 'x' | 'y' | null = null;
    let startX = 0;
    let startY = 0;
    let lastTouchY = 0;
    let topAnchorY: number | null = null;
    let bottomAnchorY: number | null = null;

    let lastScrollTop = scroller.scrollTop;
    let lastScrollTime = performance.now();
    let scrollVelocity = 0;

    const applyTransform = (nextOffset: number) => {
      offset = nextOffset;
      if (Math.abs(offset) < 0.05 && velocity === 0) {
        content.style.transform = '';
        content.style.willChange = '';
        offset = 0;
        return;
      }
      content.style.willChange = 'transform';
      content.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0)`;
    };

    const stopSpring = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameTime = 0;
    };

    const startSpring = (initialVelocity = velocity) => {
      stopSpring();
      velocity = initialVelocity;
      if (Math.abs(offset) < 0.2 && Math.abs(velocity) < 1) {
        velocity = 0;
        applyTransform(0);
        return;
      }
      lastFrameTime = performance.now();

      const step = (now: number) => {
        const dt = Math.min((now - lastFrameTime) / 1000, 0.032) || 0.016;
        lastFrameTime = now;

        const springForce = -stiffness * offset;
        const dampingForce = -damping * velocity;
        const acceleration = springForce + dampingForce;

        velocity += acceleration * dt;
        const nextOffset = offset + velocity * dt;

        if (Math.abs(nextOffset) < 0.25 && Math.abs(velocity) < 4) {
          velocity = 0;
          rafId = null;
          lastFrameTime = 0;
          applyTransform(0);
          return;
        }

        applyTransform(nextOffset);
        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input[type="range"], select')) return;

      stopSpring();
      if (wheelIdleTimer !== null) {
        window.clearTimeout(wheelIdleTimer);
        wheelIdleTimer = null;
      }

      isTouching = true;
      directionLocked = null;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      lastTouchY = startY;
      topAnchorY = scroller.scrollTop <= 1 ? startY : null;
      const atBottom =
        scroller.scrollHeight <= scroller.clientHeight + 2 ||
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      bottomAnchorY = atBottom ? startY : null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isTouching || e.touches.length !== 1) return;
      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      const dxTotal = currentX - startX;
      const dyTotal = currentY - startY;

      if (!directionLocked) {
        if (Math.abs(dxTotal) < 5 && Math.abs(dyTotal) < 5) return;
        directionLocked = Math.abs(dxTotal) > Math.abs(dyTotal) ? 'x' : 'y';
      }
      if (directionLocked === 'x') return;

      const atTop = scroller.scrollTop <= 1;
      const atBottom =
        scroller.scrollHeight <= scroller.clientHeight + 2 ||
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      const moveDeltaY = currentY - lastTouchY;
      lastTouchY = currentY;

      if (atTop && (moveDeltaY > 0 || offset > 0)) {
        if (topAnchorY === null) topAnchorY = currentY;
        const rawDown = currentY - topAnchorY;
        if (rawDown > 0) {
          e.preventDefault();
          applyTransform(rubberBandDistance(rawDown, resistance, maxStretch));
          return;
        }
        topAnchorY = null;
        if (offset > 0) applyTransform(0);
      } else if (!atTop && offset > 0) {
        topAnchorY = null;
        applyTransform(0);
      }

      if (atBottom && (moveDeltaY < 0 || offset < 0)) {
        if (bottomAnchorY === null) bottomAnchorY = currentY;
        const rawUp = bottomAnchorY - currentY;
        if (rawUp > 0) {
          e.preventDefault();
          applyTransform(-rubberBandDistance(rawUp, resistance, maxStretch));
          return;
        }
        bottomAnchorY = null;
        if (offset < 0) applyTransform(0);
      } else if (!atBottom && offset < 0) {
        bottomAnchorY = null;
        applyTransform(0);
      }
    };

    const finishTouch = () => {
      if (!isTouching) return;
      isTouching = false;
      directionLocked = null;
      topAnchorY = null;
      bottomAnchorY = null;
      if (Math.abs(offset) > 0) {
        startSpring(0);
      }
    };

    let wheelRawAccum = 0;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;

      const atTop = scroller.scrollTop <= 1;
      const atBottom =
        scroller.scrollHeight <= scroller.clientHeight + 2 ||
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;

      const pushingTop = atTop && e.deltaY < 0;
      const pushingBottom = atBottom && e.deltaY > 0;
      if (!pushingTop && !pushingBottom && Math.abs(offset) < 0.5) return;

      if (pushingTop || (offset > 0 && e.deltaY > 0)) {
        e.preventDefault();
        stopSpring();
        wheelRawAccum = Math.max(0, (wheelRawAccum >= 0 ? wheelRawAccum : 0) - e.deltaY);
        applyTransform(rubberBandDistance(wheelRawAccum, resistance, maxStretch * 0.72));
      } else if (pushingBottom || (offset < 0 && e.deltaY < 0)) {
        e.preventDefault();
        stopSpring();
        wheelRawAccum = Math.max(0, (wheelRawAccum >= 0 ? wheelRawAccum : 0) + e.deltaY);
        applyTransform(-rubberBandDistance(wheelRawAccum, resistance, maxStretch * 0.72));
      }

      if (wheelIdleTimer !== null) window.clearTimeout(wheelIdleTimer);
      wheelIdleTimer = window.setTimeout(() => {
        wheelRawAccum = 0;
        if (Math.abs(offset) > 0) {
          startSpring(0);
        }
      }, 95);
    };

    const handleScroll = () => {
      const now = performance.now();
      const top = scroller.scrollTop;
      const dt = Math.max(4, now - lastScrollTime);
      const dy = top - lastScrollTop;
      if (Math.abs(dy) > 0.5) {
        scrollVelocity = (dy / dt) * 1000;
      }
      lastScrollTop = top;
      lastScrollTime = now;

      if (isTouching) return;

      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      if (maxScroll <= 4) return;

      if (top <= 0 && scrollVelocity < -180 && offset === 0) {
        const impulse = Math.min(340, Math.abs(scrollVelocity) * 0.22);
        scrollVelocity = 0;
        startSpring(impulse);
      } else if (top >= maxScroll - 1 && scrollVelocity > 180 && offset === 0) {
        const impulse = -Math.min(340, Math.abs(scrollVelocity) * 0.22);
        scrollVelocity = 0;
        startSpring(impulse);
      }
    };

    scroller.addEventListener('touchstart', handleTouchStart, { passive: true });
    scroller.addEventListener('touchmove', handleTouchMove, { passive: false });
    scroller.addEventListener('touchend', finishTouch, { passive: true });
    scroller.addEventListener('touchcancel', finishTouch, { passive: true });
    scroller.addEventListener('wheel', handleWheel, { passive: false });
    scroller.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      stopSpring();
      if (wheelIdleTimer !== null) window.clearTimeout(wheelIdleTimer);
      scroller.removeEventListener('touchstart', handleTouchStart);
      scroller.removeEventListener('touchmove', handleTouchMove);
      scroller.removeEventListener('touchend', finishTouch);
      scroller.removeEventListener('touchcancel', finishTouch);
      scroller.removeEventListener('wheel', handleWheel);
      scroller.removeEventListener('scroll', handleScroll);
      content.style.transform = '';
      content.style.willChange = '';
    };
  }, [contentRef, damping, enabled, maxStretch, resistance, scrollRef, stiffness]);
}
