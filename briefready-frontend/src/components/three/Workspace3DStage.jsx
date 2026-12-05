import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Float, Lightformer, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import WebGLErrorBoundary, { canUseWebGL, prefersReducedMotion } from './WebGLErrorBoundary';
import { cx } from '../../utils/helpers';

/**
 * Procedural 256x256 anisotropic brushed-titanium bump & roughness texture (generated once on CPU).
 * Gives metallic surfaces authentic directional studio highlights instead of flat plastic shading.
 */
let cachedBrushedTex = null;
function getBrushedMetalTexture() {
  if (typeof document === 'undefined') return null;
  if (cachedBrushedTex) return cachedBrushedTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const shade = 112 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 420; i++) {
    const y = Math.floor(Math.random() * size);
    const x = Math.floor(Math.random() * size);
    const w = 24 + Math.floor(Math.random() * 120);
    const bright = Math.random() > 0.5 ? 165 : 88;
    ctx.fillStyle = `rgba(${bright},${bright},${bright},0.35)`;
    ctx.fillRect(x, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  cachedBrushedTex = tex;
  return tex;
}

/**
 * Procedural concentric machined plinth texture for the studio platform base.
 */
let cachedRadialTex = null;
function getMachinedPlinthTexture() {
  if (typeof document === 'undefined') return null;
  if (cachedRadialTex) return cachedRadialTex;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  ctx.fillStyle = '#141419';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric lathe grooves
  for (let r = 8; r < half; r += 3) {
    const v = 22 + ((r * 7) % 16);
    ctx.strokeStyle = `rgba(${v},${v},${v + 6},0.65)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine radial calibration ticks
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(half + Math.cos(a) * (half * 0.45), half + Math.sin(a) * (half * 0.45));
    ctx.lineTo(half + Math.cos(a) * (half * 0.94), half + Math.sin(a) * (half * 0.94));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedRadialTex = tex;
  return tex;
}

/**
 * Photorealistic GLSL Fresnel Optical Glass Containment Shield Shader for ScopeGuard.
 */
function createFresnelShieldMaterial(hexColor = '#F21D36') {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        vPos = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vPos;
      void main() {
        float ndv = max(dot(vNormal, vViewDir), 0.0);
        float fresnel = pow(1.0 - ndv, 3.1);
        float fineGrid = smoothstep(0.94, 1.0, abs(sin(vPos.y * 18.0))) * 0.14;
        float scanWave = smoothstep(0.88, 1.0, sin(vPos.y * 4.5 - uTime * 2.4));
        float rimSpec = pow(1.0 - ndv, 6.0) * 0.85;
        float alpha = clamp(fresnel * 0.48 + fineGrid * fresnel + scanWave * 0.14 + uPulse * 0.25, 0.0, 0.78);
        vec3 col = mix(uColor, vec3(1.0, 0.78, 0.82), rimSpec * 0.55) * (1.05 + scanWave * 0.5 + uPulse * 0.75);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function useStudioMaterials() {
  return useMemo(() => {
    const brushed = getBrushedMetalTexture();
    const radial = getMachinedPlinthTexture();

    return {
      // Anodized dark obsidian armor (real metallic specular, zero flat wash)
      anodizedDark: new THREE.MeshPhysicalMaterial({
        color: '#14141B',
        metalness: 0.88,
        roughness: 0.24,
        roughnessMap: brushed,
        bumpMap: brushed,
        bumpScale: 0.008,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
      }),
      // Precision brushed gunmetal titanium
      brushedTitanium: new THREE.MeshStandardMaterial({
        color: '#6C6E7E',
        metalness: 0.94,
        roughness: 0.22,
        roughnessMap: brushed,
        bumpMap: brushed,
        bumpScale: 0.01,
      }),
      // Chrome / polished steel highlight rings
      polishedChrome: new THREE.MeshPhysicalMaterial({
        color: '#C8CBD8',
        metalness: 0.98,
        roughness: 0.09,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
      // Dark sapphire optical lens glass (glossy black with realistic specular reflection)
      sapphireLens: new THREE.MeshPhysicalMaterial({
        color: '#07070C',
        metalness: 0.12,
        roughness: 0.04,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        reflectivity: 1,
      }),
      // Machined dark emerald-tinted carbon casing (for Confirmed pods)
      emeraldShell: new THREE.MeshPhysicalMaterial({
        color: '#0E1C17',
        metalness: 0.84,
        roughness: 0.2,
        roughnessMap: brushed,
        bumpMap: brushed,
        bumpScale: 0.007,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
      // Machined dark bronze-obsidian casing (for Unclear prisms)
      amberShell: new THREE.MeshPhysicalMaterial({
        color: '#1E170E',
        metalness: 0.86,
        roughness: 0.2,
        roughnessMap: brushed,
        bumpMap: brushed,
        bumpScale: 0.007,
        clearcoat: 0.95,
        clearcoatRoughness: 0.1,
      }),
      // Machined dark gunmetal socket (for Missing open apertures)
      crimsonShell: new THREE.MeshPhysicalMaterial({
        color: '#1D1215',
        metalness: 0.9,
        roughness: 0.22,
        roughnessMap: brushed,
        bumpMap: brushed,
        bumpScale: 0.008,
        clearcoat: 0.8,
        clearcoatRoughness: 0.12,
      }),
      // Precision recessed LED emissives (used ONLY on thin strips & optical cores!)
      ledEmerald: new THREE.MeshStandardMaterial({
        color: '#25D98A',
        emissive: '#18C97B',
        emissiveIntensity: 2.2,
        roughness: 0.15,
        toneMapped: false,
      }),
      ledAmber: new THREE.MeshStandardMaterial({
        color: '#F4B544',
        emissive: '#E59F24',
        emissiveIntensity: 2.0,
        roughness: 0.15,
        toneMapped: false,
      }),
      ledCrimson: new THREE.MeshStandardMaterial({
        color: '#FF455C',
        emissive: '#F21D36',
        emissiveIntensity: 2.4,
        roughness: 0.15,
        toneMapped: false,
      }),
      // Dark anodized machined studio plinth surface
      plinthSurface: new THREE.MeshPhysicalMaterial({
        color: '#101015',
        map: radial,
        bumpMap: radial,
        bumpScale: 0.006,
        metalness: 0.72,
        roughness: 0.26,
        clearcoat: 0.75,
        clearcoatRoughness: 0.18,
      }),
    };
  }, []);
}

/**
 * Grounded dark anodized hardware plinth with precision chamfered titanium rim.
 * Reflects studio softboxes cleanly and grounds every floating module physically.
 */
function MachinedStudioPlinth({ radius = 2.6, mats }) {
  return (
    <group position={[0, -1.52, 0]}>
      {/* Main circular dark-anodized plinth */}
      <mesh material={mats.plinthSurface} receiveShadow>
        <cylinderGeometry args={[radius, radius * 1.04, 0.12, 72]} />
      </mesh>
      {/* Chamfered brushed-titanium perimeter ring */}
      <mesh position={[0, 0.062, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.brushedTitanium}>
        <torusGeometry args={[radius, 0.016, 16, 96]} />
      </mesh>
      {/* Recessed inner crimson hairline accent */}
      <mesh position={[0, 0.064, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.56, 0.006, 12, 84]} />
        <meshStandardMaterial color="#F21D36" emissive="#F21D36" emissiveIntensity={1.6} transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

/**
 * Photorealistic Central Optical Verifier Core (msg_1 Anchor):
 * Multi-ring machined titanium aperture housing, recessed sapphire lens dome,
 * glowing crimson iris ring, and dual precision gimbal rings.
 */
function CentralOpticalCore({ mats, reducedMotion }) {
  const coreRef = useRef();
  const outerGimbalRef = useRef();
  const innerGimbalRef = useRef();

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = reducedMotion ? 0.15 : 1;
    if (coreRef.current) {
      coreRef.current.rotation.y += dt * 0.25 * speed;
    }
    if (outerGimbalRef.current) {
      outerGimbalRef.current.rotation.z += dt * 0.35 * speed;
      outerGimbalRef.current.rotation.x = 0.95 + Math.sin(state.clock.elapsedTime * 0.6) * 0.12 * speed;
    }
    if (innerGimbalRef.current) {
      innerGimbalRef.current.rotation.y -= dt * 0.45 * speed;
    }
  });

  return (
    <Float speed={reducedMotion ? 0.3 : 1.5} floatIntensity={0.1} rotationIntensity={0.05}>
      <group>
        {/* Main Machined Optical Housing */}
        <group ref={coreRef}>
          {/* Chamfered obsidian core body */}
          <RoundedBox args={[0.72, 0.72, 0.42]} radius={0.14} smoothness={6} material={mats.anodizedDark} />

          {/* Front & back precision machined brushed-titanium lens barrels */}
          {[1, -1].map((dir) => (
            <group key={dir} position={[0, 0, dir * 0.21]} rotation={[dir === 1 ? Math.PI / 2 : -Math.PI / 2, 0, 0]}>
              <mesh material={mats.brushedTitanium}>
                <cylinderGeometry args={[0.29, 0.32, 0.1, 48]} />
              </mesh>
              {/* Polished chrome inner bezel */}
              <mesh position={[0, 0.052, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.polishedChrome}>
                <torusGeometry args={[0.24, 0.012, 16, 48]} />
              </mesh>
              {/* Recessed sapphire glass lens dome */}
              <mesh position={[0, 0.02, 0]} material={mats.sapphireLens}>
                <sphereGeometry args={[0.21, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              </mesh>
              {/* Crimson optical iris aperture ring */}
              <mesh position={[0, 0.048, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.ledCrimson}>
                <torusGeometry args={[0.145, 0.01, 12, 48]} />
              </mesh>
              {/* Tiny inner optical focal glint */}
              <mesh position={[0, 0.03, 0]} material={mats.ledCrimson}>
                <sphereGeometry args={[0.032, 16, 16]} />
              </mesh>
            </group>
          ))}

          {/* Brushed titanium side heat-sink ribs */}
          <RoundedBox args={[0.78, 0.1, 0.28]} radius={0.025} position={[0, 0.22, 0]} material={mats.brushedTitanium} />
          <RoundedBox args={[0.78, 0.1, 0.28]} radius={0.025} position={[0, -0.22, 0]} material={mats.brushedTitanium} />
        </group>

        {/* Dual Precision Metallic Gimbal Rings */}
        <mesh ref={outerGimbalRef} material={mats.brushedTitanium}>
          <torusGeometry args={[0.74, 0.014, 16, 84]} />
        </mesh>
        <mesh ref={innerGimbalRef} rotation={[Math.PI / 2, 0.3, 0]}>
          <torusGeometry args={[0.62, 0.008, 12, 72]} />
          <meshStandardMaterial color="#FF455C" emissive="#F21D36" emissiveIntensity={1.9} transparent opacity={0.75} />
        </mesh>
      </group>
    </Float>
  );
}

/**
 * Curved volumetric fiber-optic link with a glowing travelling light packet
 * connecting a verified requirement pod directly back to the central msg_1 core.
 */
function FiberOpticLink({ targetPos, color, isHighlighted, dimmed, dashed = false, phase = 0, reducedMotion }) {
  const pulseRef = useRef();

  const { curve, tubeGeo } = useMemo(() => {
    const start = new THREE.Vector3(0, 0, 0);
    const end = new THREE.Vector3(targetPos[0], targetPos[1], targetPos[2]);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 0.28;
    const c = new THREE.CatmullRomCurve3([start, mid, end]);
    const geo = new THREE.TubeGeometry(c, 28, 0.009, 8, false);
    return { curve: c, tubeGeo: geo };
  }, [targetPos]);

  const point = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    if (!pulseRef.current) return;
    if (reducedMotion || dimmed) {
      pulseRef.current.visible = false;
      return;
    }
    pulseRef.current.visible = true;
    const speed = dashed ? 0.28 : 0.42;
    const t = (state.clock.elapsedTime * speed + phase) % 1;
    curve.getPointAt(t, point);
    pulseRef.current.position.copy(point);
  });

  return (
    <group>
      <mesh geometry={tubeGeo}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={isHighlighted ? 2.0 : 0.75}
          transparent
          opacity={dimmed ? 0.08 : isHighlighted ? 0.85 : dashed ? 0.28 : 0.42}
        />
      </mesh>
      <mesh ref={pulseRef}>
        <sphereGeometry args={[isHighlighted ? 0.036 : 0.022, 12, 12]} />
        <meshStandardMaterial color="#ffffff" emissive={color} emissiveIntensity={3.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * Realistic Machined Requirement Node Hardware Assemblies:
 *   - Confirmed: Beveled dark-emerald anodized data pod + brushed titanium frame + recessed glowing emerald core
 *   - Unclear: Smoked obsidian-bronze bevel sensor prism + polished chrome ring + amber recessed warning LED
 *   - Missing: Precision gunmetal open hardware socket + razor-thin crimson target ring (unfilled slot)
 */
function HardwareNode({ kind, mats, isSelected, isHovered, dimmed, onOver, onOut, onClick }) {
  const scale = isSelected ? 1.32 : isHovered ? 1.2 : dimmed ? 0.68 : 1;

  return (
    <group scale={scale} onPointerOver={onOver} onPointerOut={onOut} onClick={onClick}>
      {kind === 'confirmed' && (
        <group>
          {/* Dark anodized machined housing */}
          <RoundedBox args={[0.3, 0.24, 0.3]} radius={0.055} smoothness={5} material={mats.emeraldShell} />
          {/* Brushed titanium equatorial collar */}
          <RoundedBox args={[0.32, 0.048, 0.32]} radius={0.015} material={mats.brushedTitanium} />
          {/* Thin precision recessed emerald LED status band */}
          <RoundedBox args={[0.308, 0.02, 0.308]} radius={0.008} position={[0, 0.055, 0]} material={mats.ledEmerald} />
          {/* Top glossy sapphire crystal cap with inner emerald core */}
          <mesh position={[0, 0.125, 0]} material={mats.sapphireLens}>
            <cylinderGeometry args={[0.085, 0.095, 0.025, 24]} />
          </mesh>
          <mesh position={[0, 0.14, 0]} material={mats.ledEmerald}>
            <cylinderGeometry args={[0.045, 0.045, 0.01, 20]} />
          </mesh>
        </group>
      )}

      {kind === 'unclear' && (
        <group>
          {/* Dark bronze-obsidian machined diamond beacon */}
          <mesh material={mats.amberShell}>
            <octahedronGeometry args={[0.2, 0]} />
          </mesh>
          {/* Brushed titanium equatorial bevel frame */}
          <mesh rotation={[Math.PI / 2, 0, Math.PI / 4]} material={mats.brushedTitanium}>
            <torusGeometry args={[0.205, 0.016, 12, 4]} />
          </mesh>
          {/* Recessed amber optical indicator ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.ledAmber}>
            <torusGeometry args={[0.145, 0.012, 12, 32]} />
          </mesh>
          {/* Top focal beacon dot */}
          <mesh position={[0, 0.205, 0]} material={mats.ledAmber}>
            <sphereGeometry args={[0.028, 12, 12]} />
          </mesh>
        </group>
      )}

      {kind === 'missing' && (
        <group rotation={[0.42, 0.25, 0]}>
          {/* Precision machined gunmetal open socket chassis (NOT a flat pink donut!) */}
          <mesh material={mats.crimsonShell}>
            <torusGeometry args={[0.175, 0.036, 20, 48]} />
          </mesh>
          {/* Brushed chrome machined outer chamfer */}
          <mesh position={[0, 0, 0.022]} material={mats.brushedTitanium}>
            <torusGeometry args={[0.175, 0.011, 14, 48]} />
          </mesh>
          {/* Razor-thin recessed crimson laser aperture inner ring */}
          <mesh material={mats.ledCrimson}>
            <torusGeometry args={[0.132, 0.009, 12, 48]} />
          </mesh>
          {/* Four machined alignment notches around the empty socket */}
          {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(a) * 0.175, Math.sin(a) * 0.175, 0]}
              rotation={[0, 0, a]}
              material={mats.polishedChrome}
            >
              <boxGeometry args={[0.045, 0.016, 0.082]} />
            </mesh>
          ))}
        </group>
      )}

      {/* Selection / Hover Precision Halo */}
      {(isSelected || isHovered) && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.18, 0]}>
          <ringGeometry args={[0.25, 0.285, 36]} />
          <meshStandardMaterial
            color={isSelected ? '#FF455C' : '#ffffff'}
            emissive={isSelected ? '#F21D36' : '#ffffff'}
            emissiveIntensity={1.6}
            transparent
            opacity={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
    </group>
  );
}

/**
 * MODE 1: Photorealistic Hardware 3D Scope Constellation
 */
function ConstellationScene({
  requirements = [],
  selectedId = null,
  activeFilter = 'all',
  onHoverNode,
  onSelectNode,
  reducedMotion,
}) {
  const mats = useStudioMaterials();
  const groupRef = useRef();
  const [hoveredId, setHoveredId] = useState(null);

  const nodes = useMemo(() => {
    const confirmed = requirements.filter((r) => r.status === 'confirmed' && r.scope !== 'excluded');
    const unclear = requirements.filter((r) => ['unclear', 'deferred', 'conflict'].includes(r.status));
    const missing = requirements.filter((r) => r.status === 'missing');

    const placeRing = (list, radius, yBase, yWave, kind) =>
      list.map((r, i) => {
        const angle =
          (i / Math.max(1, list.length)) * Math.PI * 2 +
          (kind === 'unclear' ? 0.55 : kind === 'missing' ? 0.25 : 0.15);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const y = yBase + Math.sin(angle * 2 + i) * yWave;
        return {
          req: r,
          kind,
          pos: [x, y, z],
          hasQuote: Boolean(r.evidence?.length),
          phase: (i * 0.23) % 1,
        };
      });

    return [
      ...placeRing(confirmed, 1.52, 0.28, 0.16, 'confirmed'),
      ...placeRing(unclear, 2.1, -0.04, 0.2, 'unclear'),
      ...placeRing(missing, 2.58, -0.36, 0.16, 'missing'),
    ];
  }, [requirements]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = reducedMotion ? 0.12 : 1;
    if (groupRef.current && !hoveredId) {
      groupRef.current.rotation.y += dt * 0.11 * speed;
    }
  });

  return (
    <>
      <group ref={groupRef}>
        <CentralOpticalCore mats={mats} reducedMotion={reducedMotion} />

        {/* Subtle Brushed Metallic Orbital Tracks */}
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.08, 0]} material={mats.brushedTitanium}>
          <torusGeometry args={[1.52, 0.007, 12, 96]} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.1, 0]}>
          <torusGeometry args={[2.1, 0.006, 12, 96]} />
          <meshStandardMaterial color="#8A6E36" metalness={0.85} roughness={0.3} transparent opacity={0.45} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.38, 0]}>
          <torusGeometry args={[2.58, 0.006, 12, 96]} />
          <meshStandardMaterial color="#7C2230" metalness={0.85} roughness={0.3} transparent opacity={0.45} />
        </mesh>

        {/* Machined Requirement Modules + Volumetric Fiber-Optic Evidence Links */}
        {nodes.map(({ req, kind, pos, hasQuote, phase }) => {
          const isSelected = req.id === selectedId;
          const isHovered = req.id === hoveredId;
          const dimmed = activeFilter !== 'all' && activeFilter !== kind;
          const beamColor = isSelected ? '#FF455C' : kind === 'confirmed' ? '#25D98A' : '#F4B544';

          return (
            <group key={req.id}>
              {hasQuote && (
                <FiberOpticLink
                  targetPos={pos}
                  color={beamColor}
                  isHighlighted={isSelected || isHovered}
                  dimmed={dimmed}
                  dashed={kind === 'unclear'}
                  phase={phase}
                  reducedMotion={reducedMotion}
                />
              )}
              <group position={pos}>
                <HardwareNode
                  kind={kind}
                  mats={mats}
                  isSelected={isSelected}
                  isHovered={isHovered}
                  dimmed={dimmed}
                  onOver={(e) => {
                    e.stopPropagation();
                    document.body.style.cursor = 'pointer';
                    setHoveredId(req.id);
                    if (onHoverNode) onHoverNode(req);
                  }}
                  onOut={(e) => {
                    e.stopPropagation();
                    document.body.style.cursor = 'auto';
                    setHoveredId((cur) => (cur === req.id ? null : cur));
                    if (onHoverNode) onHoverNode(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSelectNode) onSelectNode(req);
                  }}
                />
              </group>
            </group>
          );
        })}
      </group>

      <MachinedStudioPlinth radius={2.75} mats={mats} />
    </>
  );
}

/**
 * MODE 2: Photorealistic ScopeGuard Machined Core + Fresnel Optical Dome
 */
function ScopeGuardShieldScene({
  included = [],
  pending = [],
  excluded = [],
  activeFilter = 'all',
  pulseKey = 0,
  shieldHealthy = true,
  onHoverNode,
  onSelectFilter,
  reducedMotion,
}) {
  const mats = useStudioMaterials();
  const rootRef = useRef();
  const guardRingRef = useRef();
  const pulseRef = useRef(0);

  const shieldMat = useMemo(
    () => createFresnelShieldMaterial(shieldHealthy ? '#F21D36' : '#F4B544'),
    [shieldHealthy]
  );

  useEffect(() => {
    if (pulseKey > 0) pulseRef.current = 1.0;
  }, [pulseKey]);

  const includedNodes = useMemo(
    () =>
      included.slice(0, 8).map((item, i) => {
        const angle = (i / Math.max(1, Math.min(included.length, 8))) * Math.PI * 2;
        const r = 0.8 + (i % 2) * 0.16;
        return { item, pos: [Math.cos(angle) * r, ((i % 3) - 1) * 0.28, Math.sin(angle) * r] };
      }),
    [included]
  );

  const pendingNodes = useMemo(
    () =>
      pending.slice(0, 8).map((item, i) => {
        const angle = (i / Math.max(1, Math.min(pending.length, 8))) * Math.PI * 2 + 0.4;
        const r = 2.24;
        return { item, pos: [Math.cos(angle) * r, Math.sin(angle * 2) * 0.38, Math.sin(angle) * r] };
      }),
    [pending]
  );

  const excludedNodes = useMemo(
    () =>
      excluded.slice(0, 8).map((item, i) => {
        const angle = (i / Math.max(1, Math.min(excluded.length, 8))) * Math.PI * 2;
        const r = 1.72;
        return { item, pos: [Math.cos(angle) * r, 0, Math.sin(angle) * r] };
      }),
    [excluded]
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = reducedMotion ? 0.2 : 1;
    shieldMat.uniforms.uTime.value = state.clock.elapsedTime * speed;
    if (pulseRef.current > 0) {
      pulseRef.current = Math.max(0, pulseRef.current - dt * 1.05);
    }
    shieldMat.uniforms.uPulse.value = pulseRef.current;

    if (rootRef.current) {
      rootRef.current.rotation.y += dt * (0.14 + pulseRef.current * 0.7) * speed;
    }
    if (guardRingRef.current) {
      guardRingRef.current.rotation.z -= dt * (0.2 + pulseRef.current * 1.1) * speed;
    }
  });

  return (
    <>
      <group ref={rootRef}>
        <CentralOpticalCore mats={mats} reducedMotion={reducedMotion} />

        {/* Included Scope Pods Protected INSIDE the Optical Containment Dome */}
        {includedNodes.map(({ item, pos }) => (
          <group key={item.id} position={pos} scale={0.72}>
            <HardwareNode
              kind="confirmed"
              mats={mats}
              dimmed={activeFilter !== 'all' && activeFilter !== 'included'}
              onOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
                if (onHoverNode) onHoverNode({ ...item, groupLabel: 'Included inside scope' });
              }}
              onOut={() => {
                document.body.style.cursor = 'auto';
                if (onHoverNode) onHoverNode(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (onSelectFilter) onSelectFilter('included');
              }}
            />
          </group>
        ))}

        {/* Optical Fresnel Containment Dome */}
        <mesh material={shieldMat}>
          <sphereGeometry args={[1.48, 56, 56]} />
        </mesh>

        {/* Brushed Titanium Interlocking Barrier Ring + Excluded Locks */}
        <group ref={guardRingRef} rotation={[0.32, 0.18, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.brushedTitanium}>
            <torusGeometry args={[1.72, 0.026, 20, 96]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.polishedChrome}>
            <torusGeometry args={[1.76, 0.008, 12, 96]} />
          </mesh>
          {excludedNodes.map(({ item, pos }) => (
            <group key={item.id} position={pos} scale={0.85}>
              <HardwareNode
                kind="missing"
                mats={mats}
                dimmed={activeFilter !== 'all' && activeFilter !== 'excluded'}
                onOver={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = 'pointer';
                  if (onHoverNode) onHoverNode({ ...item, groupLabel: 'Explicit exclusion clause' });
                }}
                onOut={() => {
                  document.body.style.cursor = 'auto';
                  if (onHoverNode) onHoverNode(null);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (onSelectFilter) onSelectFilter('excluded');
                }}
              />
            </group>
          ))}
        </group>

        {/* Pending Additions Orbiting Outside the Protective Boundary */}
        {pendingNodes.map(({ item, pos }) => (
          <group key={item.id} position={pos} scale={0.82}>
            <HardwareNode
              kind="unclear"
              mats={mats}
              dimmed={activeFilter !== 'all' && activeFilter !== 'pending'}
              onOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
                if (onHoverNode) onHoverNode({ ...item, groupLabel: 'Pending outside scope' });
              }}
              onOut={() => {
                document.body.style.cursor = 'auto';
                if (onHoverNode) onHoverNode(null);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (onSelectFilter) onSelectFilter('pending');
              }}
            />
          </group>
        ))}
      </group>

      <MachinedStudioPlinth radius={2.45} mats={mats} />
    </>
  );
}

/**
 * MODE 3: Machined Anodized Titanium Executive Brief Slab (Project Brief Studio)
 */
function BriefSlabScene({ sectionStates = [], reducedMotion }) {
  const mats = useStudioMaterials();
  const slabRef = useRef();
  const scanRef = useRef();
  const ringRef = useRef();

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const speed = reducedMotion ? 0.2 : 1;
    if (slabRef.current) {
      slabRef.current.rotation.y = Math.sin(t * 0.55 * speed) * 0.28;
      slabRef.current.position.y = Math.sin(t * 1.4 * speed) * 0.05;
    }
    if (scanRef.current) {
      scanRef.current.position.y = Math.sin(t * 1.9 * speed) * 0.68;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z += dt * 0.22 * speed;
    }
  });

  const bars = sectionStates.length ? sectionStates.slice(0, 8) : [true, true, false, false, true, false];

  return (
    <group>
      <group ref={slabRef}>
        {/* Brushed titanium chassis + glossy recessed sapphire display glass */}
        <RoundedBox args={[1.66, 2.06, 0.09]} radius={0.09} smoothness={5} material={mats.brushedTitanium} />
        <RoundedBox args={[1.56, 1.96, 0.04]} radius={0.07} position={[0, 0, 0.032]} material={mats.sapphireLens} />
        <mesh position={[0, 0.84, 0.056]} material={mats.ledCrimson}>
          <boxGeometry args={[1.34, 0.025, 0.01]} />
        </mesh>
        {bars.map((isConfirmed, idx) => {
          const y = 0.58 - idx * 0.19;
          const width = idx % 2 === 0 ? 1.08 : 0.86;
          return (
            <group key={idx} position={[0, y, 0.058]}>
              <mesh position={[-(1.26 - width) / 2, 0, 0]} material={mats.anodizedDark}>
                <boxGeometry args={[width, 0.062, 0.012]} />
              </mesh>
              <mesh position={[-(1.26 - width) / 2, 0, 0.008]} material={isConfirmed ? mats.ledEmerald : mats.ledAmber}>
                <boxGeometry args={[width * 0.92, 0.018, 0.008]} />
              </mesh>
              <mesh position={[0.58, 0, 0.006]} material={isConfirmed ? mats.ledEmerald : mats.ledAmber}>
                <sphereGeometry args={[0.03, 14, 14]} />
              </mesh>
            </group>
          );
        })}
        <mesh ref={scanRef} position={[0, 0, 0.068]}>
          <boxGeometry args={[1.48, 0.014, 0.01]} />
          <meshStandardMaterial color="#FF5266" emissive="#F21D36" emissiveIntensity={3.2} transparent opacity={0.85} toneMapped={false} />
        </mesh>
      </group>

      <mesh ref={ringRef} rotation={[1.2, 0.25, 0]} position={[0, 0, -0.2]} material={mats.brushedTitanium}>
        <torusGeometry args={[1.52, 0.014, 16, 84]} />
      </mesh>
      <MachinedStudioPlinth radius={1.65} mats={mats} />
    </group>
  );
}

/**
 * MODE 4: Cinematic Auth Optical Sentinel Vault (Login / Register Studio)
 * Reactive machined brushed-titanium & sapphire-glass optical vault that tracks pointer,
 * shifts speed during typing, and unlocks with an emerald bloom upon sign-in / registration.
 */
function AuthVaultScene({ authState = 'idle', reducedMotion }) {
  const mats = useStudioMaterials();
  const rigRef = useRef();
  const ringARef = useRef();
  const ringBRef = useRef();
  const irisMatRef = useRef();
  const shieldMat = useMemo(() => createFresnelShieldMaterial('#F21D36'), []);
  const targetColor = useMemo(() => new THREE.Color('#F21D36'), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const speed = reducedMotion ? 0.18 : 1;
    const unlocked = authState === 'success';
    const busy = authState === 'loading';

    targetColor.set(unlocked ? '#25D98A' : authState === 'error' ? '#FF3B53' : '#F21D36');
    shieldMat.uniforms.uTime.value = t * speed;
    shieldMat.uniforms.uColor.value.lerp(targetColor, 0.1);
    shieldMat.uniforms.uPulse.value = THREE.MathUtils.lerp(
      shieldMat.uniforms.uPulse.value,
      unlocked || busy ? 0.85 : 0.1,
      0.08
    );

    if (irisMatRef.current) {
      irisMatRef.current.color.lerp(targetColor, 0.1);
      irisMatRef.current.emissive.lerp(targetColor, 0.1);
      irisMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        irisMatRef.current.emissiveIntensity,
        unlocked ? 3.2 : busy ? 2.8 : 2.1,
        0.1
      );
    }

    if (rigRef.current) {
      const px = state.pointer.x;
      const py = state.pointer.y;
      rigRef.current.rotation.y = THREE.MathUtils.lerp(
        rigRef.current.rotation.y,
        px * 0.42 * speed + Math.sin(t * 0.45) * 0.12 * speed,
        0.07
      );
      rigRef.current.rotation.x = THREE.MathUtils.lerp(
        rigRef.current.rotation.x,
        -py * 0.24 * speed,
        0.07
      );
    }

    if (ringARef.current) {
      ringARef.current.rotation.z += dt * (unlocked ? 1.6 : busy ? 1.2 : 0.26) * speed;
      ringARef.current.rotation.x = 1.05 + Math.sin(t * 0.5) * 0.08 * speed;
    }
    if (ringBRef.current) {
      ringBRef.current.rotation.z -= dt * (unlocked ? 1.2 : busy ? 0.9 : 0.18) * speed;
      ringBRef.current.rotation.y = 0.65 + Math.cos(t * 0.4) * 0.12 * speed;
    }
  });

  return (
    <>
      <Float speed={reducedMotion ? 0.3 : 1.5} floatIntensity={0.14} rotationIntensity={0.05}>
        <group ref={rigRef} position={[0, 0.12, 0]}>
          {/* Chamfered Anodized Obsidian Chassis */}
          <RoundedBox args={[1.18, 1.18, 0.68]} radius={0.22} smoothness={6} material={mats.anodizedDark} />
          {/* Brushed Titanium Side Reinforcement Ribs */}
          <RoundedBox args={[1.28, 0.16, 0.46]} radius={0.04} position={[0, 0.36, 0]} material={mats.brushedTitanium} />
          <RoundedBox args={[1.28, 0.16, 0.46]} radius={0.04} position={[0, -0.36, 0]} material={mats.brushedTitanium} />

          {/* Recessed Front & Back Optical Lens Assembly */}
          {[1, -1].map((dir) => (
            <group key={dir} position={[0, 0, dir * 0.34]} rotation={[dir === 1 ? Math.PI / 2 : -Math.PI / 2, 0, 0]}>
              <mesh material={mats.brushedTitanium}>
                <cylinderGeometry args={[0.48, 0.52, 0.16, 56]} />
              </mesh>
              <mesh position={[0, 0.082, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.polishedChrome}>
                <torusGeometry args={[0.4, 0.018, 16, 56]} />
              </mesh>
              <mesh position={[0, 0.03, 0]} material={mats.sapphireLens}>
                <sphereGeometry args={[0.35, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              </mesh>
              <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.24, 0.016, 14, 56]} />
                <meshStandardMaterial ref={dir === 1 ? irisMatRef : undefined} color="#FF455C" emissive="#F21D36" emissiveIntensity={2.2} toneMapped={false} />
              </mesh>
              <mesh position={[0, 0.045, 0]} material={authState === 'success' ? mats.ledEmerald : mats.ledCrimson}>
                <sphereGeometry args={[0.055, 16, 16]} />
              </mesh>
            </group>
          ))}

          {/* Precision Brushed Titanium & Chrome Gimbal Rings */}
          <mesh ref={ringARef} material={mats.brushedTitanium}>
            <torusGeometry args={[1.38, 0.024, 20, 96]} />
          </mesh>
          <mesh ref={ringBRef} material={mats.polishedChrome}>
            <torusGeometry args={[1.62, 0.012, 16, 96]} />
          </mesh>

          {/* Subtle Optical Containment Field */}
          <mesh material={shieldMat}>
            <sphereGeometry args={[1.28, 48, 48]} />
          </mesh>
        </group>
      </Float>

      <MachinedStudioPlinth radius={2.2} mats={mats} />
    </>
  );
}

/**
 * High-contrast Studio Softbox Environment (overhead key strip, cool steel edge rim, crimson bounce).
 * Isolated inside its own error boundary so GPU FBO edge cases never break the scene.
 */
function StudioSoftboxEnvironment() {
  return (
    <WebGLErrorBoundary fallback={null}>
      <Environment resolution={256} frames={1}>
        {/* Overhead architectural studio key softbox */}
        <Lightformer form="rect" intensity={3.2} position={[0, 6, 3]} rotation={[Math.PI / 2.6, 0, 0]} scale={[9, 2.6, 1]} color="#F6F8FF" />
        {/* Left crimson rim bounce */}
        <Lightformer form="rect" intensity={3.8} position={[-6, 1.5, 2]} rotation={[0, Math.PI / 2.2, 0]} scale={[4, 6, 1]} color="#F21D36" />
        {/* Right cool titanium specular edge strip */}
        <Lightformer form="rect" intensity={2.6} position={[6, 2, 1.5]} rotation={[0, -Math.PI / 2.2, 0]} scale={[3.5, 6, 1]} color="#D6DEEE" />
        {/* Back horizon crown rim */}
        <Lightformer form="ring" intensity={2.0} position={[0, 2.5, -6]} scale={5} color="#FFFFFF" />
      </Environment>
      <ContactShadows
        position={[0, -1.45, 0]}
        opacity={0.72}
        scale={7.2}
        blur={2.1}
        far={3.8}
        color="#000000"
      />
    </WebGLErrorBoundary>
  );
}

/**
 * Modular, photorealistic PBR 3D Workspace Stage.
 * Modes: 'constellation' | 'scopeguard' | 'brief'
 */
export default function Workspace3DStage({
  mode = 'constellation',
  heightClass = 'h-[300px] sm:h-[340px]',
  requirements = [],
  selectedId = null,
  activeFilter = 'all',
  included = [],
  pending = [],
  excluded = [],
  pulseKey = 0,
  shieldHealthy = true,
  sectionStates = [],
  authState = 'idle',
  hideChrome = false,
  onSelectNode,
  onSelectFilter,
  caption,
}) {
  const [enabled, setEnabled] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [visible, setVisible] = useState(true);
  const [contextKey, setContextKey] = useState(0);
  const [hoveredItem, setHoveredItem] = useState(null);

  useEffect(() => {
    const isSmallMobile = typeof window !== 'undefined' && window.innerWidth < 520;
    setReducedMotion(prefersReducedMotion());
    setEnabled(canUseWebGL() && !isSmallMobile);

    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const cameraZ = mode === 'brief' ? 4.35 : mode === 'auth' ? 5.15 : mode === 'scopeguard' ? 5.8 : 6.1;

  return (
    <div
      className={cx(
        'relative w-full overflow-hidden bg-[#070709]',
        !hideChrome && 'rounded-2xl border border-edge',
        heightClass
      )}
    >
      {/* Subtle studio atmosphere & radial vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 60% at 50% 42%, rgba(242,29,54,0.13), rgba(14,14,18,0.4) 48%, rgba(6,6,8,0.96) 88%)',
        }}
      />

      {!enabled ? (
        <div className="relative flex h-full w-full flex-col items-center justify-center p-6 text-center">
          <img
            src="/assets/sentinel-dashboard.jpg"
            alt="BriefReady 3D Spatial Stage"
            className="h-36 w-56 object-contain opacity-90"
            style={{
              maskImage: 'radial-gradient(ellipse 84% 80% at 50% 50%, black 52%, transparent 96%)',
              WebkitMaskImage: 'radial-gradient(ellipse 84% 80% at 50% 50%, black 52%, transparent 96%)',
            }}
          />
          <p className="mt-2 text-xs text-muted">3D spatial view is active on desktop viewports with WebGL enabled.</p>
        </div>
      ) : (
        <WebGLErrorBoundary
          resetKey={contextKey}
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-muted">
              3D view unavailable in current browser context.
            </div>
          }
        >
          <Canvas
            key={contextKey}
            dpr={[1, 2]}
            frameloop={visible ? 'always' : 'demand'}
            camera={{ position: [0, 1.35, cameraZ], fov: 35 }}
            gl={{
              antialias: true,
              alpha: true,
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.18,
              powerPreference: 'default',
              failIfMajorPerformanceCaveat: false,
            }}
            onCreated={({ gl }) => {
              const canvas = gl.domElement;
              const onLost = (e) => e.preventDefault();
              const onRestored = () => setContextKey((k) => k + 1);
              canvas.addEventListener('webglcontextlost', onLost, false);
              canvas.addEventListener('webglcontextrestored', onRestored, false);
            }}
          >
            <Suspense fallback={null}>
              <fog attach="fog" args={['#070709', 7.5, 16]} />
              <ambientLight intensity={0.28} />
              <hemisphereLight args={['#DCE4F5', '#1C080C', 0.48]} />
              {/* Focused cinema key & rim directional lights */}
              <directionalLight position={[4.5, 7, 5]} intensity={2.2} color="#F7F9FF" />
              <directionalLight position={[-5, 3, -4]} intensity={1.1} color="#B8C4E0" />
              <pointLight position={[-3.4, 1.6, 2.2]} intensity={3.2} color="#F21D36" distance={11} />
              <pointLight position={[3.2, 0.8, 2.6]} intensity={1.4} color="#D8E2FF" distance={10} />

              <StudioSoftboxEnvironment />

              {mode === 'constellation' && (
                <ConstellationScene
                  requirements={requirements}
                  selectedId={selectedId}
                  activeFilter={activeFilter}
                  onHoverNode={setHoveredItem}
                  onSelectNode={onSelectNode}
                  reducedMotion={reducedMotion}
                />
              )}

              {mode === 'scopeguard' && (
                <ScopeGuardShieldScene
                  included={included}
                  pending={pending}
                  excluded={excluded}
                  activeFilter={activeFilter}
                  pulseKey={pulseKey}
                  shieldHealthy={shieldHealthy}
                  onHoverNode={setHoveredItem}
                  onSelectFilter={onSelectFilter}
                  reducedMotion={reducedMotion}
                />
              )}

              {mode === 'brief' && (
                <BriefSlabScene sectionStates={sectionStates} reducedMotion={reducedMotion} />
              )}

              {mode === 'auth' && (
                <AuthVaultScene authState={authState} reducedMotion={reducedMotion} />
              )}

              <OrbitControls
                enableZoom={false}
                enablePan={false}
                enableDamping
                dampingFactor={0.07}
                minPolarAngle={Math.PI * 0.2}
                maxPolarAngle={Math.PI * 0.6}
              />
            </Suspense>
          </Canvas>
        </WebGLErrorBoundary>
      )}

      {/* Raycast Hover HUD Pill */}
      {hoveredItem && (
        <div className="pointer-events-none absolute left-4 top-3.5 z-10 max-w-xs rounded-xl border border-[#F21D36]/45 bg-[#0A0A0D]/90 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span
              className={cx(
                'h-2 w-2 shrink-0 rounded-full',
                hoveredItem.status === 'confirmed' && hoveredItem.scope !== 'excluded'
                  ? 'bg-[#25D98A]'
                  : hoveredItem.scope === 'excluded' || hoveredItem.status === 'missing'
                    ? 'bg-[#F21D36]'
                    : 'bg-[#F4B544]'
              )}
            />
            <span className="truncate font-semibold text-ink">{hoveredItem.name}</span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted">
            {hoveredItem.groupLabel ||
              (hoveredItem.status === 'confirmed'
                ? 'Confirmed · Click to inspect quote'
                : hoveredItem.status === 'missing'
                  ? 'Missing gap · No source quote yet'
                  : 'Unclear · Click to locate in source')}
          </p>
        </div>
      )}

      {/* Bottom Stage Legend */}
      {!hideChrome && (
        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 z-10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="inline-flex items-center gap-3 rounded-full border border-edge/85 bg-[#080809]/85 px-3 py-1 text-muted backdrop-blur-md">
          {mode === 'brief' ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[#25D98A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#25D98A]" />
                Confirmed section
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#F4B544]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F4B544]" />
                To be confirmed
              </span>
            </>
          ) : mode === 'scopeguard' ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[#25D98A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#25D98A]" />
                Inside dome: Included
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#F4B544]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F4B544]" />
                Outside: Pending
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FF6678]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36]" />
                Barrier: Excluded
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-[#25D98A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#25D98A]" />
                Confirmed pod
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#F4B544]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F4B544]" />
                Unclear beacon
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#FF6678]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F21D36]" />
                Open gap socket
              </span>
            </>
          )}
        </div>
        <span className="hidden rounded-full border border-edge/85 bg-[#080809]/85 px-2.5 py-1 text-muted backdrop-blur-md sm:inline">
          {caption || 'Drag to orbit · Click any module to inspect'}
        </span>
      </div>
      )}
    </div>
  );
}
