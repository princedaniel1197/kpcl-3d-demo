/**
 * Procedural surface detail, injected into three's Lambert shader.
 * Field parcels, soil mottling, strata on cut faces, erosion streaks, tyre tracks, sleepers and
 * drifting cloud shadows are computed from world position, so they stay crisp at any zoom. Two
 * small textures feed them: a 256 px tileable noise, and the land-cover mask (water, tree cover,
 * bare ground, farmed or not) rasterised once from the prepared map data in lib/terrainData.
 */
import * as THREE from "three";
import { LAND, PIT_CUT, landMask } from "../lib/terrainData";

/** Tileable noise baked once into a texture: R = 4-octave fbm, G = single octave. One fetch replaces ~16 hashes per call. */
function noiseTexture() {
  const N = 256, CELLS = 32;
  const lattice = (cells: number, seed: number) => {
    const g = new Float32Array(cells * cells);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (s * 1664525 + 1013904223) % 4294967296; g[i] = s / 4294967296; }
    return (x: number, y: number) => {
      const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const at = (i: number, j: number) => g[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
      return (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
    };
  };
  const o = [lattice(CELLS, 1), lattice(CELLS * 2, 2), lattice(CELLS * 4, 3), lattice(CELLS * 8, 4)];
  const d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N, y = j / N, k = (j * N + i) * 4;
      d[k] = 255 * (0.5 * o[0](x, y) + 0.25 * o[1](x, y) + 0.125 * o[2](x, y) + 0.0625 * o[3](x, y)) / 0.9375;
      d[k + 1] = 255 * o[0](x, y);
      d[k + 2] = 255 * o[2](x, y);
      d[k + 3] = 255;
    }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function landTexture() {
  // on the server (static prerender) there is no GPU to feed: a 1 px stand-in
  const real = typeof window !== "undefined";
  const t = real ? new THREE.DataTexture(landMask(), LAND.w, LAND.h, THREE.RGBAFormat) : new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const U = {
  uNoise: { value: noiseTexture() },
  uLand: { value: landTexture() },
  uLandBox: { value: new THREE.Vector4(LAND.x0, LAND.y0, 1 / (LAND.w * LAND.mpp), 1 / (LAND.h * LAND.mpp)) },
  uTime: { value: 0 },
  uNight: { value: 0 },
};

const NOISE = /* glsl */ `
#define C3(r, g, b) pow(vec3(r, g, b), vec3(2.2))
uniform float uTime; uniform float uNight; uniform vec4 uLandBox;
varying vec3 vWp; varying vec3 vWn; varying vec2 vUv2;
uniform sampler2D uNoise; uniform sampler2D uLand;
float vn(vec2 p){ return texture2D(uNoise, p / 32.).g; }
float fbm(vec2 p){ return texture2D(uNoise, p / 32.).r; }
float h11(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 gTilt = vec3(0.); vec3 gPitN = vec3(0., 1., 0.); float gPitW = 0.;
float cloud(vec3 wp){ return smoothstep(.5, .74, fbm((wp.xz + uTime * vec2(22., 7.)) * .00033)) * (1. - uNight); }
/** Layered overburden over a coal seam; d = metres dug below the old ground. */
vec3 strata(float d, vec3 wp){
  float y = d + fbm(wp.xz * .006) * 6.;
  vec3 col = mix(C3(.72, .58, .38), C3(.83, .77, .61), smoothstep(3., 10., y));      // ochre topsoil -> cream
  col = mix(col, C3(.68, .65, .58), smoothstep(18., 26., y));                          // grey sandstone
  col = mix(col, C3(.42, .41, .40), smoothstep(33., 37., y));                          // shale
  col = mix(col, C3(.15, .15, .17), smoothstep(40., 43., y));                          // coal
  float band = vn(vec2(y * .55, 3.)) * .5 + vn(vec2(y * 1.9, 9.)) * .5;                // thin beds
  return col * (.8 + .34 * band);
}
/** The working pit's wall at dep metres below the rim: topsoil, cream and grey sandstone beds, shale, then the coal seam on the lowest lift. gd = the way into the pit. */
vec3 pitWall(float dep, vec2 P, vec2 gd){
  float y = dep + (fbm(P * .011) - .5) * 3.;
  vec3 col = mix(C3(.70, .50, .33), C3(.875, .815, .665), smoothstep(2.2, 4.4, y));      // red-brown topsoil over cream sandstone
  col = mix(col, C3(.79, .70, .53), smoothstep(.46, .6, vn(vec2(y * .33, 3.))) * .7);     // ochre beds a few metres thick
  col = mix(col, C3(.80, .79, .745), smoothstep(.55, .7, vn(vec2(y * .21, 11.))) * .65 * smoothstep(9., 15., y));   // pale grey sandstone lower down
  col *= 1. - .16 * (1. - smoothstep(.03, .09, abs(fract(y / 4.3 + .2 * vn(vec2(y * .1, 5.))) - .5)));               // thin dark partings between beds
  col = mix(col, C3(.55, .54, .52), smoothstep(34.8, 36.6, y));                           // carbonaceous shale over the seam
  // rain gullies run straight down the face: streaks across the contour, whichever way this wall faces
  float streak = mix(vn(vec2(P.x * .21, y * .03)), vn(vec2(P.y * .21, y * .03 + 9.)), smoothstep(.35, .65, abs(gd.x)));
  col *= (1. - .13 * smoothstep(.5, .8, streak)) * (.92 + .16 * vn(P * .45));
  float seam = smoothstep(40.2, 41., y);                                                  // the coal seam
  vec3 coal = C3(.10, .103, .112) * (.8 + .4 * vn(vec2(y * 1.4, 2.)) + .3 * vn(P * .5));
  coal += C3(.21, .22, .24) * smoothstep(.72, .8, vn(vec2(y * 2.6, 6.))) * .3;            // bright bands in the seam
  return mix(col, coal, seam);
}
/**
 * Dry-season farmland: strips of parcels, each its own crop or fallow, with earth bunds between.
 * P = (east, north) in metres, px = metres one pixel covers (fine detail fades before it can shimmer).
 */
vec3 fields(vec2 P, float px){
  vec2 wq = P + (vec2(fbm(P * .0009), fbm(P * .0009 + 40.)) - .5) * 240.;             // boundaries wander: no ruler lines
  vec2 blk = floor(wq / 780.);
  float ba = (h21(blk) - .5) * .8 + .2;                                              // each block of land lies at its own angle
  float cb = cos(ba), sb = sin(ba);
  vec2 q = vec2(cb * wq.x - sb * wq.y, sb * wq.x + cb * wq.y);
  float sy = q.y / 74. + .3 * sin(q.y / 170. + h21(blk + 3.) * 6.);                  // strips of uneven depth
  float row = floor(sy), fy = fract(sy);
  float rk = h11(row * 1.37 + blk.x * 7.3 + blk.y * 13.1);
  float wx = mix(52., 150., rk);
  float sx = q.x / wx + rk * 9.;
  float cl = floor(sx), fx = fract(sx);
  float id = h21(vec2(cl, row) + blk * 17.), id2 = h21(vec2(cl + 3.3, row + 7.7) + blk * 5.);
  vec2 bf = fract(wq / 780.);
  float dEdge = min(min(min(fx, 1. - fx) * wx, min(fy, 1. - fy) * 74.), min(min(bf.x, 1. - bf.x), min(bf.y, 1. - bf.y)) * 780.);
  vec3 c = C3(.45, .47, .30);                                                          // olive
  c = mix(c, C3(.533, .471, .329), step(.30, id));                                     // fallow
  c = mix(c, C3(.63, .57, .40), step(.55, id));                                        // khaki stubble
  c = mix(c, C3(.42, .355, .25), step(.74, id));                                       // ploughed
  c = mix(c, C3(.31, .44, .28), step(.88, id));                                        // irrigated
  c = mix(c, C3(.70, .64, .46), step(.94, id));                                        // cut and dry
  c *= .8 + .28 * id2;
  float fur = sin((id2 > .5 ? q.x : q.y) * .9) * (1. - smoothstep(1.2, 3.2, px));      // furrows
  c *= 1. + .07 * fur;
  c *= .9 + .2 * fbm(P * .02);
  float bund = (1. - smoothstep(1.2, 2.6 + px, dEdge)) * (1. - smoothstep(9., 26., px));
  return mix(c, C3(.40, .40, .27), bund * .55);
}
`;

const fl = (v: number) => v.toFixed(4);
const PIT_DEFS = `#define PIT_PITCH ${fl(PIT_CUT.pitch)}\n#define PIT_LIFTS ${fl(PIT_CUT.lifts)}\n#define PIT_LIFT ${fl(PIT_CUT.lift)}\n#define PIT_FACE ${fl(PIT_CUT.face)}\n#define PIT_SLOPE ${fl(PIT_CUT.lift / (PIT_CUT.pitch * PIT_CUT.face))}\n`;
type Kind = "land" | "dump" | "road" | "track" | "pad" | "belt" | "coal" | "field" | "stained" | "scar";
const BODY: Record<Kind, string> = {
  land: `
    vec2 P = vec2(vWp.x, -vWp.z);
    vec2 luv = (P - uLandBox.xy) * uLandBox.zw;
    vec4 lc = texture2D(uLand, clamp(luv, 0., 1.));
    lc *= step(0., luv.x) * step(luv.x, 1.) * step(0., luv.y) * step(luv.y, 1.);
    float nA = fbm(P * .0035), nB = fbm(P * .028 + 31.), nC = vn(P * .35);
    float px = length(fwidth(P));
    // open ground: dry grass and scrub over red-brown soil
    vec3 open = mix(C3(.64, .57, .40), C3(.57, .55, .37), smoothstep(.35, .7, fbm(P * .0016 + 7.)));
    open = mix(open, C3(.61, .48, .34), smoothstep(.55, .8, fbm(P * .0021 + 91.)) * .5);
    open *= .84 + .3 * nA + .12 * nB + .06 * nC;
    // farmland, where the map leaves room for it; some of it lies fallow
    float farm = 1. - smoothstep(.3, .55, lc.a + (nB - .5) * .3);
    farm *= smoothstep(.2, .3, fbm(P * .0008 + 3.));
    vec3 col = mix(open, fields(P, px), farm);
    // under the trees
    float can = smoothstep(.3, .6, lc.g + (nB - .5) * .4);
    vec3 under = mix(C3(.37, .43, .27), C3(.22, .32, .22), smoothstep(.45, .9, lc.g)) * (.8 + .4 * nB);
    col = mix(col, under, can * .9);
    // bare, built or worked ground
    float bare = smoothstep(.25, .6, lc.b + (nA - .5) * .25);
    col = mix(col, C3(.74, .68, .54) * (.88 + .2 * nB), bare * .75);
    // the workings: pale benches, cut faces in their strata, coal
    float cut = vSurf.x;
    float flatness = smoothstep(.885, .985, vWn.y);
    vec3 bench = C3(.804, .737, .584) * (.86 + .2 * nB + .06 * nC);
    bench = mix(bench, C3(.68, .565, .42), smoothstep(.5, .8, fbm(P * .006 + 40.)) * .45);
    col = mix(col, bench, vSurf.z * .92);
    vec3 face = strata(cut, vWp) * (.8 + .3 * vn(P * .09));
    vec3 pc = mix(face, mix(strata(cut + 2., vWp), bench, .6), flatness);
    pc *= 1. - .22 * smoothstep(.75, .93, vWn.y) * (1. - smoothstep(.93, .99, vWn.y)) * step(vPit.x, -95.);   // darker line where each old bench breaks (the lakes)
    col = mix(col, pc, smoothstep(3.5, 7., cut));
    float fine = 1. - smoothstep(.7, 3.2, px);                                            // detail that only a close camera sees
    vec3 coalF = C3(.118, .12, .13) * (.66 + .5 * fbm(P * .02) + .22 * nC * fine);
    coalF = mix(coalF, C3(.34, .315, .275), smoothstep(.5, .78, fbm(P * .006 + 40.)) * .32);   // dust and mud tracked over the coal
    coalF += C3(.26, .27, .29) * step(.86, vn(P * 1.7)) * .10 * fine;                          // freshly broken lumps catch the light
    col = mix(col, coalF, smoothstep(.35, .65, vSurf.y + (nB - .5) * .3));
    // the working pit, redrawn per pixel from its distance inside the rim: crisp bench edges at any zoom
    float pm = smoothstep(.3, .75, vPit.w);
    if (pm > 0.) {
      float l = vPit.x / PIT_PITCH, lc2 = min(l, PIT_LIFTS - .001), k = floor(lc2), f = lc2 - k;
      float aa = fwidth(l) * 1.1 + .003;
      float onFace = (1. - smoothstep(PIT_FACE - aa, PIT_FACE + aa, f)) * smoothstep(0., 2. * aa, f);
      float dep = PIT_LIFT * (k + clamp(f / PIT_FACE, 0., 1.));
      float floorM = smoothstep(PIT_LIFTS - 1. + PIT_FACE - aa, PIT_LIFTS - 1. + PIT_FACE + aa, l);
      vec2 gdir = normalize(vPit.yz + vec2(1e-4, 0.));
      vec3 wall = pitWall(dep, P, gdir);
      // bench top: compacted cream spoil, two wheel tracks, a low bund along the crest, loose scree at the toe of the face above
      float bw = (f - PIT_FACE) / (1. - PIT_FACE);
      vec3 top = C3(.80, .735, .59) * (.86 + .2 * nB + .1 * nC * fine);
      top = mix(top, C3(.70, .60, .46), smoothstep(.5, .8, fbm(P * .009 + 40.)) * .4);
      top = mix(top, pitWall(dep - 3., P, gdir) * .92, (1. - smoothstep(.0, .22, bw)) * .7);
      float trk = (smoothstep(.05, .0, abs(bw - .46)) + smoothstep(.05, .0, abs(bw - .62))) * (.5 + .5 * vn(P * .05 + k));
      top *= 1. - .13 * trk * (1. - smoothstep(2., 8., px));
      top *= 1. + .10 * smoothstep(.84, .9, bw) * (1. - smoothstep(.95, 1., bw)) - .16 * smoothstep(.76, .84, bw) * (1. - smoothstep(.84, .87, bw));
      // floor: broken coal, darker wet patches, paler where trucks have carried dust in
      vec3 fl = C3(.105, .108, .118) * (.62 + .55 * fbm(P * .03) + .3 * nC * fine);
      fl = mix(fl, C3(.30, .28, .245), smoothstep(.52, .8, fbm(P * .007 + 40.)) * .30);
      fl += C3(.26, .27, .29) * step(.84, vn(P * 1.7)) * .12 * fine;
      fl = mix(fl, C3(.055, .06, .07), smoothstep(.70, .78, fbm(P * .013 + 9.)) * .7);
      vec3 flat2 = mix(top, fl, floorM);
      vec3 pitc = mix(flat2, wall, onFace);
      col = mix(col, pitc, pm);
      // light it as the benches really stand: level tops, faces at their true slope
      vec3 nf = normalize(vec3(gdir.x * PIT_SLOPE, 1., -gdir.y * PIT_SLOPE) + vec3(vn(P * .21) - .5, 0., vn(P * .21 + 7.) - .5) * .5);
      gPitN = normalize(mix(vec3(0., 1., 0.), nf, onFace));
      gPitW = pm;
    }
    vec3 yardC = C3(.204, .204, .216) * (.72 + .5 * fbm(P * .025) + .16 * nC * fine);
    yardC = mix(yardC, C3(.47, .44, .38), smoothstep(.56, .82, fbm(P * .008 + 12.)) * .5);
    yardC += C3(.30, .31, .33) * step(.87, vn(P * 1.9)) * .08 * fine;
    col = mix(col, yardC, smoothstep(.3, .6, vSurf.w + (nB - .5) * .35));
    // grain and small relief: the ground stays sharp when the camera is close
    vec2 t1 = texture2D(uNoise, P / 64.).gb - .5, t2 = texture2D(uNoise, P / 19. + .31).gb - .5;
    col *= 1. + (.16 * t2.x + .10 * t1.y) * fine;
    gTilt = vec3(t1.x * .34 + t2.y * .2, 0., t1.y * .34 + t2.x * .2) * (1. - smoothstep(2., 6., px));
    // mapped rivers and tanks
    float wat = smoothstep(.44, .56, lc.r + (nB - .5) * .06);
    col = mix(col, C3(.36, .42, .27) * (.8 + .3 * nB), smoothstep(.1, .44, lc.r) * (1. - wat) * .65);   // green margin
    float rp = texture2D(uNoise, P * .012 + uTime * vec2(.011, .007)).r * .6 + texture2D(uNoise, P * .03 - uTime * vec2(.013, .009)).g * .4;
    vec3 vd = normalize(cameraPosition - vWp);
    float fres = pow(1. - max(vd.y, 0.), 4.);
    vec3 sky = mix(C3(.70, .78, .84), C3(.06, .09, .15), uNight);
    vec3 river = mix(C3(.26, .41, .36), C3(.17, .30, .30), nA) * (.85 + .3 * rp);
    col = mix(col, mix(river, sky, clamp(fres * .7, 0., 1.)), wat);
    gTilt *= 1. - wat;
    // the pit lakes: a paler shelf, then deep teal
    float wet = smoothstep(-.12, .12, vWet);
    vec3 lake = mix(C3(.282, .443, .42), C3(.098, .302, .314), smoothstep(.15, 2.6, vWet)) * (.88 + .24 * rp);
    lake = mix(lake, sky, clamp(fres * .6 + smoothstep(.68, .84, rp) * .07, 0., 1.));
    col = mix(col, col * .6, smoothstep(-1.8, 0., vWet) * (1. - wet));      // damp margin
    col = mix(col, lake, wet);
    gTilt *= 1. - wet;
    diffuseColor.rgb = col;`,
  field: `diffuseColor.rgb *= .9 + .16 * fbm(vWp.xz * .012) + .05 * sin(vUv2.y * 150.);`,
  belt: `float lump = step(.62, vn(vec2(vUv2.x * 14., vUv2.y * 6. - uTime * 3.))); diffuseColor.rgb *= .8 + .5 * step(.5, fract(vUv2.y - uTime * .5)) * .25; diffuseColor.rgb = mix(diffuseColor.rgb, C3(.07, .07, .08), lump * .8);`,
  coal: `
    float px = length(fwidth(vWp.xz)), fine = 1. - smoothstep(.6, 3., px);
    vec3 cc = C3(.098, .10, .11) * (.70 + .5 * fbm(vWp.xz * .05) + .3 * vn(vWp.xz * .7) * fine);
    cc *= .86 + .28 * vn(vec2(vUv2.x * .35, vUv2.y * .06));                                   // slip lines down the slope
    cc += C3(.30, .31, .34) * step(.82, vn(vWp.xz * 1.6 + vWp.y)) * .13 * fine;                  // lumps that catch the light
    vec3 vd = normalize(cameraPosition - vWp);
    float sh = pow(max(dot(normalize(vWn + vec3(0., 1e-4, 0.)), normalize(vd + vec3(.638, .576, .514))), 1e-4), 14.);   // the dull sheen of fresh coal
    diffuseColor.rgb = cc + C3(.42, .45, .50) * sh * .16 * (1. - uNight);`,
  stained: `
    float e = abs(vUv2.x - .5) * 2.;
    float ragged = e + (fbm(vWp.xz * .02) - .5) * .5 + (vn(vWp.xz * .11) - .5) * .12;
    vec3 gc = C3(.20, .195, .19) * (.7 + .55 * fbm(vWp.xz * .03) + .12 * vn(vWp.xz * .6));
    gc = mix(gc, C3(.44, .41, .36), smoothstep(.5, .8, fbm(vWp.xz * .009 + 3.)) * .5);          // paler, drier ground showing through
    gc = mix(gc, C3(.12, .12, .13), smoothstep(.6, .85, fbm(vWp.xz * .017 + 21.)) * .6);         // where coal has stood
    diffuseColor.rgb = gc;
    diffuseColor.a = (1. - smoothstep(.55, 1., ragged)) * .96;`,
  scar: `
    float e = abs(vUv2.x - .5) * 2.;
    vec3 sc = diffuseColor.rgb * (.82 + .3 * fbm(vWp.xz * .09) + .12 * vn(vWp.xz * 1.1));
    diffuseColor.rgb = sc;
    diffuseColor.a = (1. - smoothstep(.5, 1., e + (vn(vWp.xz * .25) - .5) * .5)) * .85;`,
  pad: `diffuseColor.rgb *= .88 + .2 * fbm(vWp.xz * .02) + .06 * vn(vWp.xz * .4);`,
  road: `
    float e = abs(vUv2.x - .5) * 2.;
    float ragged = e + (fbm(vWp.xz * .03) - .5) * .22 + (vn(vWp.xz * .22) - .5) * .08;
    float pxr = length(fwidth(vWp.xz)), finer = 1. - smoothstep(.7, 3.2, pxr);
    vec3 rc = diffuseColor.rgb * (.9 + .16 * fbm(vWp.xz * .02) + .09 * (vn(vWp.xz * .9) - .5) * finer);
    float tr = smoothstep(.13, .0, abs(e - .42));                        // two wheel tracks
    rc *= 1. - .2 * tr * (.55 + .65 * vn(vWp.xz * .08));
    rc *= 1. + .07 * smoothstep(.12, .0, abs(e - .86));                  // loose windrow thrown to each edge
    diffuseColor.a = 1. - smoothstep(.84, .98, ragged);
    diffuseColor.rgb = rc;`,
  track: `
    float x = abs(vUv2.x - .5) * 2.;
    vec3 bal = diffuseColor.rgb * (.82 + .34 * vn(vWp.xz * .6));
    float py = fwidth(vUv2.y), pxx = fwidth(x);
    float sl = smoothstep(.62, .38, abs(fract(vUv2.y / .14) - .5) * 2.) * step(x, .47) * (1. - smoothstep(.03, .08, py));
    bal = mix(bal, C3(.36, .33, .30), sl * .85);                           // sleepers
    float rail = (1. - smoothstep(.03, .03 + pxx * 1.5, abs(x - .3))) * (1. - smoothstep(.12, .3, pxx));
    bal = mix(bal, C3(.27, .28, .31), rail);                               // the two rails
    diffuseColor.rgb = bal;
    #ifdef SOFT_EDGE
      diffuseColor.a = 1. - smoothstep(.8, 1., x + (fbm(vWp.xz * .05) - .5) * .3);
    #endif`,
  dump: `
    float hh = vUv2.y;
    float flatness = smoothstep(.86, .98, vWn.y);
    float streak = vn(vec2(vUv2.x * .07, 1.)) * .6 + vn(vec2(vUv2.x * .3, hh * .02)) * .4;   // rain gullies run downhill
    vec3 lift = mix(C3(.66, .57, .41), C3(.78, .71, .56), vn(vec2(hh * .09 + fbm(vWp.xz * .004) * 2., 5.)));
    lift = mix(lift, C3(.62, .60, .56), smoothstep(.62, .8, vn(vec2(hh * .05, vUv2.x * .004))));
    vec3 face = lift * (.74 + .4 * streak);
    vec3 top = C3(.74, .67, .52) * (.86 + .2 * fbm(vWp.xz * .02));
    vec3 dc = mix(face, top, flatness);
    float pxd = length(fwidth(vWp.xz));
    dc *= 1. + .14 * (vn(vWp.xz * .8) - .5) * (1. - smoothstep(.7, 3.2, pxd));
    diffuseColor.rgb = mix(C3(.74, .68, .54) * (.88 + .2 * fbm(vWp.xz * .028 + 31.)), dc, smoothstep(.3, 4., hh));`,
};

export function terrain(kind: Kind, params: THREE.MeshLambertMaterialParameters = {}, defines: Record<string, string> = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  const land = kind === "land";
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec3 vWn; varying vec2 vUv2;" + (land ? "\nattribute vec4 aSurf; attribute float aWet; attribute vec4 aPit; varying vec4 vSurf; varying float vWet; varying vec4 vPit;" : ""))
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWp = (modelMatrix * wp4).xyz;
        vWn = normalize(mat3(modelMatrix) * objectNormal);
        vUv2 = uv;` + (land ? "\nvSurf = aSurf; vWet = aWet; vPit = aPit;" : "")
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + Object.entries(defines).map(([k, v]) => `#define ${k} ${v}\n`).join("") + (land ? PIT_DEFS + "varying vec4 vSurf; varying float vWet; varying vec4 vPit;\n" : "") + NOISE)
      .replace("#include <color_fragment>", `#include <color_fragment>\n{ ${BODY[kind]}\n}\ndiffuseColor.rgb *= 1. - .2 * cloud(vWp);`);
    // the land is lit with its small relief, and the pit with its true bench geometry, whatever the mesh under it can carry
    if (land) sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      { vec3 nW = normalize(mix(normalize(vWn) + gTilt, gPitN + gTilt * .5, gPitW)); normal = normalize((viewMatrix * vec4(nW, 0.)).xyz); }`);
  };
  m.customProgramCacheKey = () => "terrain-" + kind + Object.keys(defines).join("");
  return m;
}
