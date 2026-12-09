"use client";
/**
 * Two small pooled particle systems, each one draw call:
 *  - puffs: soft camera-facing dust (haul-road dust, tipping dust)
 *  - chunks: coal lumps under gravity (shovel bucket, tipper at the hopper, stacker)
 */
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { U } from "./mat";

const NP = 1400;
const P = { pos: new Float32Array(NP * 3), vel: new Float32Array(NP * 3), par: new Float32Array(NP * 4), col: new Float32Array(NP * 3), age: new Float32Array(NP), life: new Float32Array(NP).fill(0), size: new Float32Array(NP), grow: new Float32Array(NP), alpha: new Float32Array(NP), head: 0 };

const DUST_V: [number, number, number] = [0, 4, 0], DUST_C: [number, number, number] = [0.86, 0.8, 0.68];
let live = 0, colDirty = false;
export function puff(x: number, y: number, z: number, o: { v?: [number, number, number]; size?: number; grow?: number; life?: number; color?: [number, number, number]; alpha?: number } = {}) {
  const i = P.head, k = i * 3;
  P.head = (P.head + 1) % NP;
  const v = o.v ?? DUST_V, c = o.color ?? DUST_C;
  P.pos[k] = x; P.pos[k + 1] = y; P.pos[k + 2] = z;
  P.vel[k] = v[0]; P.vel[k + 1] = v[1]; P.vel[k + 2] = v[2];
  P.col[k] = c[0]; P.col[k + 1] = c[1]; P.col[k + 2] = c[2];
  P.age[i] = 0; P.life[i] = o.life ?? 2; P.size[i] = o.size ?? 8; P.grow[i] = o.grow ?? 14; P.alpha[i] = o.alpha ?? 0.4;
  colDirty = true; live = 2;
}

const NC = 320;
const K = { pos: new Float32Array(NC * 3), vel: new Float32Array(NC * 3), floor: new Float32Array(NC), size: new Float32Array(NC), rot: new Float32Array(NC), on: new Uint8Array(NC), head: 0 };
let chunksLive = 0;
export function chunk(x: number, y: number, z: number, v: [number, number, number], floor: number, size = 1.6) {
  const i = K.head, k = i * 3;
  K.head = (K.head + 1) % NC;
  K.pos[k] = x; K.pos[k + 1] = y; K.pos[k + 2] = z;
  K.vel[k] = v[0]; K.vel[k + 1] = v[1]; K.vel[k + 2] = v[2];
  K.floor[i] = floor; K.size[i] = size; K.rot[i] = Math.random() * 6; K.on[i] = 1;
  chunksLive = 2;
}

export default function Particles() {
  const puffs = useRef<THREE.InstancedMesh>(null), chunks = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute("position", q.attributes.position); g.setAttribute("uv", q.attributes.uv);
    g.setAttribute("aPos", new THREE.InstancedBufferAttribute(P.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aPar", new THREE.InstancedBufferAttribute(P.par, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.InstancedBufferAttribute(P.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = NP;
    return g;
  }, []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uNight: U.uNight },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 aPos; attribute vec4 aPar; attribute vec3 aCol; varying vec2 vUv; varying float vA; varying vec3 vC;
      void main(){ vUv = uv; vA = aPar.y; vC = aCol;
        vec4 mv = viewMatrix * vec4(aPos, 1.); mv.xy += position.xy * aPar.x;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float uNight; varying vec2 vUv; varying float vA; varying vec3 vC;
      void main(){
        #include <logdepthbuf_fragment>
        float d = length(vUv - .5) * 2.; float a = smoothstep(1., .15, d) * vA; if (a < .004) discard;
        gl_FragColor = vec4(vC * mix(1., .34, uNight), a);
      }`,
  }), []);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), v: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    if (live > 0) {
      let any = false;
      for (let i = 0; i < NP; i++) {
        if (P.age[i] >= P.life[i]) { P.par[i * 4] = 0; P.par[i * 4 + 1] = 0; continue; }
        any = true;
        P.age[i] += dt;
        const k = i * 3, u = P.age[i] / P.life[i], drag = 1 - 1.2 * dt;
        P.pos[k] += P.vel[k] * dt; P.pos[k + 1] += P.vel[k + 1] * dt; P.pos[k + 2] += P.vel[k + 2] * dt;
        P.vel[k] *= drag; P.vel[k + 1] *= 1 - 0.9 * dt; P.vel[k + 2] *= drag;
        P.par[i * 4] = P.size[i] + P.grow[i] * P.age[i];
        P.par[i * 4 + 1] = P.alpha[i] * Math.min(1, u * 8) * (1 - u) * (1 - u);
      }
      if (!any) live--; // one more upload after the last puff dies, to clear it
      const g = geo.attributes;
      (g.aPos as THREE.BufferAttribute).needsUpdate = true; (g.aPar as THREE.BufferAttribute).needsUpdate = true;
      if (colDirty) { (g.aCol as THREE.BufferAttribute).needsUpdate = true; colDirty = false; }
    }
    if (puffs.current) puffs.current.visible = live > 0;
    const c = chunks.current;
    if (c && chunksLive > 0) {
      let any = false;
      for (let i = 0; i < NC; i++) {
        const k = i * 3;
        if (K.on[i]) {
          any = true;
          K.vel[k + 1] -= 60 * dt;
          K.pos[k] += K.vel[k] * dt; K.pos[k + 1] += K.vel[k + 1] * dt; K.pos[k + 2] += K.vel[k + 2] * dt;
          K.rot[i] += dt * 5;
          if (K.pos[k + 1] < K.floor[i]) K.on[i] = 0;
        }
        const s = K.on[i] ? K.size[i] : 0.0001;
        tmp.m.compose(tmp.v.set(K.pos[k], K.pos[k + 1], K.pos[k + 2]), tmp.q.setFromEuler(tmp.e.set(K.rot[i], K.rot[i] * 0.7, 0)), tmp.s.set(s, s, s));
        c.setMatrixAt(i, tmp.m);
      }
      if (!any) chunksLive--;
      c.instanceMatrix.needsUpdate = true;
    }
    if (c) c.visible = chunksLive > 0;
  });
  return (
    <group>
      <instancedMesh ref={chunks} args={[undefined, undefined, NC]} frustumCulled={false} castShadow>
        <dodecahedronGeometry args={[1, 0]} />
        <meshLambertMaterial color="#1b1c20" flatShading />
      </instancedMesh>
      <mesh ref={puffs as never} geometry={geo} material={mat} frustumCulled={false} renderOrder={20} />
    </group>
  );
}
