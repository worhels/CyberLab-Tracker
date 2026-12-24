import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js'
import type { AuthMode } from './AuthShell'

interface AuthGenerativeVisualProps {
  mode: AuthMode
}

type QualityTier = 'high' | 'mid' | 'low'

interface QualityProfile {
  tier: QualityTier
  dpr: number
  surfaceParticles: number
  coreParticles: number
  dustParticles: number
  highlightParticles: number
  lowerNodes: number
  bloom: boolean
}

interface SharedUniforms extends Record<string, THREE.IUniform> {
  uTime: THREE.IUniform<number>
  uViewport: THREE.IUniform<THREE.Vector2>
  uResolution: THREE.IUniform<THREE.Vector2>
  uDpr: THREE.IUniform<number>
  uMaskTex0: THREE.IUniform<THREE.DataTexture>
  uMaskTex1: THREE.IUniform<THREE.DataTexture>
  uMaskTex2: THREE.IUniform<THREE.DataTexture>
  uDistortGain: THREE.IUniform<number>
  uVeilCurlAmp: THREE.IUniform<number>
  uVeilMotion: THREE.IUniform<number>
  uCoreAlpha: THREE.IUniform<number>
  uCoreContrast: THREE.IUniform<number>
  uAccentMix: THREE.IUniform<number>
  uRibbonWidth: THREE.IUniform<number>
  uCavityStrength: THREE.IUniform<number>
  uCavitySoftness: THREE.IUniform<number>
  uLowerMeshAlpha: THREE.IUniform<number>
  uNodeContrast: THREE.IUniform<number>
  uNodePulse: THREE.IUniform<number>
  uDustGain: THREE.IUniform<number>
  uDustMotion: THREE.IUniform<number>
  uMicroAlphaLeft: THREE.IUniform<number>
  uMicroAlphaRight: THREE.IUniform<number>
}

interface MaskTextures {
  tex0: THREE.DataTexture
  tex1: THREE.DataTexture
  tex2: THREE.DataTexture
}

type ThreadStyle = 'silk' | 'braid' | 'veil'

function getThreadStyle(): ThreadStyle {
  if (typeof window === 'undefined') return 'silk'
  const style = new URLSearchParams(window.location.search).get('threads')
  return style === 'braid' || style === 'veil' ? style : 'silk'
}

const MASK_WIDTH = 64
const MASK_HEIGHT = 96
const RIGHT_RESERVE = 0.72
const SCULPTURE_SHIFT_X = -0.28
const MAX_RENDER_DPR = 1.5
const MAX_SCENE_PIXELS = 3840 * 2160
const CREST_STRANDS = 40
const THREAD_STEPS = 320
const KNOT_OFFSET = 0.052
const ORTHO_SCALE = 0.38

const SPINE_POINTS: Array<[number, number, number]> = [
  [0.60, -0.22, 0.08],
  [0.59, -0.10, 0.06],
  [0.58, 0.02, 0.05],
  [0.55, 0.09, 0.02],
  [0.49, 0.18, -0.03],
  [0.42, 0.3, -0.09],
  [0.39, 0.48, -0.07],
  [0.43, 0.62, -0.02],
  [0.49, 0.74, 0.03],
  [0.54, 0.88, 0.07],
  [0.58, 0.98, 0.1],
  [0.60, 1.10, 0.12],
  [0.61, 1.22, 0.13],
]

const QUALITY_PRESETS: Record<QualityTier, Omit<QualityProfile, 'tier'>> = {
  high: {
    dpr: 1.5,
    surfaceParticles: 76000,
    coreParticles: 56000,
    dustParticles: 42000,
    highlightParticles: 14000,
    lowerNodes: 520,
    bloom: true,
  },
  mid: {
    dpr: 1.25,
    surfaceParticles: 42000,
    coreParticles: 30000,
    dustParticles: 24000,
    highlightParticles: 6000,
    lowerNodes: 280,
    bloom: true,
  },
  low: {
    dpr: 1,
    surfaceParticles: 28000,
    coreParticles: 20000,
    dustParticles: 16000,
    highlightParticles: 4000,
    lowerNodes: 180,
    bloom: false,
  },
}

const FULLSCREEN_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`

const BACKGROUND_FRAGMENT = `
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float stars(vec2 pixels, float spacing, float radius, float amplitude) {
  vec2 cell = floor(pixels / spacing);
  vec2 center = 0.12 + 0.76 * vec2(hash(cell), hash(cell + 51.0));
  vec2 d = (fract(pixels / spacing) - center) * spacing / radius;
  float seed = hash(cell + 17.0);
  float light = smoothstep(0.57, 1.0, seed);
  // Keep the phase attached to the star as the field drifts across pixels.
  float phase = 6.2831853 * hash(cell + spacing);
  float rate = mix(0.38, 0.72, hash(cell - spacing));
  float shimmer = 0.76 * sin(rate * uTime + phase)
                + 0.24 * sin(rate * 0.53 * uTime + 2.0 * phase);
  float intensity = light * light * (1.0 + amplitude * shimmer);
  return intensity * (exp(-dot(d, d)) + 0.026 * exp(-0.085 * dot(d, d)));
}

void main() {
  vec2 uv = vUv;
  vec2 p = uv - vec2(0.224, 0.509);
  p.x *= uResolution.x / max(1.0, uResolution.y);
  float time = 0.007 * uTime;
  vec2 drift = vec2(time, -0.45 * time);

  // The horizon extends beyond the frame. Its dark interior keeps the form quiet.
  float horizon = length(p - vec2(1.38, -0.14)) - 0.95;
  float outside = smoothstep(-0.018, 0.036, horizon);
  float rim = exp(-abs(horizon) * 44.0) * smoothstep(-0.16, 0.55, p.y);
  vec3 color = vec3(0.0025, 0.003, 0.0045);
  color += vec3(0.68, 0.8, 1.0) * rim * 0.014;

  vec2 pixels = uv * uResolution;
  float distant = stars(pixels + drift * 28.0, 23.0, 0.62, 0.14);
  float near = stars(pixels - drift * 155.0, 79.0, 0.95, 0.26);
  color += vec3(0.86, 0.91, 1.0) * (distant * outside * 0.19 + near * (0.06 + 0.34 * outside));
  gl_FragColor = vec4(color, 1.0);
}
`

// Each particle traverses a short section of the bundle. Fade the ends before
// recycling so the position wrap is never visible, even at low frame rates.
const PARTICLE_FLOW = `
float flowParticle(inout vec3 p, float time, float seed, float speed) {
  float progress = fract(seed * 17.37 + time * (0.105 + speed * 0.095));
  float travel = (progress - 0.5) * 0.36;
  float freedom = smoothstep(0.08, 0.48, abs(p.y - 0.04));
  float fade = smoothstep(0.0, 0.17, progress) * smoothstep(0.0, 0.17, 1.0 - progress);
  float moving = smoothstep(0.0, 0.08, freedom);
  freedom *= mix(fade, 1.0, moving);
  float y = p.y - 0.04;
  float nextY = y - freedom * travel;
  float bend = smoothstep(0.13, 1.26, abs(nextY)) - smoothstep(0.13, 1.26, abs(y));
  float swirl = seed * 31.4 + progress * 4.5;
  p.x += 0.37 * bend + freedom * 0.016 * sin(swirl);
  p.y = nextY + 0.04;
  p.z += freedom * 0.028 * cos(swirl);
  return mix(1.0, fade, moving);
}
`

const POINT_VERTEX = `
precision highp float;
attribute vec3 aBasePosition;
attribute vec3 aSecondaryPosition;
attribute vec4 aParams0;
attribute vec4 aParams1;
attribute vec4 aColor;

uniform float uTime;
uniform vec2 uViewport;
uniform vec2 uResolution;
uniform float uDpr;
uniform sampler2D uMaskTex0;
uniform sampler2D uMaskTex1;
uniform sampler2D uMaskTex2;
uniform float uDistortGain;
uniform float uVeilMotion;
uniform float uCoreAlpha;
uniform float uCoreContrast;
uniform float uAccentMix;
uniform float uCavityStrength;
uniform float uDustGain;
uniform float uDustMotion;

varying vec4 vColor;
varying float vAlpha;
varying float vGroup;

${PARTICLE_FLOW}
void main() {
  vec3 base = aBasePosition;
  vec3 secondary = aSecondaryPosition;
  float size = aParams0.x;
  float alpha = aParams0.y;
  float groupId = aParams0.z;
  float depthBias = aParams0.w;
  float phase = aParams1.x;
  float speed = aParams1.y;
  float seed = aParams1.z;
  float density = aParams1.w;

  float oscillation = sin(uTime * (0.18 + speed * 0.25) + phase) * 0.5 + 0.5;
  vec3 pos = mix(base, secondary, oscillation);
  pos.x += sin(uTime * (0.16 + speed * 0.3) + seed * 7.3 + pos.y * 2.4) * uDistortGain;
  pos.y += cos(uTime * (0.14 + speed * 0.2) + seed * 5.7 + pos.x * 3.1) * uDistortGain * 0.75;

  vec2 screenUv = vec2(base.x * 0.5 + 0.5, 0.5 - base.y * 0.5);
  float cavity = texture2D(uMaskTex0, screenUv).a * uCavityStrength;
  float veil = texture2D(uMaskTex0, screenUv).g;
  float core = texture2D(uMaskTex0, screenUv).b;
  float dust = texture2D(uMaskTex1, screenUv).g;
  float ribbon = texture2D(uMaskTex2, screenUv).r;

  pos.z += (ribbon * 0.03 - cavity * 0.07) + depthBias;

  float motion = sin(uTime * (uVeilMotion + speed * 0.15) + phase + pos.y * 5.0);
  pos.x += motion * 0.004 * (groupId < 2.5 ? 1.0 : 0.5);

  // Pin particles at the crossing.
  pos = mix(base, pos, smoothstep(0.04, 0.24, abs(base.y - 0.04)));
  float life = flowParticle(pos, uTime, seed, speed);
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float groupScale = 1.0;
  if (groupId > 2.5) {
    groupScale = mix(0.65, 1.25, dust);
  } else if (groupId > 1.5) {
    groupScale = mix(0.9, 1.45, ribbon);
  } else if (groupId > 0.5) {
    groupScale = mix(0.95, 1.4, core * uCoreContrast);
  } else {
    groupScale = mix(0.85, 1.15, veil);
  }

  // A soft footprint keeps subpixel particles continuous across pixel boundaries.
  float diameter = size * groupScale * uDpr * 0.53;
  gl_PointSize = max(3.2, diameter * 1.75);
  float coverage = clamp((diameter * diameter + 0.42) / (gl_PointSize * gl_PointSize), 0.0, 1.0);

  float groupAlpha = alpha;
  if (groupId > 2.5) {
    groupAlpha *= uDustGain * mix(0.45, 1.0, dust);
    groupAlpha *= 1.0 + sin(uTime * (uDustMotion * 4.0 + seed * 0.35)) * 0.12;
  } else if (groupId > 1.5) {
    groupAlpha *= mix(0.7, 1.45, ribbon);
  } else if (groupId > 0.5) {
    groupAlpha *= uCoreAlpha * mix(0.7, 1.3, core);
  } else {
    groupAlpha *= mix(0.6, 1.0, density);
  }
  groupAlpha *= (1.0 - cavity * 0.72);

  vec3 color = aColor.rgb;
  if (groupId > 0.5 && groupId < 1.5) {
    float accent = smoothstep(0.7, 1.0, core) * uAccentMix;
    vec3 cool = vec3(0.52, 0.56, 0.88);
    vec3 warm = vec3(0.64, 0.57, 0.44);
    color = mix(color, mix(cool, warm, fract(seed * 13.7)), accent);
  }

  vColor = vec4(color, aColor.a);
  vAlpha = max(0.0, groupAlpha) * coverage * life;
  vGroup = groupId;
}
`

const POINT_FRAGMENT = `
precision highp float;
varying vec4 vColor;
varying float vAlpha;
varying float vGroup;

void main() {
  float d = distance(gl_PointCoord, vec2(0.5));
  float disc = 1.0 - smoothstep(0.02, 0.5, d);
  float rim = (1.0 - smoothstep(0.08, 0.42, d)) * 0.18;
  float alpha = disc * vAlpha;
  if (alpha < 0.003) discard;

  vec3 color = vColor.rgb;
  if (vGroup > 1.5 && vGroup < 2.5) {
    color += vec3(0.04, 0.04, 0.04);
  }
  if (vGroup > 2.5) {
    color *= 0.88;
  }
  color += rim;

  gl_FragColor = vec4(color, alpha * vColor.a);
}
`

const NODE_VERTEX = `
precision highp float;
attribute vec3 aInstancePosition;
attribute float aInstanceSize;
attribute float aInstanceSeed;
attribute float aInstanceAlpha;

uniform float uTime;
uniform float uNodePulse;

varying vec2 vUv;
varying float vAlpha;
varying float vPulse;

${PARTICLE_FLOW}
void main() {
  vec3 center = aInstancePosition;
  float life = flowParticle(center, uTime, aInstanceSeed, aInstanceSeed);
  float pulse = 1.0 + sin(uTime * 0.8 - center.y * 4.0 + aInstanceSeed * 0.35) * uNodePulse;
  float size = aInstanceSize * pulse * 0.64;
  vec3 mvCenter = (modelViewMatrix * vec4(center, 1.0)).xyz;
  vec2 quad = position.xy * size;

  float wave = 0.8 * uTime - center.y * 4.0;
  mvCenter.x += 0.006 * sin(wave) * smoothstep(0.04, 0.3, abs(center.y - 0.04));
  mvCenter.xy += quad;

  gl_Position = projectionMatrix * vec4(mvCenter, 1.0);
  vUv = uv;
  vAlpha = aInstanceAlpha * life;
  vPulse = pulse;
}
`

const NODE_FRAGMENT = `
precision highp float;
uniform float uNodeContrast;
varying vec2 vUv;
varying float vAlpha;
varying float vPulse;

void main() {
  vec2 centered = vUv - 0.5;
  float d = length(centered);
  float core = 1.0 - smoothstep(0.08, 0.48, d);
  float ring = (1.0 - smoothstep(0.18, 0.48, d)) * 0.32;
  float alpha = (core + ring) * vAlpha * 0.82;
  if (alpha < 0.001) discard;

  vec3 darkNode = vec3(0.06, 0.06, 0.065);
  vec3 highlight = vec3(0.82, 0.82, 0.84);
  vec3 color = mix(darkNode, highlight, core * 0.35 + ring * uNodeContrast * 0.2);
  color *= 0.9 + (vPulse - 1.0) * 0.25;

  gl_FragColor = vec4(color, alpha);
}
`

const POST_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const POST_FRAGMENT = `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uGrain;
uniform float uVignette;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  vec2 uv = vUv;
  // Filter subpixel coverage within one output pixel before tone mapping.
  vec2 tap = vec2(0.85) / uResolution;
  vec3 color = texture2D(tDiffuse, uv).rgb * 0.6;
  color += 0.1 * (texture2D(tDiffuse, uv + tap).rgb + texture2D(tDiffuse, uv - tap).rgb
                + texture2D(tDiffuse, uv + vec2(tap.x, -tap.y)).rgb
                + texture2D(tDiffuse, uv + vec2(-tap.x, tap.y)).rgb);

  // Compress only the overlapping highlights, retaining a smooth slope at the knee.
  vec3 excess = max(color - 0.65, vec3(0.0));
  color -= excess * excess / (excess + 1.35);
  float grain = hash(floor(uv * uResolution)) - 0.5;
  color += grain * uGrain;

  vec2 p = uv * 2.0 - 1.0;
  float vig = 1.0 - smoothstep(0.26, 1.12, length(p * vec2(0.86, 1.0)));
  color *= mix(1.0 - uVignette, 1.0, vig);

  gl_FragColor = vec4(color, 1.0);
}
`

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const x = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return x * x * (3 - 2 * x)
}

function gaussian(value: number, center: number, width: number) {
  const d = (value - center) / width
  return Math.exp(-(d * d))
}

function toWorld(nx: number, ny: number, z = 0) {
  return new THREE.Vector3(nx * 2 - 1, 1 - ny * 2, z)
}

function toScreen(point: THREE.Vector3) {
  return {
    x: point.x * 0.5 + 0.5,
    y: 0.5 - point.y * 0.5,
  }
}

function reserveWeight(nx: number) {
  return smoothstep(RIGHT_RESERVE - 0.12, RIGHT_RESERVE + 0.08, nx)
}

function createRandom(seed: number) {
  let value = seed
  return () => {
    value += 0x6d2b79f5
    let mixed = value
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function cavityMask(nx: number, ny: number) {
  const sampleX = nx - SCULPTURE_SHIFT_X
  const cavity1 = Math.exp(-(Math.pow((sampleX - 0.66) / 0.07, 2) + Math.pow((ny - 0.31) / 0.05, 2)))
  const cavity2 = Math.exp(-(Math.pow((sampleX - 0.6) / 0.11, 2) + Math.pow((ny - 0.24) / 0.08, 2)))
  return clamp(0.95 * cavity1 + 0.62 * cavity2, 0, 1)
}

function crossSectionX(t: number) {
  return (
    0.035 +
    0.115 * Math.exp(-Math.pow((t - 0.18) / 0.14, 2)) +
    0.085 * Math.exp(-Math.pow((t - 0.78) / 0.16, 2)) -
    0.04 * Math.exp(-Math.pow((t - 0.53) / 0.09, 2))
  )
}

function crossSectionZ(t: number) {
  return 0.02 + 0.05 * Math.exp(-Math.pow((t - 0.22) / 0.16, 2)) + 0.035 * Math.exp(-Math.pow((t - 0.76) / 0.18, 2))
}

function twistAt(t: number) {
  return 0.35 * Math.sin(2.4 * Math.PI * t + 0.2) + 0.18 * Math.sin(7.0 * Math.PI * t - 0.6)
}

function buildSpine(mode: AuthMode) {
  const registerBias = mode === 'register' ? -0.012 : 0
  const points = SPINE_POINTS.map(([x, y, z]) => {
    const v = toWorld(x + registerBias + SCULPTURE_SHIFT_X, y, z)
    v.z *= 1.05
    return v
  })
  return new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.55)
}

function sampleShell(spine: THREE.CatmullRomCurve3, t: number, phi: number, rho: number) {
  const center = spine.getPointAt(t)
  const tangent = spine.getTangentAt(t).normalize()
  const normal = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent)
  if (normal.lengthSq() < 1e-4) {
    normal.set(1, 0, 0)
  }
  normal.normalize()
  const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize()
  const angle = twistAt(t)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const rotatedNormal = normal.clone().multiplyScalar(c).add(binormal.clone().multiplyScalar(s))
  const rotatedBinormal = binormal.clone().multiplyScalar(c).add(normal.clone().multiplyScalar(-s))
  const rx = crossSectionX(t) * 2
  const rz = crossSectionZ(t) * 1.35
  const localX = rho * rx * Math.cos(phi)
  const localZ = 0.92 * rho * rz * Math.sin(phi)
  const ripple = 0.028 * rho * Math.sin(2 * phi + 1.7 * t)
  return center
    .clone()
    .add(rotatedNormal.multiplyScalar(localX))
    .add(rotatedBinormal.multiplyScalar(localZ + ripple))
}

function selectQuality(reducedMotion: boolean): QualityProfile {
  const width = typeof window === 'undefined' ? 1920 : window.innerWidth
  const height = typeof window === 'undefined' ? 1080 : window.innerHeight
  const cores = typeof navigator === 'undefined' ? 8 : navigator.hardwareConcurrency || 8
  const largerSide = Math.max(width, height)

  let tier: QualityTier = 'low'
  if (largerSide >= 3840 && cores >= 12) {
    tier = 'high'
  } else if (largerSide >= 1500 && cores >= 4) {
    tier = 'mid'
  }

  if (reducedMotion) {
    tier = 'low'
  }

  const preset = QUALITY_PRESETS[tier]
  if (!reducedMotion) {
    return { tier, ...preset }
  }

  return {
    tier,
    dpr: 1,
    surfaceParticles: Math.floor(preset.surfaceParticles * 0.35),
    coreParticles: Math.floor(preset.coreParticles * 0.35),
    dustParticles: Math.floor(preset.dustParticles * 0.2),
    highlightParticles: Math.floor(preset.highlightParticles * 0.3),
    lowerNodes: Math.floor(preset.lowerNodes * 0.5),
    bloom: false,
  }
}

function createMaskTexture(buffer: Uint8Array) {
  const texture = new THREE.DataTexture(buffer, MASK_WIDTH, MASK_HEIGHT, THREE.RGBAFormat)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.wrapS = THREE.ClampToEdgeWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

function buildMaskTextures(): MaskTextures {
  const tex0 = new Uint8Array(MASK_WIDTH * MASK_HEIGHT * 4)
  const tex1 = new Uint8Array(MASK_WIDTH * MASK_HEIGHT * 4)
  const tex2 = new Uint8Array(MASK_WIDTH * MASK_HEIGHT * 4)

  for (let y = 0; y < MASK_HEIGHT; y += 1) {
    for (let x = 0; x < MASK_WIDTH; x += 1) {
      const nx = (x + 0.5) / MASK_WIDTH
      const ny = (y + 0.5) / MASK_HEIGHT
      const sampleX = nx - SCULPTURE_SHIFT_X
      const i = (y * MASK_WIDTH + x) * 4

      const leftHaze = clamp(
        (1 - smoothstep(0.42, 0.9, sampleX)) * 0.56 +
          gaussian(sampleX, 0.13, 0.25) * 0.5 +
          gaussian(sampleX, 0.22, 0.12) * gaussian(ny, 0.56, 0.42) * 0.22 +
          gaussian(ny, 0.5, 0.43) * 0.21,
        0,
        1,
      )
      const upperVeil = clamp(gaussian(sampleX, 0.48, 0.2) * gaussian(ny, 0.12, 0.16) + gaussian(sampleX, 0.52, 0.25) * gaussian(ny, 0.23, 0.14) * 0.7, 0, 1)
      const core = clamp(
        gaussian(sampleX, 0.51, 0.12) * gaussian(ny, 0.45, 0.29) +
          gaussian(sampleX, 0.53, 0.11) * gaussian(ny, 0.24, 0.11) * 0.85 +
          gaussian(sampleX, 0.52, 0.12) * gaussian(ny, 0.74, 0.16) * 0.62,
        0,
        1,
      )
      const cavity = cavityMask(nx, ny)
      const lowerMesh = clamp(
        gaussian(sampleX, 0.56, 0.16) * gaussian(ny, 0.84, 0.14) + gaussian(sampleX, 0.5, 0.2) * gaussian(ny, 0.74, 0.12) * 0.46,
        0,
        1,
      )
      const ambientDust = clamp(
        (1 - smoothstep(0.02, 0.95, Math.abs(sampleX - 0.52))) * 0.3 +
          gaussian(ny, 0.52, 0.42) * 0.75 +
          gaussian(sampleX, 0.22, 0.13) * gaussian(ny, 0.62, 0.32) * 0.34,
        0,
        1,
      )
      const ribbon = clamp(
        gaussian(ny - sampleX * 0.38, 0.04, 0.05) * gaussian(sampleX, 0.52, 0.19) * gaussian(ny, 0.2, 0.18) +
          gaussian(ny - sampleX * 0.4, -0.04, 0.07) * gaussian(sampleX, 0.49, 0.18) * 0.42,
        0,
        1,
      )

      const microLeft = sampleX > 0.08 && sampleX < 0.24 && ny > 0.33 && ny < 0.58 ? 0.68 : 0
      const microRight = sampleX > 0.76 && sampleX < 0.9 && ny > 0.32 && ny < 0.57 ? 0.58 : 0

      tex0[i] = Math.round(leftHaze * 255)
      tex0[i + 1] = Math.round(upperVeil * 255)
      tex0[i + 2] = Math.round(core * 255)
      tex0[i + 3] = Math.round(cavity * 255)

      tex1[i] = Math.round(lowerMesh * 255)
      tex1[i + 1] = Math.round(ambientDust * 255)
      tex1[i + 2] = Math.round(microLeft * 255)
      tex1[i + 3] = Math.round(microRight * 255)

      tex2[i] = Math.round(ribbon * 255)
      tex2[i + 1] = 0
      tex2[i + 2] = 0
      tex2[i + 3] = 255
    }
  }

  return {
    tex0: createMaskTexture(tex0),
    tex1: createMaskTexture(tex1),
    tex2: createMaskTexture(tex2),
  }
}

function createSharedUniforms(textures: MaskTextures, profile: QualityProfile, reducedMotion: boolean): SharedUniforms {
  return {
    uTime: { value: 0 },
    uViewport: { value: new THREE.Vector2(2, 2) },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: Math.min(profile.dpr, MAX_RENDER_DPR) },
    uMaskTex0: { value: textures.tex0 },
    uMaskTex1: { value: textures.tex1 },
    uMaskTex2: { value: textures.tex2 },
    uDistortGain: { value: reducedMotion ? 0 : 0.006 },
    uVeilCurlAmp: { value: 0.014 },
    uVeilMotion: { value: reducedMotion ? 0.02 : 0.16 },
    uCoreAlpha: { value: 0.68 },
    uCoreContrast: { value: 1.34 },
    uAccentMix: { value: 0.08 },
    uRibbonWidth: { value: 0.036 },
    uCavityStrength: { value: 0.84 },
    uCavitySoftness: { value: 0.12 },
    uLowerMeshAlpha: { value: 0.21 },
    uNodeContrast: { value: 1.5 },
    uNodePulse: { value: reducedMotion ? 0.01 : 0.05 },
    uDustGain: { value: reducedMotion ? 0.14 : 0.34 },
    uDustMotion: { value: reducedMotion ? 0 : 0.06 },
    uMicroAlphaLeft: { value: 0.1 },
    uMicroAlphaRight: { value: 0.1 },
  }
}

function usePrefersReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return reducedMotion
}

function buildParticleGeometry(mode: AuthMode, profile: QualityProfile, spine: THREE.CatmullRomCurve3) {
  const random = createRandom(mode === 'login' ? 30497 : 97813)
  const knotX = spine.getPointAt(0.5).x + KNOT_OFFSET
  const total = profile.surfaceParticles + profile.coreParticles + profile.dustParticles + profile.highlightParticles

  const position = new Float32Array(total * 3)
  const base = new Float32Array(total * 3)
  const secondary = new Float32Array(total * 3)
  const params0 = new Float32Array(total * 4)
  const params1 = new Float32Array(total * 4)
  const color = new Float32Array(total * 4)

  let index = 0

  const pushParticle = (
    point: THREE.Vector3,
    pointSecondary: THREE.Vector3,
    size: number,
    alpha: number,
    group: number,
    depthBias: number,
    phase: number,
    speed: number,
    seed: number,
    density: number,
    rgb: THREE.Vector3,
    colorAlpha: number,
  ) => {
    if (index >= total) return
    const p3 = index * 3
    const p4 = index * 4
    position[p3] = point.x
    position[p3 + 1] = point.y
    position[p3 + 2] = point.z
    base[p3] = point.x
    base[p3 + 1] = point.y
    base[p3 + 2] = point.z
    secondary[p3] = pointSecondary.x
    secondary[p3 + 1] = pointSecondary.y
    secondary[p3 + 2] = pointSecondary.z
    params0[p4] = size
    params0[p4 + 1] = alpha
    params0[p4 + 2] = group
    params0[p4 + 3] = depthBias
    params1[p4] = phase
    params1[p4 + 1] = speed
    params1[p4 + 2] = seed
    params1[p4 + 3] = density
    color[p4] = rgb.x
    color[p4 + 1] = rgb.y
    color[p4 + 2] = rgb.z
    color[p4 + 3] = colorAlpha
    index += 1
  }

  const createGroup = (count: number, group: number) => {
    const target = index + count
    let guard = 0
    while (index < target && guard < count * 16) {
      guard += 1
      let t = random()
      let rho = 0.62 + random() * 0.48
      if (group === 1) {
        const bucket = random()
        if (bucket < 0.45) t = clamp(0.34 + (random() - 0.5) * 0.33, 0.02, 0.98)
        else if (bucket < 0.82) t = clamp(0.72 + (random() - 0.5) * 0.34, 0.02, 0.98)
        else t = clamp(0.18 + (random() - 0.5) * 0.21, 0.02, 0.98)
        rho = Math.pow(random(), 0.64)
      } else if (group === 2) {
        t = random()
        rho = 0.95 + random() * 0.75
      } else if (group === 3) {
        t = clamp(0.14 + random() * 0.72, 0.02, 0.98)
        rho = 0.4 + random() * 0.45
      }

      const phi = random() * Math.PI * 2
      const point = sampleShell(spine, t, phi, rho)
      if (group === 2) {
        point.x -= 0.06 + random() * 0.08
        point.y += (random() - 0.5) * 0.06
      }
      const pinch = gaussian(t - 0.5, 0, 0.085)
      point.x = THREE.MathUtils.lerp(point.x, knotX, 0.92 * pinch)
      const screen = toScreen(point)
      const reserve = reserveWeight(screen.x)
      if (screen.x > RIGHT_RESERVE + 0.16 || random() < reserve * 0.985) continue

      const cavity = cavityMask(screen.x, screen.y)
      if (random() < cavity * 0.92) continue

      const shoulder = gaussian(t, 0.22, 0.16)
      const waist = gaussian(t, 0.53, 0.1)
      const lower = gaussian(t, 0.84, 0.12)
      const density = clamp(0.3 + shoulder * 0.5 + lower * 0.42 - waist * 0.18, 0.08, 1)

      const secondaryPoint = point.clone()
      secondaryPoint.x += (random() - 0.5) * (group === 2 ? 0.06 : 0.024)
      secondaryPoint.y += (random() - 0.5) * (group === 2 ? 0.05 : 0.022)
      secondaryPoint.z += (random() - 0.5) * (group === 2 ? 0.09 : 0.04)

      const phase = random() * Math.PI * 2
      const speed = 0.08 + random() * 0.9
      const seed = random()

      let size = 1
      let alpha = 0.3
      let depthBias = 0
      let rgb = new THREE.Vector3(0.78, 0.79, 0.8)
      let colorAlpha = 1

      if (group === 0) {
        size = 0.45 + random() * 0.65
        alpha = clamp((0.26 + density * 0.48 + random() * 0.2 - cavity * 0.38) * (1 - reserve * 0.72), 0.04, 0.86)
        depthBias = (random() - 0.5) * 0.035
        rgb = new THREE.Vector3(0.74, 0.74, 0.75)
      } else if (group === 1) {
        size = 0.6 + random() * 1.1
        alpha = clamp((0.34 + density * 0.58 + shoulder * 0.12 + random() * 0.14 - cavity * 0.48) * (1 - reserve * 0.78), 0.08, 0.96)
        depthBias = (random() - 0.5) * 0.055
        rgb = new THREE.Vector3(0.79, 0.8, 0.81)
      } else if (group === 2) {
        size = 0.35 + random() * 0.55
        alpha = clamp((0.03 + random() * 0.12) * (1 - reserve * 0.55), 0.01, 0.13)
        depthBias = (random() - 0.5) * 0.08
        rgb = new THREE.Vector3(0.8, 0.8, 0.81)
        colorAlpha = 0.85
      } else {
        size = 1.2 + random() * 1.6
        alpha = clamp((0.22 + random() * 0.48 + gaussian(t, 0.28, 0.11) * 0.2) * (1 - reserve * 0.82), 0.15, 0.9)
        depthBias = (random() - 0.5) * 0.02 + 0.03
        rgb = new THREE.Vector3(0.89, 0.89, 0.9)
      }

      pushParticle(point, secondaryPoint, size, alpha, group, depthBias, phase, speed, seed, density, rgb, colorAlpha)
    }
  }

  createGroup(profile.surfaceParticles, 0)
  createGroup(profile.coreParticles, 1)
  createGroup(profile.dustParticles, 2)
  createGroup(profile.highlightParticles, 3)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position.subarray(0, index * 3), 3))
  geometry.setAttribute('aBasePosition', new THREE.BufferAttribute(base.subarray(0, index * 3), 3))
  geometry.setAttribute('aSecondaryPosition', new THREE.BufferAttribute(secondary.subarray(0, index * 3), 3))
  geometry.setAttribute('aParams0', new THREE.BufferAttribute(params0.subarray(0, index * 4), 4))
  geometry.setAttribute('aParams1', new THREE.BufferAttribute(params1.subarray(0, index * 4), 4))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(color.subarray(0, index * 4), 4))
  geometry.computeBoundingSphere()
  return geometry
}

function buildLowerNodes(mode: AuthMode, profile: QualityProfile, spine: THREE.CatmullRomCurve3) {
  const random = createRandom(mode === 'login' ? 44091 : 22513)
  const nodes: Array<{ position: THREE.Vector3; size: number; alpha: number; seed: number }> = []

  let attempts = profile.lowerNodes * 16
  while (nodes.length < profile.lowerNodes && attempts > 0) {
    attempts -= 1
    const t = clamp(0.72 + random() * 0.28, 0.02, 0.99)
    const phi = random() * Math.PI * 2
    const rho = 0.7 + random() * 1.1
    const p = sampleShell(spine, t, phi, rho)
    p.y -= (1 - t) * 0.08
    p.z += (random() - 0.5) * 0.06
    const screen = toScreen(p)
    const reserve = reserveWeight(screen.x)
    if (screen.x > RIGHT_RESERVE + 0.16 || random() < reserve * 0.985 || random() < cavityMask(screen.x, screen.y) * 0.86) continue

    const density = gaussian(screen.y, 0.85, 0.11)
    const minDist = 0.03 - density * 0.015
    let blocked = false
    for (let i = 0; i < nodes.length; i += 1) {
      if (nodes[i].position.distanceTo(p) < minDist) {
        blocked = true
        break
      }
    }
    if (blocked) continue

    nodes.push({
      position: p,
      size: 0.009 + random() * 0.02,
      alpha: 0.2 + random() * 0.34,
      seed: random(),
    })
  }

  const positions = new Float32Array(nodes.length * 3)
  const sizes = new Float32Array(nodes.length)
  const alphas = new Float32Array(nodes.length)
  const seeds = new Float32Array(nodes.length)

  for (let i = 0; i < nodes.length; i += 1) {
    const p3 = i * 3
    positions[p3] = nodes[i].position.x
    positions[p3 + 1] = nodes[i].position.y
    positions[p3 + 2] = nodes[i].position.z
    sizes[i] = nodes[i].size
    alphas[i] = nodes[i].alpha
    seeds[i] = nodes[i].seed
  }

  const baseQuad = new THREE.PlaneGeometry(1, 1, 1, 1)
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.index = baseQuad.index
  geometry.setAttribute('position', baseQuad.getAttribute('position'))
  geometry.setAttribute('uv', baseQuad.getAttribute('uv'))
  geometry.setAttribute('aInstancePosition', new THREE.InstancedBufferAttribute(positions, 3))
  geometry.setAttribute('aInstanceSize', new THREE.InstancedBufferAttribute(sizes, 1))
  geometry.setAttribute('aInstanceAlpha', new THREE.InstancedBufferAttribute(alphas, 1))
  geometry.setAttribute('aInstanceSeed', new THREE.InstancedBufferAttribute(seeds, 1))
  geometry.instanceCount = nodes.length
  baseQuad.dispose()

  return geometry
}

const LOOP_SHAPES = {
  silk: { length: 0.29, depth: 0.045, width: 0.056, fan: 0.082, twist: 0 },
  braid: { length: 0.255, depth: 0.1, width: 0.115, fan: 0.05, twist: 0.063 },
  veil: { length: 0.23, depth: 0.18, width: 0.045, fan: 0.175, twist: 0.016 },
} satisfies Record<ThreadStyle, Record<string, number>>

// Expand the centerline to a strip so coverage varies continuously as a
// filament crosses pixel boundaries. Adjacent segments share their edges.
function createFilamentStrip(points: number[], closed: boolean) {
  const count = points.length / 3
  const positions = new Float32Array(count * 6)
  const tangents = new Float32Array(count * 4)
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const j = i % (THREAD_STEPS + 1)
    const prev = j > 0 ? i - 1 : closed ? i + THREAD_STEPS - 1 : i
    const next = j < THREAD_STEPS ? i + 1 : closed ? i - THREAD_STEPS + 1 : i
    const dx = points[3 * next] - points[3 * prev]
    const dy = points[3 * next + 1] - points[3 * prev + 1]
    const k = i * 2
    for (const v of [k, k + 1]) {
      positions[3 * v] = points[3 * i]
      positions[3 * v + 1] = points[3 * i + 1]
      positions[3 * v + 2] = points[3 * i + 2]
      tangents[2 * v] = dx
      tangents[2 * v + 1] = dy
    }
    if (j < THREAD_STEPS) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 2))
  geometry.setIndex(indices)
  return geometry
}

const FILAMENT_VERTEX = `
  uniform vec2 uResolution;
  uniform float uDpr;
  attribute vec2 aTangent;
  varying float vAcross;
  varying float vPhase;
  varying vec2 vIntensity;
  vec4 projectFilament(vec3 p) {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vec2 direction = aTangent * uResolution;
    vec2 normal = vec2(-direction.y, direction.x) / max(length(direction), 0.00001);
    vAcross = float(gl_VertexID % 2) * 2.0 - 1.0;
    clip.xy += normal * vAcross * (1.35 + 0.75 / uDpr) / uResolution;
    return clip;
  }
`

// Each closed strand crosses the fixed waist twice, once in front and once behind.
function buildThreadLoops(spine: THREE.CatmullRomCurve3, style: ThreadStyle) {
  const shape = LOOP_SHAPES[style]
  const steps = THREAD_STEPS
  const positions: number[] = []
  const parameters: number[] = []
  const knot = spine.getPointAt(0.5)
  for (let i = 0; i < CREST_STRANDS; i += 1) {
    const lane = i / (CREST_STRANDS - 1)
    const phase = lane * Math.PI * 2
    const offset = i * (steps + 1)
    for (let j = 0; j <= steps; j += 1) {
      const angle = j * Math.PI * 2 / steps
      const height = Math.sin(angle)
      const crossing = Math.sin(2 * angle)
      const center = spine.getPointAt(0.5 - height * (shape.length + lane * shape.depth))
      const pinch = gaussian(height, 0, 0.29)
      const x = THREE.MathUtils.lerp(center.x, knot.x + KNOT_OFFSET, pinch)
      positions.push(
        x + crossing * (shape.width + lane * shape.fan) + 0.006 * Math.sin(phase)
          + shape.twist * height * Math.sin(angle * 6 + phase * 2),
        center.y,
        center.z + Math.cos(angle) * 0.07 + 0.018 * Math.cos(phase),
      )
      parameters.push(angle, 2 * Math.PI * i / CREST_STRANDS, 0)
    }
    // Measure distance along each span between fixed crossings.
    for (const start of [offset, offset + steps / 2]) {
      const end = start + steps / 2
      let length = 0
      for (let j = start + 1; j <= end; j++) {
        const k = 3 * j
        length += Math.hypot(
          positions[k] - positions[k - 3],
          positions[k + 1] - positions[k - 2],
          positions[k + 2] - positions[k - 1],
        )
        parameters[k + 2] = length
      }
      for (let j = start + 1; j <= end; j++) parameters[3 * j + 2] /= length
    }
  }
  const geometry = createFilamentStrip(positions, true)
  geometry.instanceCount = 5
  const paired = new Float32Array(parameters.length * 2)
  for (let i = 0; i < parameters.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      paired[2 * i + axis] = parameters[i + axis]
      paired[2 * i + 3 + axis] = parameters[i + axis]
    }
  }
  geometry.setAttribute('aThread', new THREE.BufferAttribute(paired, 3))
  return geometry
}

const THREAD_VERTEX = `
  uniform float uTime;
  attribute vec3 aThread;
  ${FILAMENT_VERTEX}

  // Fixed-end strings coupled to adjacent strands in a ring.
  // omega² = (n*pi*c/L)² + 4*k/m*sin²(pi*q/N), normalized span length.
  float modeShape(float n, float q, float phase) {
    float coupling = sin(3.14159265 * q / ${CREST_STRANDS}.0);
    float omega = sqrt(0.64 * n * n + 4.0 * coupling * coupling);
    return sin(n * 3.14159265 * aThread.z) * cos(omega * uTime - q * aThread.y + phase);
  }

  void main() {
    float arc = aThread.x;
    float phase = aThread.y;
    float fiber = float(gl_InstanceID) - 2.0;
    float side = arc < 3.14159265 ? 0.0 : 1.2;
    // Adjacent strands share more of the fundamental on the longer return arc.
    float lower = smoothstep(0.0, 0.6, -sin(arc));
    float fundamental = mix(modeShape(1.0, 1.0, side), modeShape(1.0, 0.0, side), 0.38 * lower);
    float overtone = modeShape(2.0, 2.0, side + 0.9);
    float fine = modeShape(3.0, 3.0, side + 2.3);
    float spread = sin(3.14159265 * aThread.z);
    float twist = 7.0 * arc + phase + fiber * 1.256637;
    vec3 p = position;
    p.x += 0.014 * fundamental + 0.0035 * overtone + 0.001 * fine + spread * 0.004 * cos(twist);
    p.y += spread * 0.005 * sin(twist);
    p.z += 0.022 * modeShape(1.0, 1.0, side + 1.570796) + 0.009 * overtone;
    float edge = 0.5 + 0.5 * sin(twist + overtone);
    float gain = (0.68 + 0.32 * cos(arc)) * mix(0.46, 1.0, smoothstep(0.0, 0.22, abs(sin(arc))));
    // Use distance along the strand for a uniform highlight speed through bends.
    float distanceAlong = aThread.z + (gl_VertexID / 2 % ${THREAD_STEPS + 1} > ${THREAD_STEPS / 2} ? 1.0 : 0.0);
    vPhase = 9.424778 * distanceAlong + phase * 0.38 + fiber * 0.13 + 0.24 * fundamental;
    vIntensity = gain * vec2(0.014 + 0.016 * edge, 0.115);
    gl_Position = projectFilament(p);
  }
`

const THREAD_FRAGMENT = `
  uniform float uTime;
  varying float vAcross;
  varying float vPhase;
  varying vec2 vIntensity;
  void main() {
    float coverage = 1.0 - smoothstep(0.0, 1.0, abs(vAcross));
    float glint = 0.5 + 0.5 * cos(vPhase - 1.12 * uTime);
    float light = vIntensity.x + vIntensity.y * pow(glint, 5.0);
    gl_FragColor = vec4(vec3(1.0), light * coverage);
  }
`

// One continuous strip per filament. The ends extend beyond the camera;
// the crossing matches the center of the closed loops.
function buildVeil(spine: THREE.CatmullRomCurve3, style: ThreadStyle, tier: QualityTier) {
  const steps = THREAD_STEPS
  const positions: number[] = []
  const knot = spine.getPointAt(0.5)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const center = spine.getPointAt(t)
    const pinch = gaussian(t - 0.5, 0, 0.09)
    positions.push(THREE.MathUtils.lerp(center.x, knot.x + KNOT_OFFSET, pinch), center.y, center.z)
  }
  const geometry = createFilamentStrip(positions, false)

  const random = createRandom(883)
  const count = tier === 'high' ? 400 : tier === 'mid' ? 280 : 160
  const strands = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const lane = Math.floor(i * CREST_STRANDS / count) / (CREST_STRANDS - 1)
    const bundle = style === 'braid' ? (i % 3) / 3 : i / count
    const angle = 2 * Math.PI * bundle + (random() - 0.5) * (style === 'braid' ? 0.55 : 0.06)
    const radius = style === 'veil' ? 0.35 + 0.95 * random() : 0.72 + 0.34 * random()
    strands.set([angle, radius, lane, random()], 4 * i)
  }
  geometry.setAttribute('aStrand', new THREE.InstancedBufferAttribute(strands, 4))
  geometry.instanceCount = count
  return geometry
}

const VEIL_VERTEX = `
  uniform float uTime;
  attribute vec4 aStrand;
  ${FILAMENT_VERTEX}
  void main() {
    float h = float(gl_VertexID / 2) / ${THREAD_STEPS / 2}.0 - 1.0;
    float d = abs(h);
    float lane = aStrand.z;
    float seed = aStrand.w;
    float freedom = smoothstep(0.0, 0.55, d);
    float wave = sin(3.141593 * d) * cos(0.82 * uTime - aStrand.x);
    float angle = aStrand.x + 0.23 * wave + seed * 0.13 * sin(11.0 * h);
    float width = 0.006 + freedom * (0.15 + 0.04 * cos(8.0 * h));
    #ifdef BRAID
      angle += 10.5 * h;
      width *= 1.15;
    #elif defined(VEIL)
      angle += 3.8 * h + 0.55 * sin(7.0 * h);
      width *= 1.55;
    #else
      angle += 2.6 * h;
      width *= 0.85;
    #endif
    vec3 p = position;
    p.x += width * aStrand.y * sin(angle) + 0.009 * wave;
    p.z += width * aStrand.y * cos(angle);
    float fade = 1.0 - smoothstep(0.73 + 0.09 * seed, 1.0, d);
    float tip = 0.025 + 0.34 * lane;
    float front = 0.5 - 0.55 * cos(0.56 * uTime);
    float lit = smoothstep(front - 0.12, front + 0.12, lane + (seed - 0.5) * 0.025);
    float crest = lit * smoothstep(tip, tip + 0.14, -h);
    vPhase = 10.0 * h + 0.68 * angle;
    vIntensity = fade * (0.18 + 0.82 * smoothstep(0.0, 0.24, d))
      * vec2(0.012 + 0.022 * seed + 0.042 * crest, 0.034);
    gl_Position = projectFilament(p);
  }
`

function ThreadVeil({ geometry, style, uniforms }: {
  geometry: THREE.InstancedBufferGeometry
  style: ThreadStyle
  uniforms: SharedUniforms
}) {
  const defines = useMemo(() => ({ [style.toUpperCase()]: 1 }), [style])
  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={2}>
      <shaderMaterial
        defines={defines}
        onUpdate={bindSceneUniforms(uniforms)}
        vertexShader={VEIL_VERTEX}
        fragmentShader={THREAD_FRAGMENT}
        side={THREE.DoubleSide}
        forceSinglePass
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  )
}

// R3F copies individual uniform descriptors when applied as props. Keep the shared clock by reference.
function bindSceneUniforms(uniforms: SharedUniforms) {
  return (material: THREE.ShaderMaterial) => {
    material.uniforms = uniforms
  }
}

function BackgroundPlane({ uniforms }: { uniforms: SharedUniforms }) {
  return (
    <mesh position={[0, 0, -0.6]} frustumCulled={false} renderOrder={0}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        key={FULLSCREEN_VERTEX + BACKGROUND_FRAGMENT}
        onUpdate={bindSceneUniforms(uniforms)}
        vertexShader={FULLSCREEN_VERTEX}
        fragmentShader={BACKGROUND_FRAGMENT}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  )
}

function ParticleCloud({ geometry, uniforms }: { geometry: THREE.BufferGeometry; uniforms: SharedUniforms }) {
  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={2}>
      <shaderMaterial
        onUpdate={bindSceneUniforms(uniforms)}
        vertexShader={POINT_VERTEX}
        fragmentShader={POINT_FRAGMENT}
        transparent
        depthWrite={false}
        depthTest={true}
        blending={THREE.NormalBlending}
      />
    </points>
  )
}

function LowerNodeMesh({ geometry, uniforms }: { geometry: THREE.InstancedBufferGeometry; uniforms: SharedUniforms }) {
  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={6}>
      <shaderMaterial onUpdate={bindSceneUniforms(uniforms)} vertexShader={NODE_VERTEX} fragmentShader={NODE_FRAGMENT} transparent depthWrite={false} depthTest={true} blending={THREE.NormalBlending} />
    </mesh>
  )
}

function ComposerLayer({ profile, ratio }: { profile: QualityProfile; ratio: number }) {
  const { gl, scene, camera, size, invalidate } = useThree()
  const composerRef = useRef<EffectComposer | null>(null)

  useEffect(() => {
    const composer = new EffectComposer(gl)
    const width = Math.round(size.width * ratio)
    const height = Math.round(size.height * ratio)
    const context = gl.getContext()
    const supported: number[] = context instanceof WebGL2RenderingContext
      ? Array.from(context.getInternalformatParameter(context.RENDERBUFFER, context.RGBA16F, context.SAMPLES))
      : []
    const limit = width * height > 4_000_000 ? 2 : 4
    const samples = Math.max(0, ...supported.filter(value => value > 1 && value <= limit))

    // RenderPass and bloom use the scene buffer. Post and output swap twice per frame.
    composer.readBuffer.samples = samples
    composer.readBuffer.depthBuffer = false
    composer.writeBuffer.depthBuffer = false
    composer.setPixelRatio(ratio)
    composer.setSize(size.width, size.height)
    composer.addPass(new RenderPass(scene, camera))

    if (profile.bloom) {
      const scale = Math.min(1, 960 / Math.max(width, height))
      const bloomSize = new THREE.Vector2(Math.round(width * scale), Math.round(height * scale))
      const bloom = new UnrealBloomPass(bloomSize, 0.24, 0.24, 0.92)
      composer.addPass(bloom)
      bloom.setSize(bloomSize.x, bloomSize.y)
    }

    const postPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uResolution: { value: new THREE.Vector2(width, height) },
        uGrain: { value: 0.0015 },
        uVignette: { value: 0.23 },
      },
      vertexShader: POST_VERTEX,
      fragmentShader: POST_FRAGMENT,
    })
    composer.addPass(postPass)
    composer.addPass(new OutputPass())
    if (!samples) {
      const fxaa = new ShaderPass(FXAAShader)
      fxaa.material.uniforms.resolution.value.set(1 / width, 1 / height)
      composer.addPass(fxaa)
    }

    composerRef.current = composer
    invalidate()
    return () => {
      for (const pass of composer.passes) pass.dispose()
      composer.dispose()
      composerRef.current = null
    }
  }, [camera, gl, invalidate, profile.bloom, ratio, scene, size.height, size.width])

  useFrame((_, delta) => {
    composerRef.current?.render(Math.min(delta, 0.05))
  }, 1)

  return null
}

function MotionController({
  ratio,
  uniforms,
  reducedMotion,
}: {
  ratio: number
  uniforms: SharedUniforms
  reducedMotion: boolean
}) {
  const { invalidate } = useThree()
  const viewport = useThree((state) => state.viewport)
  const size = useThree((state) => state.size)
  useEffect(() => {
    invalidate()
  }, [invalidate, reducedMotion, uniforms])

  useEffect(() => {
    uniforms.uResolution.value.set(size.width, size.height)
    uniforms.uViewport.value.set(viewport.width, viewport.height)
    uniforms.uDpr.value = ratio
  }, [size.height, size.width, uniforms, ratio, viewport.height, viewport.width])

  useFrame((_, delta) => {
    if (!reducedMotion) uniforms.uTime.value += Math.min(delta, 0.08)
  })

  return null
}

function OrthoLock() {
  const { camera, size, invalidate } = useThree()
  useEffect(() => {
    const ortho = camera as THREE.OrthographicCamera
    ortho.zoom = size.height * ORTHO_SCALE
    ortho.updateProjectionMatrix()
    invalidate()
  }, [camera, invalidate, size.height])
  return null
}

function AuthMeshScene({
  style,
  mode,
  profile,
  reducedMotion,
}: {
  style: ThreadStyle
  mode: AuthMode
  profile: QualityProfile
  reducedMotion: boolean
}) {
  const viewport = useThree((state) => state.viewport)

  const textures = useMemo(() => buildMaskTextures(), [])
  const uniforms = useMemo(() => createSharedUniforms(textures, profile, reducedMotion), [profile, reducedMotion, textures])
  const spine = useMemo(() => buildSpine(mode), [mode])
  const particles = useMemo(() => buildParticleGeometry(mode, profile, spine), [mode, profile, spine])
  const threads = useMemo(() => buildThreadLoops(spine, style), [spine, style])
  const veil = useMemo(() => buildVeil(spine, style, profile.tier), [spine, style, profile.tier])
  const lowerNodes = useMemo(() => buildLowerNodes(mode, profile, spine), [mode, profile, spine])

  useEffect(() => {
    return () => {
      particles.dispose()
      lowerNodes.dispose()
      textures.tex0.dispose()
      textures.tex1.dispose()
      textures.tex2.dispose()
    }
  }, [lowerNodes, particles, textures.tex0, textures.tex1, textures.tex2])

  const size = useThree((state) => state.size)
  const [nativeOnly, setNativeOnly] = useState(false)
  const slowFrames = useRef(0)
  const budgetRatio = Math.max(1, Math.sqrt(MAX_SCENE_PIXELS / Math.max(1, size.width * size.height)))
  const nativeRatio = Math.min(viewport.dpr, profile.dpr, budgetRatio)
  const ratio = nativeOnly || profile.tier === 'low'
    ? nativeRatio
    : Math.min(2, budgetRatio)

  // Sustained slow frames trigger one downgrade, avoiding oscillation or repeated allocations.
  useFrame((_, delta) => {
    if (ratio <= nativeRatio || reducedMotion) return
    slowFrames.current = delta > 0.022 ? slowFrames.current + 1 : Math.max(0, slowFrames.current - 1)
    if (slowFrames.current >= 30) setNativeOnly(true)
  })

  const xScale = viewport.aspect

  return (
    <>
      <OrthoLock />
      <MotionController ratio={ratio} uniforms={uniforms} reducedMotion={reducedMotion} />
      <BackgroundPlane uniforms={uniforms} />
      <group scale={[xScale, 1, 1]}>
        <ThreadVeil geometry={veil} style={style} uniforms={uniforms} />
        <mesh geometry={threads} renderOrder={4}>
          <shaderMaterial
            onUpdate={bindSceneUniforms(uniforms)}
            vertexShader={THREAD_VERTEX}
            fragmentShader={THREAD_FRAGMENT}
            side={THREE.DoubleSide}
            forceSinglePass
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <ParticleCloud geometry={particles} uniforms={uniforms} />
        <LowerNodeMesh geometry={lowerNodes} uniforms={uniforms} />
      </group>
      <ComposerLayer profile={profile} ratio={ratio} />
    </>
  )
}

export function AuthGenerativeVisual({ mode }: AuthGenerativeVisualProps) {
  const style = getThreadStyle()
  const reducedMotion = usePrefersReducedMotion()
  const profile = useMemo(() => selectQuality(reducedMotion), [reducedMotion])
  const dprMax = Math.min(
    MAX_RENDER_DPR,
    profile.dpr,
    typeof window === 'undefined' ? profile.dpr : window.devicePixelRatio || profile.dpr,
  )

  return (
    <div className={`auth-generative-visual auth-generative-visual--${mode}`}>
      <Canvas
        className="auth-generative-canvas"
        orthographic
        dpr={[1, dprMax]}
        performance={{ min: 0.5, debounce: 200 }}
        frameloop={reducedMotion ? 'demand' : 'always'}
        gl={{ alpha: true, antialias: false, powerPreference: 'default' }}
        onCreated={({ gl }) => {
          gl.setPixelRatio(Math.min(gl.getPixelRatio(), MAX_RENDER_DPR))
          gl.toneMapping = THREE.ACESFilmicToneMapping
          gl.outputColorSpace = THREE.SRGBColorSpace
        }}
      >
        <AuthMeshScene style={style} mode={mode} profile={profile} reducedMotion={reducedMotion} />
      </Canvas>
      <div className="auth-generative-vignette" />
    </div>
  )
}
