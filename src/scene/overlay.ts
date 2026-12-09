/**
 * Materials for what the system draws on the ground: zones, corridors, sweeps.
 * None of them is a flat tinted slab. A zone is a light hatch, a corridor is two thin edge lines with
 * a hatch between, and a sweep is a wedge of light that is bright on its leading edge and gone at its tail.
 * All are plain three.js materials with a few lines added, so fog and the depth buffer behave as for everything else.
 */
import * as THREE from "three";

const base = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const VERT = (sh: { vertexShader: string }) => {
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vHw; varying vec2 vHuv;")
    .replace("#include <project_vertex>", "#include <project_vertex>\nvHw = (modelMatrix * vec4(transformed, 1.)).xyz; vHuv = uv;");
};
const f = (v: number) => v.toFixed(4);

/**
 * Diagonal hatching in world space. `opacity` is the material's own opacity (animate that); `fill` and `line` are the
 * shares of it the gaps and the strokes get. With `band`, the hatch fades toward both edges of a strip (uv.x across).
 */
export function hatch(color: string, o: { opacity?: number; fill?: number; line?: number; period?: number; band?: boolean } = {}) {
  const m = base(color, o.opacity ?? 1);
  const fill = o.fill ?? 0.2, line = o.line ?? 1, period = o.period ?? 14;
  m.onBeforeCompile = (sh) => {
    VERT(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHw; varying vec2 vHuv;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        { float c = (vHw.x + vHw.z) / ${f(period)}; float w = fwidth(c); float st = fract(c);
          float ln = smoothstep(0., w + .04, st) * (1. - smoothstep(.34, .34 + w + .04, st));
          ln = mix(ln, .34, smoothstep(.25, .6, w));                    // far away the strokes merge into an even tone
          float a = ${f(fill)} + ${f(line)} * ln;
          ${o.band ? "a *= smoothstep(0., .16, vHuv.x) * smoothstep(1., .84, vHuv.x);" : ""}
          diffuseColor.a *= a; }`);
  };
  m.customProgramCacheKey = () => `hatch-${fill}-${line}-${period}-${o.band ? 1 : 0}`;
  return m;
}

/**
 * A wedge of a circle (three's CircleGeometry, with its own uv) drawn as a sweep.
 * "radar": bright at the leading edge (the higher angle), fading behind it, with faint range rings.
 * "view": a camera's field of view, soft at both sides and fading with distance.
 */
export function sweep(color: string, a0: number, a1: number, kind: "radar" | "view", opacity = 1) {
  const m = base(color, opacity);
  m.onBeforeCompile = (sh) => {
    VERT(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHw; varying vec2 vHuv;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        { vec2 q = (vHuv - .5) * 2.; float r = length(q); float t = clamp((atan(q.y, q.x) - ${f(a0)}) / ${f(a1 - a0)}, 0., 1.);
          ${kind === "radar"
            ? "float a = (t * t * t * .85 + .05) * (1. - .55 * min(r, 1.)) + smoothstep(.985, 1., t) * .5; float rg = abs(fract(r * 4.) - .5); a += (1. - smoothstep(.0, fwidth(r * 4.) * 1.5 + .004, .5 - rg)) * .22 * t;"
            : "float rr = clamp(1. - r, 0., 1.); float a = smoothstep(0., .22, t) * smoothstep(1., .78, t) * rr * sqrt(rr) * .42 + (1. - smoothstep(.0, .025, min(t, 1. - t))) * .6 * rr;"}
          diffuseColor.a *= a * smoothstep(0., .04, r); }`);
  };
  m.customProgramCacheKey = () => `sweep-${kind}-${a0}-${a1}`;
  return m;
}

/**
 * A cable drawn as a thin lit line with light running along it. The strip's uv.y times `width` is metres along the cable.
 * uHead: where the bright returning pulse is (metres along; negative = none). uT: clock for the faint outgoing pulses,
 * which leave the sensing box at the far end (`total` metres along) and run back down the cable.
 */
export function cable(color: string, width: number, total: number) {
  const m = base(color, 1);
  const U = { uHead: { value: -1e4 }, uT: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    VERT(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHw; varying vec2 vHuv; uniform float uHead; uniform float uT;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        { float d = vHuv.y * ${f(width)}; float fromBox = ${f(total)} - d;
          float out1 = exp(-pow((mod(fromBox - uT * 240., 520.) - 20.) / 9., 2.));
          float back = exp(-pow((d - uHead) / 11., 2.));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), back * .8 + out1 * .3);
          diffuseColor.a *= .42 + .3 * out1 + back; }`);
  };
  m.customProgramCacheKey = () => `cable-${width}-${total}`;
  return { mat: m, U };
}
