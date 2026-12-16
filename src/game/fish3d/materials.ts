import * as THREE from 'three';
import { BODY_FRAG, BODY_VERT, EYE_FRAG, EYE_VERT, FIN_FRAG, FIN_VERT, SOLID_FRAG, SOLID_VERT } from './shaders';
import type { FishPalette } from './palette';
import type { EyeStyle, FinStyle, Parts } from './parts';
import type { RGB } from './math';

type U = Record<string, THREE.IUniform>;

/** Общие uniform-ы одной модели: меняются покадрово и разделяются всеми её материалами. */
export function createShared(): U {
  return {
    uPhase: { value: 0 },
    uAmp: { value: 0.03 },
    uXNose: { value: 0.5 },
    uLen: { value: 0.9 },
    uWaveK: { value: 3.4 },
    uBendDir: { value: new THREE.Vector2(0.45, 0.89) },
    uFlap: { value: 0 },
    uSpan: { value: 0.3 },
    uSway: { value: 0.01 },
    uDeep: { value: 0 },
    uDeepCol: { value: new THREE.Vector3(2 / 255, 6 / 255, 12 / 255) },
    uSil: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDetail: { value: 1 },
    uTime: { value: 0 },
  };
}

const v3 = (c: RGB) => new THREE.Vector3(c[0], c[1], c[2]);

export function makeBodyMaterial(shared: U, pal: FishPalette, parts: Parts): THREE.ShaderMaterial {
  const s = parts.skin;
  const spA = s.spots[0] ?? [0, 0, 0, 0];
  const spB = s.spots[1] ?? [0, 0, 0, 0];
  const glow = pal.glow ?? [0.5, 0.9, 1];
  return new THREE.ShaderMaterial({
    vertexShader: BODY_VERT,
    fragmentShader: BODY_FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uBack: { value: v3(pal.back) },
      uBody: { value: v3(pal.body) },
      uBelly: { value: v3(pal.belly) },
      uPat: { value: v3(pal.pat) },
      uAccent: { value: v3(pal.accent) },
      uPatA: { value: new THREE.Vector4(s.pattern, s.density, s.pscale, s.seed) },
      uSkinA: { value: new THREE.Vector4(s.scale, s.silver, s.metal, pal.sparkle) },
      uHeadA: { value: new THREE.Vector4(s.gillX, s.gillBow, s.lateral, s.lateralEy) },
      uMouth: { value: new THREE.Vector4(...s.mouth) },
      uMouthB: { value: new THREE.Vector4(s.lips ? 1 : 0, s.mouthTh, 0, 0) },
      uEyeS: { value: new THREE.Vector4(s.eye[0], s.eye[1], s.eye[2], s.gillX) },
      uSpotA: { value: new THREE.Vector4(...spA) },
      uSpotB: { value: new THREE.Vector4(...spB) },
      uBand: { value: new THREE.Vector4(s.band[0], s.band[1], s.band[2], s.scars || pal.variant === 'scarred' ? 1 : 0) },
      uGlowC: { value: new THREE.Vector4(glow[0], glow[1], glow[2], s.glow) },
      uGillS: { value: new THREE.Vector4(s.gills[0], s.gills[1], s.gills[2], 0) },
      uFlags: { value: new THREE.Vector4(s.dermal ? 1 : 0, 0, 0, s.salmonid ? 1 : 0) },
    },
  });
}

export function makeFinMaterial(shared: U, fs: FinStyle): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FIN_VERT,
    fragmentShader: FIN_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...shared,
      uFinCol: { value: v3(fs.color) },
      uFinTip: { value: v3(fs.tip) },
      uEdge: { value: v3(fs.edgeColor) },
      uFinA: { value: new THREE.Vector4(fs.alpha, fs.rayStrength, fs.edge, 0) },
    },
  });
}

export function makeEyeMaterial(shared: U, pal: FishPalette, es: EyeStyle): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: EYE_VERT,
    fragmentShader: EYE_FRAG,
    uniforms: {
      ...shared,
      uIris: { value: v3(pal.iris) },
      uPupil: { value: v3(pal.pupil) },
      uSkin: { value: v3(pal.body) },
      uEyeA: { value: new THREE.Vector4(es.pupil, es.vertical, es.slit ? 1 : 0, es.irisR) },
    },
  });
}

export function makeSolidMaterial(shared: U): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SOLID_VERT,
    fragmentShader: SOLID_FRAG,
    side: THREE.DoubleSide,
    uniforms: { ...shared },
  });
}
