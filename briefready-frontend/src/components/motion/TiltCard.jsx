import { useRef, useState } from 'react';
import { cx } from '../../utils/helpers';

/**
 * Interactive 3D perspective + subtle crimson spotlight card.
 * Keeps motion controlled (max ~3.5deg tilt) so text stays razor-sharp and readable.
 */
export default function TiltCard({ children, className = '', maxTilt = 3.5, spotlight = true }) {
  const ref = useRef(null);
  const [style, setStyle] = useState({});
  const [spot, setSpot] = useState({ x: 50, y: 50, visible: false });

  function onMove(e) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotateY = (px - 0.5) * maxTilt * 2;
    const rotateX = (0.5 - py) * maxTilt * 2;
    setStyle({
      transform: `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(0)`,
    });
    if (spotlight) {
      setSpot({ x: px * 100, y: py * 100, visible: true });
    }
  }

  function onLeave() {
    setStyle({
      transform: 'perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0)',
    });
    if (spotlight) setSpot((s) => ({ ...s, visible: false }));
  }

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={style}
      className={cx(
        'relative overflow-hidden transition-transform duration-200 ease-out will-change-transform',
        className
      )}
    >
      {spotlight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: spot.visible ? 1 : 0,
            background: `radial-gradient(320px circle at ${spot.x}% ${spot.y}%, rgba(242, 29, 54, 0.13), transparent 65%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
