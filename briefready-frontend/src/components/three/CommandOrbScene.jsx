import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/**
 * Interactive brushed-titanium & crimson optical Scope Sentinel lens:
 * - Hover: subtle lens rotation + cursor-tracked specular light reflection
 * - First click: crimson scan pulse + animated light sweep across lens -> highlights Evidence Verification
 * - Second click (while Evidence stage is highlighted): opens the source evidence in Analysis Workspace
 */
export default function CommandOrbScene({
  active = false,
  evidenceActive = false,
  onScanStart,
  onScanComplete,
  onOpenEvidence,
}) {
  const containerRef = useRef(null);
  const timerRef = useRef(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, rz: 0, sx: 50, sy: 50, hovering: false });
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function handleMove(e) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 10,
      ry: (px - 0.5) * 14,
      rz: (px - 0.5) * 6,
      sx: px * 100,
      sy: py * 100,
      hovering: true,
    });
  }

  function handleLeave() {
    setTilt({ rx: 0, ry: 0, rz: 0, sx: 50, sy: 50, hovering: false });
  }

  function handleActivate() {
    if (scanning) return;
    if (evidenceActive && onOpenEvidence) {
      onOpenEvidence();
      return;
    }
    setScanning(true);
    if (onScanStart) onScanStart();
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setScanning(false);
      if (onScanComplete) onScanComplete();
    }, 820);
  }

  const isPulsing = active || scanning;
  const interactive = Boolean(onScanComplete || onOpenEvidence);

  return (
    <div
      ref={containerRef}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={interactive ? handleActivate : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleActivate();
              }
            }
          : undefined
      }
      aria-label={
        interactive
          ? evidenceActive
            ? 'Scope Sentinel: click to open verified source evidence'
            : 'Scope Sentinel: click to run evidence verification scan'
          : 'Scope Sentinel optical core'
      }
      className={`group relative h-full w-full overflow-hidden bg-[#09090B] select-none focus:outline-none ${
        interactive ? 'cursor-pointer' : ''
      }`}
    >
      {/* Volumetric crimson ambient pulse */}
      <motion.div
        aria-hidden="true"
        animate={{
          opacity: isPulsing ? [0.45, 0.92, 0.45] : tilt.hovering ? 0.34 : [0.16, 0.28, 0.16],
          scale: isPulsing ? [0.94, 1.12, 0.94] : [1, 1.03, 1],
        }}
        transition={{ duration: isPulsing ? 0.85 : 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'radial-gradient(circle at 52% 46%, rgba(242, 29, 54, 0.38), transparent 62%)',
        }}
      />

      {/* Interactive 3D Parallax & Hover-Rotating Optical Lens */}
      <motion.div
        animate={{ y: isPulsing ? [-2, 2, -2] : [-2.5, 2.5, -2.5] }}
        transition={{ duration: isPulsing ? 1.4 : 5.5, repeat: Infinity, ease: 'easeInOut' }}
        className="h-full w-full"
      >
        <img
          src="/assets/sentinel-dashboard.jpg"
          alt="BriefReady 3D Scope Sentinel optical lens"
          draggable={false}
          style={{
            transform: `perspective(800px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg) rotateZ(${tilt.rz.toFixed(2)}deg) scale(${
              scanning ? 1.1 : tilt.hovering ? 1.08 : 1.04
            })`,
            maskImage: 'radial-gradient(ellipse 88% 84% at 50% 48%, black 58%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(ellipse 88% 84% at 50% 48%, black 58%, transparent 100%)',
          }}
          className="h-full w-full object-cover object-center transition-transform duration-300 ease-out will-change-transform"
        />
      </motion.div>

      {/* Crimson scan pulse ring + light sweep across lens during scan */}
      <AnimatePresence>
        {scanning && (
          <>
            <motion.div
              aria-hidden="true"
              initial={{ x: '-120%', opacity: 0 }}
              animate={{ x: '220%', opacity: [0, 0.95, 0.85, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12"
              style={{
                background:
                  'linear-gradient(90deg, transparent, rgba(242, 29, 54, 0.45), rgba(255, 130, 145, 0.65), rgba(242, 29, 54, 0.3), transparent)',
              }}
            />
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.5, opacity: 0.85 }}
              animate={{ scale: 1.55, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
              className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#F21D36] shadow-[0_0_24px_rgba(242,29,54,0.85)]"
            />
          </>
        )}
      </AnimatePresence>

      {/* Cursor-reactive specular reflection across brushed titanium */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: tilt.hovering ? 1 : 0,
          background: `radial-gradient(190px circle at ${tilt.sx}% ${tilt.sy}%, rgba(255, 120, 135, 0.22), rgba(255,255,255,0.06) 38%, transparent 72%)`,
        }}
      />

      {/* Interactive micro-status badge at top-right */}
      {interactive && (
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-10 rounded-full border border-edge/85 bg-[#080809]/80 px-2 py-0.5 text-[10px] font-medium text-muted backdrop-blur-md transition group-hover:border-[#F21D36]/50 group-hover:text-ink">
          {scanning
            ? 'Scanning evidence…'
            : evidenceActive
              ? 'Click to open source →'
              : 'Click to scan evidence'}
        </div>
      )}

      {/* Bottom scrim for footer legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#080809]/95 via-[#080809]/55 to-transparent"
      />
    </div>
  );
}
