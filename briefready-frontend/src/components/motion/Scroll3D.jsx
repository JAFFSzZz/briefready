import { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import { cx } from '../../utils/helpers';

const SPRING = { stiffness: 110, damping: 26, mass: 0.5 };

/**
 * Ultra-thin electric-crimson scroll progress laser pinned at top of viewport.
 */
export function ScrollProgressLaser() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 160, damping: 28, restDelta: 0.001 });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="no-print pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-gradient-to-r from-[#A90D22] via-[#F21D36] to-[#FF5266] shadow-[0_0_12px_rgba(242,29,54,0.85)]"
    />
  );
}

/**
 * Scroll-linked 3D perspective unfold wrapper (starts tilted and flattens cleanly on viewport entry).
 */
export function Scroll3DUnfold({ children, className = '', maxTilt = 14 }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 95%', 'center 52%'],
  });

  const smooth = useSpring(scrollYProgress, SPRING);
  const rotateX = useTransform(smooth, [0, 1], [maxTilt, 0]);
  const scale = useTransform(smooth, [0, 1], [0.94, 1]);
  const y = useTransform(smooth, [0, 1], [40, 0]);
  const opacity = useTransform(smooth, [0, 0.35, 1], [0.55, 0.92, 1]);
  const glowOpacity = useTransform(smooth, [0, 0.7, 1], [0.08, 0.45, 0.24]);

  return (
    <div ref={ref} style={{ perspective: '1400px' }} className={cx('relative', className)}>
      <motion.div
        aria-hidden="true"
        style={{ opacity: glowOpacity }}
        className="pointer-events-none absolute -inset-x-6 -bottom-8 h-24 rounded-full bg-[#F21D36]/20 blur-3xl"
      />
      <motion.div
        style={{
          rotateX,
          scale,
          y,
          opacity,
          transformStyle: 'preserve-3d',
          transformOrigin: 'center bottom',
        }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Continuous scroll-driven 3D lift for workspace panels.
 */
export function Scroll3DCard({ children, className = '', tilt = 8, offsetY = 24 }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 96%', 'start 62%'],
  });

  const smooth = useSpring(scrollYProgress, SPRING);
  const rotateX = useTransform(smooth, [0, 1], [tilt, 0]);
  const y = useTransform(smooth, [0, 1], [offsetY, 0]);
  const scale = useTransform(smooth, [0, 1], [0.97, 1]);
  const opacity = useTransform(smooth, [0, 0.4, 1], [0.6, 0.94, 1]);

  return (
    <div ref={ref} style={{ perspective: '1100px' }} className={className}>
      <motion.div
        style={{
          rotateX,
          y,
          scale,
          opacity,
          transformStyle: 'preserve-3d',
          transformOrigin: 'center top',
        }}
        className="h-full will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}
