import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Environment, Float, Lightformer, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import WebGLErrorBoundary, { canUseWebGL, prefersReducedMotion } from './WebGLErrorBoundary';

// Smooth bell curve peaking at `center` with half-width `width` (fully reversible on scroll up)
function sceneWeight(p, center, width = 0.22) {
  const d = Math.abs(p - center);
  if (d >= width) return 0;
  const x = 1 - d / width;
  return x * x * (3 - 2 * x);
}

/**
 * Subtle ambient depth dust orbiting tightly inside the studio stage (never clutters page text).
 */
function StageParticles({ count = 90, scrollRef, reducedMotion }) {
  const ref = useRef();
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 1.9 + Math.random() * 2.2;
      const theta = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 3.4;
      arr[i * 3] = Math.cos(theta) * r;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = Math.sin(theta) * r - 0.9;
    }
    return arr;
  }, [count]);

  useFrame((state, delta) => {
    if (!ref.current) return;
    const p = scrollRef?.current?.progress ?? 0;
    const speed = reducedMotion ? 0.2 : 1;
    ref.current.rotation.y = p * 1.1 + state.clock.elapsedTime * 0.04 * speed;
    ref.current.rotation.x += Math.min(delta, 0.05) * 0.008 * speed;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#FF5266"
        size={0.038}
        sizeAttenuation
        transparent
        opacity={0.55}
        depthWrite={false}
      />
    </points>
  );
}

/**
 * Grounded dark-studio radial pedestal ring directly under the hovering Scope Sentinel.
 * Replaces floating full-screen dot carpets so the robot visibly sits in physical space.
 */
function StudioPedestal({ scrollRef, reducedMotion }) {
  const outerRef = useRef();
  const innerRef = useRef();

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const p = scrollRef?.current?.progress ?? 0;
    const speed = reducedMotion ? 0.15 : 1;
    if (outerRef.current) {
      outerRef.current.rotation.z += dt * 0.12 * speed;
    }
    if (innerRef.current) {
      innerRef.current.rotation.z -= dt * 0.2 * speed;
      const s = 1 + Math.sin(state.clock.elapsedTime * 1.4) * 0.025 * speed + sceneWeight(p, 0.8, 0.22) * 0.12;
      innerRef.current.scale.setScalar(s);
    }
  });

  return (
    <group position={[0, -1.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh ref={outerRef}>
        <ringGeometry args={[1.28, 1.31, 72]} />
        <meshBasicMaterial color="#F21D36" transparent opacity={0.28} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={innerRef}>
        <ringGeometry args={[0.82, 0.84, 64]} />
        <meshBasicMaterial color="#FF6678" transparent opacity={0.18} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, -0.01]}>
        <circleGeometry args={[1.3, 64]} />
        <meshBasicMaterial color="#18070A" transparent opacity={0.42} />
      </mesh>
    </group>
  );
}

/**
 * Centered Six-Scene Scope Sentinel World designed specifically for the pinned right-hand studio stage.
 * Fits cleanly within the stage frustum (zero clipped rings, zero text overlap) and smoothly reverses on scroll up:
 *   Scene 01 (0.00) — The Beginning: Scope Sentinel centered, tracking cursor, scanning holographic brief
 *   Scene 02 (0.20) — Client Request: Floating frosted glass client request document glides into view & scans
 *   Scene 03 (0.40) — Intelligence: 7 connected workflow nodes orbit cleanly around the Sentinel
 *   Scene 04 (0.60) — Verification: Confirmed (emerald), Unclear (amber), Missing (crimson) separate into 3 clusters
 *   Scene 05 (0.80) — ScopeGuard: Interlocking crimson-titanium protective shield locks around agreed scope
 *   Scene 06 (1.00) — Verified Brief: Polished final verified project brief assembles cleanly in front
 */
function PinnedSixSceneSentinel({ scrollRef, pointerRef, reducedMotion }) {
  const rigRef = useRef();
  const headRef = useRef();
  const torsoRef = useRef();
  const coreRef = useRef();
  const docRef = useRef();
  const scanRef = useRef();
  const ring1Ref = useRef();
  const ring2Ref = useRef();
  const leftEyeRef = useRef();
  const rightEyeRef = useRef();
  const stageLightRef = useRef();

  const requestDocRef = useRef();
  const requestScanRef = useRef();
  const workflowArcRef = useRef();
  const confirmedGroupRef = useRef();
  const unclearGroupRef = useRef();
  const missingGroupRef = useRef();
  const shieldRef = useRef();
  const verifiedBriefRef = useRef();

  const pulseTimer = useRef(0);

  useEffect(() => {
    const onPulse = () => {
      pulseTimer.current = 1.0;
    };
    window.addEventListener('briefready-sentinel-scan', onPulse);
    return () => window.removeEventListener('briefready-sentinel-scan', onPulse);
  }, []);

  const obsidianMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#191923',
        metalness: 0.78,
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
    []
  );

  const titaniumMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#545466',
        metalness: 0.88,
        roughness: 0.2,
      }),
    []
  );

  const visorMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#060609',
        metalness: 0.18,
        roughness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
      }),
    []
  );

  const crimsonGlow = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#FF5266',
        emissive: '#F21D36',
        emissiveIntensity: 2.35,
        roughness: 0.18,
      }),
    []
  );

  const emeraldGlow = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#25D98A',
        emissive: '#25D98A',
        emissiveIntensity: 1.8,
        roughness: 0.16,
      }),
    []
  );

  const amberGlow = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#F4B544',
        emissive: '#F4B544',
        emissiveIntensity: 1.7,
        roughness: 0.18,
      }),
    []
  );

  const silverInkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#DCDCEA',
        emissive: '#B8B8CE',
        emissiveIntensity: 0.45,
        roughness: 0.25,
      }),
    []
  );

  // Compact radii that never clip on 1366x768 laptop right-half stages
  const workflowNodes = useMemo(() => {
    const colors = [silverInkMat, emeraldGlow, amberGlow, crimsonGlow, crimsonGlow, emeraldGlow, crimsonGlow];
    return colors.map((mat, i) => {
      const angle = -Math.PI * 0.65 + (i / 6) * Math.PI * 1.3;
      const radius = 1.66;
      return {
        pos: [Math.sin(angle) * radius, Math.cos(angle) * 0.52 + 0.18, Math.cos(angle) * 0.82 - 0.05],
        mat,
      };
    });
  }, [silverInkMat, emeraldGlow, amberGlow, crimsonGlow]);

  const confirmedCoords = useMemo(
    () => [
      [-1.42, 0.82, 0.48],
      [-1.18, 0.48, 0.66],
      [-1.56, 0.36, 0.3],
    ],
    []
  );

  const unclearCoords = useMemo(
    () => [
      [1.36, 0.82, 0.54],
      [1.56, 0.4, 0.38],
      [1.16, 0.46, 0.72],
    ],
    []
  );

  const missingCoords = useMemo(
    () => [
      [-0.68, -1.16, 0.68],
      [0.0, -1.32, 0.82],
      [0.68, -1.16, 0.68],
    ],
    []
  );

  const lookTarget = useMemo(() => new THREE.Vector3(0, 0.06, 0), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const px = pointerRef?.current?.x ?? state.pointer.x;
    const py = pointerRef?.current?.y ?? state.pointer.y;

    const rawProgress = scrollRef?.current?.progress ?? 0;
    if (scrollRef?.current) {
      scrollRef.current.smooth = THREE.MathUtils.lerp(
        scrollRef.current.smooth,
        rawProgress,
        Math.min(1, dt * 6.5)
      );
    }
    const p = scrollRef?.current?.smooth ?? rawProgress;

    if (pulseTimer.current > 0) {
      pulseTimer.current = Math.max(0, pulseTimer.current - dt * 1.1);
    }
    const pulse = pulseTimer.current;
    const motionMult = reducedMotion ? 0.25 : 1;

    // 1. Calm, rock-steady camera centered on the studio stage (subtle cursor depth parallax only)
    const targetCamX = px * 0.18 * motionMult;
    const targetCamY = 0.18 + py * 0.12 * motionMult;
    const targetCamZ = 6.55 + Math.sin(p * Math.PI) * 0.22;

    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetCamX, 0.08);
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetCamY, 0.08);
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, 0.08);
    state.camera.lookAt(lookTarget);

    // 2. Reversible weights for Scenes 02..06
    const wRequest = sceneWeight(p, 0.2, 0.2);
    const wIntel = sceneWeight(p, 0.4, 0.2);
    const wVerify = sceneWeight(p, 0.6, 0.2);
    const wGuard = sceneWeight(p, 0.8, 0.22);
    const wBrief = Math.max(0, (p - 0.82) / 0.18);

    crimsonGlow.emissiveIntensity = THREE.MathUtils.lerp(
      crimsonGlow.emissiveIntensity,
      2.35 + pulse * 1.9 + wGuard * 0.55,
      0.12
    );

    // 3. Subtle expressive robot choreography centered inside the stage
    if (rigRef.current) {
      const targetX = wRequest * -0.42;
      const targetY = 0.04 + wBrief * 0.22;
      const targetRotY =
        -0.16 +
        wRequest * 0.44 -
        wIntel * 0.2 +
        wVerify * 0.22 -
        wGuard * 0.18 +
        px * 0.3 * motionMult +
        Math.sin(pulse * Math.PI) * 0.45;
      const targetRotX = -py * 0.12 * motionMult;
      const targetScale = 0.96 - wBrief * 0.06;

      rigRef.current.position.x = THREE.MathUtils.lerp(rigRef.current.position.x, targetX, 0.08);
      rigRef.current.position.y = THREE.MathUtils.lerp(rigRef.current.position.y, targetY, 0.08);
      rigRef.current.rotation.y = THREE.MathUtils.lerp(rigRef.current.rotation.y, targetRotY, 0.08);
      rigRef.current.rotation.x = THREE.MathUtils.lerp(rigRef.current.rotation.x, targetRotX, 0.08);
      rigRef.current.scale.setScalar(THREE.MathUtils.lerp(rigRef.current.scale.x, targetScale, 0.08));
    }

    if (headRef.current) {
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, px * 0.42 * motionMult, 0.1);
      headRef.current.rotation.x = THREE.MathUtils.lerp(
        headRef.current.rotation.x,
        -py * 0.24 * motionMult + Math.sin(pulse * Math.PI * 2) * 0.14,
        0.1
      );
      headRef.current.rotation.z = Math.sin(t * 0.7) * 0.035 * motionMult;
    }

    if (torsoRef.current) {
      const breath = 1 + Math.sin(t * 1.8) * 0.014 * motionMult;
      torsoRef.current.scale.set(breath, 1, breath);
    }

    if (coreRef.current) {
      coreRef.current.rotation.y += dt * (1.2 + pulse * 5 + wIntel * 1.8) * motionMult;
    }

    const isBlink = !reducedMotion && pulse === 0 && Math.sin(t * 0.92) > 0.986;
    if (leftEyeRef.current && rightEyeRef.current) {
      const sy = isBlink ? 0.16 : pulse > 0 ? 1.12 : 1;
      leftEyeRef.current.scale.y = THREE.MathUtils.lerp(leftEyeRef.current.scale.y, sy, 0.3);
      rightEyeRef.current.scale.y = THREE.MathUtils.lerp(rightEyeRef.current.scale.y, sy, 0.3);
    }

    // Chest brief fades seamlessly into the Scene 06 executive brief
    if (docRef.current) {
      const baseScale = Math.max(0.01, 1 - wBrief * 0.88);
      docRef.current.visible = baseScale > 0.05;
      docRef.current.position.y = -0.34 + Math.sin(t * 2.0) * 0.035 * motionMult;
      docRef.current.scale.setScalar(THREE.MathUtils.lerp(docRef.current.scale.x, baseScale, 0.1));
    }

    if (scanRef.current) {
      const scanSpeed = pulse > 0 ? 9 : (2.1 + wRequest * 3.5) * motionMult;
      scanRef.current.position.y = Math.sin(t * scanSpeed) * 0.35;
    }

    // Scene 02: Floating Client Request Document glides smoothly beside Sentinel
    if (requestDocRef.current) {
      requestDocRef.current.visible = wRequest > 0.02;
      requestDocRef.current.scale.setScalar(Math.max(0.001, wRequest * 0.92));
      requestDocRef.current.position.x = THREE.MathUtils.lerp(1.9, 1.18, wRequest);
      requestDocRef.current.position.y = 0.22 + Math.sin(t * 1.6) * 0.05 * motionMult;
      requestDocRef.current.rotation.y = -0.4 + Math.sin(t * 0.8) * 0.05 * motionMult;
    }
    if (requestScanRef.current && wRequest > 0.02) {
      requestScanRef.current.position.y = Math.sin(t * 2.8 * motionMult) * 0.42;
    }

    // Scene 03: 7 Connected Intelligence Workflow Nodes orbiting cleanly inside frame
    if (workflowArcRef.current) {
      workflowArcRef.current.visible = wIntel > 0.02;
      workflowArcRef.current.scale.setScalar(Math.max(0.001, 0.35 + wIntel * 0.65));
      workflowArcRef.current.rotation.y = Math.sin(t * 0.55) * 0.2 * motionMult + (p - 0.4) * 1.6;
    }

    // Scene 04: Three distinct Verification Clusters
    if (confirmedGroupRef.current) {
      confirmedGroupRef.current.visible = wVerify > 0.02;
      confirmedGroupRef.current.scale.setScalar(Math.max(0.001, wVerify));
      confirmedGroupRef.current.position.y = Math.sin(t * 1.5) * 0.045 * motionMult;
    }
    if (unclearGroupRef.current) {
      unclearGroupRef.current.visible = wVerify > 0.02;
      unclearGroupRef.current.scale.setScalar(Math.max(0.001, wVerify));
      unclearGroupRef.current.position.y = Math.cos(t * 1.7) * 0.045 * motionMult;
    }
    if (missingGroupRef.current) {
      missingGroupRef.current.visible = wVerify > 0.02;
      missingGroupRef.current.scale.setScalar(Math.max(0.001, wVerify));
      missingGroupRef.current.rotation.y = t * 0.35 * motionMult;
    }

    // Scene 05: ScopeGuard protective boundary
    if (shieldRef.current) {
      shieldRef.current.visible = wGuard > 0.02;
      shieldRef.current.scale.setScalar(0.55 + wGuard * 0.45);
      shieldRef.current.rotation.y = t * 0.35 * motionMult;
      shieldRef.current.rotation.x = Math.sin(t * 0.5) * 0.16 * motionMult;
    }

    // Scene 06: Assembled Verified Brief
    if (verifiedBriefRef.current) {
      verifiedBriefRef.current.visible = wBrief > 0.02;
      verifiedBriefRef.current.scale.setScalar(Math.max(0.001, 0.45 + wBrief * 0.58));
      verifiedBriefRef.current.position.y = -0.32 + (1 - wBrief) * -0.4 + Math.sin(t * 1.6) * 0.03 * motionMult;
      verifiedBriefRef.current.rotation.y = px * 0.14 * motionMult;
    }

    // Compact gyroscope rings (never clip viewport edges)
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * (0.28 + pulse * 2.5) * motionMult;
      ring1Ref.current.rotation.x = 1.15 + Math.sin(t * 0.6) * 0.08 * motionMult + p * 0.45;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * (0.18 + pulse * 1.6) * motionMult;
      ring2Ref.current.rotation.y = Math.cos(t * 0.5) * 0.14 * motionMult - p * 0.4;
    }

    if (stageLightRef.current) {
      if (wBrief > 0.45) stageLightRef.current.color.set('#25D98A');
      else if (wVerify > 0.45) stageLightRef.current.color.set('#F4B544');
      else stageLightRef.current.color.set('#F21D36');
      stageLightRef.current.intensity = 3.2 + pulse * 2.2 + wGuard * 1.2;
    }
  });

  return (
    <>
      <pointLight ref={stageLightRef} position={[0, 1.2, 2.8]} intensity={3.2} color="#F21D36" distance={11} />

      <group ref={rigRef} position={[0, 0.04, 0]} scale={0.96}>
        <Float
          speed={reducedMotion ? 0.4 : 1.9}
          rotationIntensity={reducedMotion ? 0.02 : 0.1}
          floatIntensity={reducedMotion ? 0.05 : 0.2}
        >
          {/* HEAD */}
          <group ref={headRef} position={[0, 1.05, 0]}>
            <RoundedBox args={[1.38, 1.02, 1.05]} radius={0.28} smoothness={6} material={obsidianMat} />
            <RoundedBox args={[1.41, 0.08, 1.07]} radius={0.03} position={[0, -0.34, 0]} material={titaniumMat} />
            <RoundedBox args={[0.68, 0.07, 0.72]} radius={0.03} position={[0, 0.52, -0.04]} material={crimsonGlow} />
            <RoundedBox args={[1.14, 0.66, 0.16]} radius={0.18} smoothness={6} position={[0, -0.02, 0.48]} material={visorMat} />
            <mesh ref={leftEyeRef} position={[-0.25, 0.02, 0.57]} material={crimsonGlow}>
              <capsuleGeometry args={[0.07, 0.14, 8, 16]} />
            </mesh>
            <mesh ref={rightEyeRef} position={[0.25, 0.02, 0.57]} material={crimsonGlow}>
              <capsuleGeometry args={[0.07, 0.14, 8, 16]} />
            </mesh>
            <mesh position={[-0.74, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={titaniumMat}>
              <cylinderGeometry args={[0.22, 0.22, 0.14, 24]} />
            </mesh>
            <mesh position={[0.74, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={titaniumMat}>
              <cylinderGeometry args={[0.22, 0.22, 0.14, 24]} />
            </mesh>
            <mesh position={[-0.81, 0.02, 0]} rotation={[0, Math.PI / 2, 0]} material={crimsonGlow}>
              <torusGeometry args={[0.14, 0.018, 12, 32]} />
            </mesh>
            <mesh position={[0.81, 0.02, 0]} rotation={[0, Math.PI / 2, 0]} material={crimsonGlow}>
              <torusGeometry args={[0.14, 0.018, 12, 32]} />
            </mesh>
            <mesh position={[0.42, 0.64, -0.1]} rotation={[0, 0, -0.15]} material={titaniumMat}>
              <cylinderGeometry args={[0.025, 0.035, 0.34, 12]} />
            </mesh>
            <mesh position={[0.45, 0.82, -0.1]} material={crimsonGlow}>
              <sphereGeometry args={[0.055, 16, 16]} />
            </mesh>
          </group>

          {/* NECK */}
          <mesh position={[0, 0.44, 0]} material={titaniumMat}>
            <cylinderGeometry args={[0.22, 0.28, 0.26, 20]} />
          </mesh>

          {/* TORSO */}
          <group ref={torsoRef} position={[0, -0.28, -0.05]}>
            <RoundedBox args={[1.28, 1.24, 0.88]} radius={0.28} smoothness={6} material={obsidianMat} />
            <RoundedBox args={[0.92, 0.38, 0.18]} radius={0.1} position={[0, 0.26, 0.39]} material={titaniumMat} />
            <mesh ref={coreRef} position={[0, 0.26, 0.49]} material={crimsonGlow}>
              <octahedronGeometry args={[0.14, 0]} />
            </mesh>
            <mesh position={[0, -0.68, 0]} material={titaniumMat}>
              <cylinderGeometry args={[0.44, 0.26, 0.26, 24]} />
            </mesh>
            <mesh position={[0, -0.82, 0]} rotation={[Math.PI / 2, 0, 0]} material={crimsonGlow}>
              <torusGeometry args={[0.25, 0.03, 12, 32]} />
            </mesh>
          </group>

          {/* ARMS */}
          <group position={[-0.82, -0.16, 0.22]} rotation={[0.45, 0.25, 0.25]}>
            <mesh position={[0, 0.22, 0]} material={titaniumMat}>
              <sphereGeometry args={[0.17, 16, 16]} />
            </mesh>
            <RoundedBox args={[0.26, 0.72, 0.26]} radius={0.1} position={[0.05, -0.18, 0.26]} rotation={[-0.75, 0, -0.2]} material={obsidianMat} />
          </group>
          <group position={[0.82, -0.16, 0.22]} rotation={[0.45, -0.25, -0.25]}>
            <mesh position={[0, 0.22, 0]} material={titaniumMat}>
              <sphereGeometry args={[0.17, 16, 16]} />
            </mesh>
            <RoundedBox args={[0.26, 0.72, 0.26]} radius={0.1} position={[-0.05, -0.18, 0.26]} rotation={[-0.75, 0, 0.2]} material={obsidianMat} />
          </group>

          {/* CHEST HOLOGRAPHIC BRIEF */}
          <group ref={docRef} position={[0, -0.34, 1.04]} rotation={[-0.18, 0, 0]}>
            <RoundedBox args={[1.18, 0.96, 0.05]} radius={0.06} smoothness={4}>
              <meshPhysicalMaterial color="#14090C" metalness={0.22} roughness={0.1} transparent opacity={0.92} clearcoat={1} />
            </RoundedBox>
            <mesh position={[0, 0.45, 0.03]} material={crimsonGlow}>
              <boxGeometry args={[1.08, 0.028, 0.015]} />
            </mesh>
            <mesh position={[-0.12, 0.25, 0.032]} material={emeraldGlow}>
              <boxGeometry args={[0.68, 0.055, 0.015]} />
            </mesh>
            <mesh position={[-0.18, 0.11, 0.032]} material={emeraldGlow}>
              <boxGeometry args={[0.56, 0.055, 0.015]} />
            </mesh>
            <mesh position={[-0.08, -0.05, 0.032]} material={amberGlow}>
              <boxGeometry args={[0.76, 0.055, 0.015]} />
            </mesh>
            <mesh position={[-0.2, -0.21, 0.032]} material={crimsonGlow}>
              <boxGeometry args={[0.52, 0.055, 0.015]} />
            </mesh>
            <mesh position={[0.38, 0.25, 0.035]} material={emeraldGlow}>
              <sphereGeometry args={[0.048, 16, 16]} />
            </mesh>
            <mesh ref={scanRef} position={[0, 0, 0.042]}>
              <boxGeometry args={[1.12, 0.018, 0.01]} />
              <meshStandardMaterial color="#FF5266" emissive="#F21D36" emissiveIntensity={3.2} transparent opacity={0.92} />
            </mesh>
          </group>
        </Float>

        {/* SCENE 02: FLOATING CLIENT REQUEST DOCUMENT */}
        <group ref={requestDocRef} position={[1.18, 0.22, 0.5]} visible={false}>
          <RoundedBox args={[0.98, 1.18, 0.05]} radius={0.07} smoothness={4}>
            <meshPhysicalMaterial color="#14141B" metalness={0.35} roughness={0.12} transparent opacity={0.92} clearcoat={1} />
          </RoundedBox>
          <mesh position={[0, 0.49, 0.032]} material={crimsonGlow}>
            <boxGeometry args={[0.76, 0.028, 0.012]} />
          </mesh>
          <mesh position={[-0.05, 0.28, 0.032]} material={silverInkMat}>
            <boxGeometry args={[0.68, 0.04, 0.012]} />
          </mesh>
          <mesh position={[-0.1, 0.13, 0.032]} material={amberGlow}>
            <boxGeometry args={[0.58, 0.04, 0.012]} />
          </mesh>
          <mesh position={[-0.04, -0.02, 0.032]} material={silverInkMat}>
            <boxGeometry args={[0.72, 0.04, 0.012]} />
          </mesh>
          <mesh position={[-0.12, -0.17, 0.032]} material={emeraldGlow}>
            <boxGeometry args={[0.54, 0.04, 0.012]} />
          </mesh>
          <mesh position={[-0.08, -0.32, 0.032]} material={silverInkMat}>
            <boxGeometry args={[0.62, 0.04, 0.012]} />
          </mesh>
          <mesh ref={requestScanRef} position={[0, 0, 0.045]}>
            <boxGeometry args={[0.92, 0.02, 0.012]} />
            <meshStandardMaterial color="#FF5266" emissive="#F21D36" emissiveIntensity={3.0} transparent opacity={0.9} />
          </mesh>
        </group>

        {/* SCENE 03: 7 CONNECTED WORKFLOW NODES ARC */}
        <group ref={workflowArcRef} visible={false}>
          <mesh position={[0, 0.18, 0]} rotation={[0.18, 0, 0]}>
            <torusGeometry args={[1.66, 0.014, 12, 84]} />
            <meshStandardMaterial color="#F21D36" emissive="#F21D36" emissiveIntensity={1.6} transparent opacity={0.58} />
          </mesh>
          {workflowNodes.map((n, i) => (
            <group key={i} position={n.pos}>
              <RoundedBox args={[0.22, 0.22, 0.11]} radius={0.045} material={obsidianMat} />
              <mesh position={[0, 0, 0.068]} material={n.mat}>
                <sphereGeometry args={[0.05, 14, 14]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* SCENE 04: THREE SEPARATED VERIFICATION GROUPS */}
        <group ref={confirmedGroupRef} visible={false}>
          {confirmedCoords.map((pos, i) => (
            <RoundedBox key={i} args={[0.2, 0.2, 0.2]} radius={0.045} position={pos} material={emeraldGlow} />
          ))}
        </group>

        <group ref={unclearGroupRef} visible={false}>
          {unclearCoords.map((pos, i) => (
            <mesh key={i} position={pos} material={amberGlow}>
              <octahedronGeometry args={[0.14, 0]} />
            </mesh>
          ))}
        </group>

        <group ref={missingGroupRef} visible={false}>
          <mesh position={[0, -1.2, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.08, 0.016, 12, 64]} />
            <meshStandardMaterial color="#F21D36" emissive="#F21D36" emissiveIntensity={2.0} transparent opacity={0.68} />
          </mesh>
          {missingCoords.map((pos, i) => (
            <mesh key={i} position={pos} material={crimsonGlow}>
              <torusGeometry args={[0.095, 0.028, 10, 24]} />
            </mesh>
          ))}
        </group>

        {/* SCENE 05: SCOPEGUARD PROTECTIVE BOUNDARY */}
        <group ref={shieldRef} position={[0, 0.1, 0]} visible={false}>
          <mesh>
            <icosahedronGeometry args={[1.82, 1]} />
            <meshStandardMaterial color="#F21D36" emissive="#F21D36" emissiveIntensity={0.95} wireframe transparent opacity={0.32} />
          </mesh>
          <mesh rotation={[Math.PI / 3, 0.4, 0]}>
            <torusGeometry args={[1.95, 0.022, 16, 96]} />
            <meshStandardMaterial color="#D4D4E2" metalness={0.9} roughness={0.18} />
          </mesh>
        </group>

        {/* SCENE 06: ASSEMBLED VERIFIED PROJECT BRIEF */}
        <group ref={verifiedBriefRef} position={[0, -0.32, 1.32]} rotation={[-0.1, 0, 0]} visible={false}>
          <RoundedBox args={[1.44, 1.12, 0.06]} radius={0.07} smoothness={4}>
            <meshPhysicalMaterial color="#0E1513" metalness={0.28} roughness={0.1} transparent opacity={0.95} clearcoat={1} />
          </RoundedBox>
          <mesh position={[0, 0.51, 0.038]} material={emeraldGlow}>
            <boxGeometry args={[1.3, 0.03, 0.014]} />
          </mesh>
          <mesh position={[-0.18, 0.3, 0.04]} material={emeraldGlow}>
            <boxGeometry args={[0.84, 0.052, 0.014]} />
          </mesh>
          <mesh position={[-0.24, 0.13, 0.04]} material={emeraldGlow}>
            <boxGeometry args={[0.72, 0.052, 0.014]} />
          </mesh>
          <mesh position={[-0.14, -0.04, 0.04]} material={emeraldGlow}>
            <boxGeometry args={[0.92, 0.052, 0.014]} />
          </mesh>
          <mesh position={[-0.22, -0.21, 0.04]} material={silverInkMat}>
            <boxGeometry args={[0.76, 0.042, 0.014]} />
          </mesh>
          <mesh position={[0.45, 0.26, 0.045]} material={emeraldGlow}>
            <sphereGeometry args={[0.08, 18, 18]} />
          </mesh>
        </group>

        {/* PROPORTIONAL GYROSCOPE RINGS */}
        <mesh ref={ring1Ref} position={[0, 0.14, -0.12]}>
          <torusGeometry args={[1.64, 0.017, 16, 96]} />
          <meshStandardMaterial color="#FF5266" emissive="#F21D36" emissiveIntensity={1.7} transparent opacity={0.76} />
        </mesh>
        <mesh ref={ring2Ref} position={[0, 0.14, -0.12]} rotation={[0.75, 0.65, 0]}>
          <torusGeometry args={[1.88, 0.011, 12, 96]} />
          <meshStandardMaterial color="#78788A" metalness={0.85} roughness={0.2} transparent opacity={0.44} />
        </mesh>
      </group>
    </>
  );
}

function OptionalStudioRig() {
  return (
    <WebGLErrorBoundary fallback={null}>
      <Environment resolution={128}>
        <Lightformer intensity={2.2} position={[0, 5, 4]} scale={[7, 2.2, 1]} color="#ffffff" />
        <Lightformer intensity={3.5} position={[-5, 1, 2]} scale={[3, 6, 1]} color="#F21D36" />
        <Lightformer intensity={1.8} position={[5, 0, 2]} scale={[3, 5, 1]} color="#D4D4E2" />
      </Environment>
      <ContactShadows position={[0, -1.79, 0]} opacity={0.55} scale={5.5} blur={2.4} far={3.5} color="#F21D36" />
    </WebGLErrorBoundary>
  );
}

function StageFallback() {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <img
        src="/assets/briefready-robot-hero.jpg"
        alt="BriefReady Scope Sentinel"
        className="h-full max-h-[420px] w-full object-contain opacity-90"
        style={{
          maskImage: 'radial-gradient(circle at 50% 48%, black 46%, transparent 82%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 46%, transparent 82%)',
        }}
      />
    </div>
  );
}

/**
 * Self-contained pinned 3D Studio Stage.
 * Renders cleanly inside its dedicated right-side column (feathered seamlessly into #080809)
 * instead of bleeding behind page text or lower content sections.
 */
export default function Landing3DWorld({ scrollRef }) {
  const [enabled, setEnabled] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [contextKey, setContextKey] = useState(0);
  const pointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const isSmallMobile = typeof window !== 'undefined' && window.innerWidth < 520;
    setReducedMotion(prefersReducedMotion());
    setEnabled(canUseWebGL() && !isSmallMobile);

    const onPointerMove = (e) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      pointerRef.current.x = (e.clientX / w) * 2 - 1;
      pointerRef.current.y = -((e.clientY / h) * 2 - 1);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, []);

  function triggerPulse() {
    window.dispatchEvent(new CustomEvent('briefready-sentinel-scan'));
  }

  return (
    <div
      onClick={triggerPulse}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerPulse();
        }
      }}
      aria-label="Interactive 3D Scope Sentinel stage — click to trigger scan pulse"
      className="relative h-full w-full cursor-pointer select-none overflow-hidden focus:outline-none"
    >
      {/* Subtle studio grid + focused crimson spotlight feathered seamlessly into the obsidian canvas */}
      <div
        aria-hidden="true"
        className="studio-grid pointer-events-none absolute inset-0 opacity-75"
        style={{
          maskImage: 'radial-gradient(ellipse 70% 68% at 50% 48%, black 22%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 68% at 50% 48%, black 22%, transparent 78%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 62% 56% at 50% 46%, rgba(242,29,54,0.18), rgba(242,29,54,0.04) 48%, transparent 74%)',
        }}
      />

      {/* Feathered Canvas container so particles and lighting melt cleanly into #080809 */}
      <div
        className="relative h-full w-full"
        style={{
          maskImage: 'radial-gradient(ellipse 92% 90% at 50% 48%, black 66%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 92% 90% at 50% 48%, black 66%, transparent 100%)',
        }}
      >
        {!enabled ? (
          <StageFallback />
        ) : (
          <WebGLErrorBoundary resetKey={contextKey} fallback={<StageFallback />}>
            <Canvas
              key={contextKey}
              dpr={[1, 1.5]}
              camera={{ position: [0, 0.18, 6.55], fov: 36 }}
              gl={{
                antialias: true,
                alpha: true,
                powerPreference: 'default',
                failIfMajorPerformanceCaveat: false,
              }}
              onCreated={({ gl }) => {
                const canvas = gl.domElement;
                const handleLost = (e) => e.preventDefault();
                const handleRestored = () => setContextKey((k) => k + 1);
                canvas.addEventListener('webglcontextlost', handleLost, false);
                canvas.addEventListener('webglcontextrestored', handleRestored, false);
              }}
            >
              <Suspense fallback={null}>
                <ambientLight intensity={0.55} />
                <hemisphereLight args={['#E4E4EE', '#26080D', 0.65]} />
                <directionalLight position={[4, 6, 5]} intensity={1.75} color="#ffffff" />
                <directionalLight position={[-4, 3, -3]} intensity={0.9} color="#D4D4E8" />
                <pointLight position={[-3.4, 1.5, 2.8]} intensity={3.8} color="#F21D36" distance={11} />
                <pointLight position={[3.2, -1.2, 2.6]} intensity={2.4} color="#FF5266" distance={10} />

                <OptionalStudioRig />

                <PinnedSixSceneSentinel
                  scrollRef={scrollRef}
                  pointerRef={pointerRef}
                  reducedMotion={reducedMotion}
                />
                <StudioPedestal scrollRef={scrollRef} reducedMotion={reducedMotion} />
                <StageParticles count={90} scrollRef={scrollRef} reducedMotion={reducedMotion} />
              </Suspense>
            </Canvas>
          </WebGLErrorBoundary>
        )}
      </div>
    </div>
  );
}
