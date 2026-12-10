"use client";
/** Every label pinned to the 3D scene. Plain DOM; positions come from one projection pass per frame (lib/labels). */
import { useEffect, useRef } from "react";
import type * as THREE from "three";
import { FACE, IMWB_D, LANE_V, MAPPED_KM, PIT, RAKE, ROAD, SIDING_WB_D, SPUR, W, YARD, ZONE_R, groundH, ramp, yardPt, type V2 } from "../lib/geo";
import { DATA, LAKES } from "../lib/terrainData";
import { labels, type LabelRec } from "../lib/labels";
import { HERO, HERO_ROAD, T4, T5, T6, TS, T_OPEN, THIEF_ID, nightT, truckInfo, wagonsWeighed } from "../lib/sim";
import { T_SHALE } from "../lib/chapters";
import { CLOSE, INDIA, NIGHT, clock, useDerived, useLive, useStore } from "../lib/story";
import * as A from "../lib/anchors";
import { STRANGER_ID, TB, WAGON_NO, WASTE_ID, roadTourD, stopL, type Slug } from "../lib/buildTour";
import { DUG_MAX, DUG_RAMP, PT } from "../scene/BuildTour";
import { truckPoint } from "../scene/Actors";
import * as K from "../scene/kitBuild";
import { truckPose } from "../scene/Actors";
import { BTPS_AT, CITIES, MAP, MINE_AT, RTPS_AT } from "../scene/India";
import { CONTROL_AT, DRONE_AT, EXIT_AT, FIBRE_TAG, GATES, RADARS, SAMPLER_AT, TRENCHES, camPole, lastFix } from "../scene/System";

type Tone = "plain" | "sys" | "bad" | "ok" | "warn" | "quiet";
const Chip = ({ children, tone = "plain" }: { children: React.ReactNode; tone?: Tone }) => <div className={`chip chip-${tone}`}>{children}</div>;

/** at = fixed world point [x, y(north)], h metres above the ground there (flat: h is absolute, for the regional map); follow = a truck id to ride above. */
function Tag({ show, at, h = 0, flat, follow, up = 34, pos, children }: { show: boolean; at?: V2; h?: number; flat?: boolean; follow?: number; up?: number; pos?: (out: THREE.Vector3) => void; children: React.ReactNode }) {
  const rec = useRef<LabelRec | null>(null);
  const cfg = useRef({ at, h, flat, follow, up, pos, g: NaN });
  if (cfg.current.at !== at) cfg.current.g = NaN;
  cfg.current = { at, h, flat, follow, up, pos, g: cfg.current.g };
  useEffect(() => () => { if (rec.current) labels.delete(rec.current); }, []);
  if (rec.current) rec.current.show = show;
  return (
    <div
      className="tagw"
      ref={(el) => {
        if (!el || rec.current) return;
        rec.current = {
          el, show, x: NaN, y: NaN,
          pos: (out: THREE.Vector3) => {
            const c = cfg.current;
            if (c.pos) c.pos(out);
            else if (c.follow != null) { const p = truckPose(c.follow); out.set(p.x, p.h + c.up, -p.y); }
            else { if (Number.isNaN(c.g)) c.g = c.flat ? 0 : groundH(c.at!); out.set(c.at![0], c.g + c.h, -c.at![1]); }
          },
        };
        labels.add(rec.current);
      }}
    >
      <div className="tag" data-show={show}>{children}</div>
    </div>
  );
}

// kilometre marks along the drawn haul route (its drawn length, not the account of "about five kilometres")
const KM = [1, 2, 3, 4].filter((n) => n * 1000 < PIT.total - 150).map((n) => { const p = PIT.at(n * 1000, -52); return { n, at: [p.x, p.y] as V2 }; });
const corridorTag: V2 = (() => { const p = PIT.at(PIT.total * 0.68, 70); return [p.x, p.y] as V2; })();
const routeTag: V2 = (() => { const p = PIT.at(PIT.total * 0.52, -120); return [p.x, p.y] as V2; })();
const PLACES = DATA.places.filter((p) => ["Baranj Mokasa", "Barang Mokasa", "Kiloni", "Kadholi", "Kesurli", "Chalbardi", "Kondha", "Manora", "Bhadravati"].includes(p.n) || (p.n === "Majari" && p.k === "village"));
const lakeTag: V2 = [(LAKES[0].o.x0 + LAKES[0].o.x1) / 2 - 30, (LAKES[0].o.y0 + LAKES[0].o.y1) / 2 + 120];
const zoneTag: V2 = (() => { const p = PIT.at(ZONE_R + 4, 46); return [p.x, p.y] as V2; })();
const roadMid = ROAD.at(ROAD.total * 0.55), sidingMid = SPUR.at(SPUR.total * 0.5);
const sidingWb: V2 = (() => { const p = ROAD.at(SIDING_WB_D, -40); return [p.x, p.y] as V2; })();
const imwbTag: V2 = (() => { const p = RAKE.at(IMWB_D, -30); return [p.x, p.y] as V2; })();
const imwb = RAKE.at(IMWB_D);
const faceTag: V2 = [FACE[0] + 40, FACE[1] + 40];

function Mine() {
  const ch = useStore((s) => s.chapter);
  const phase = useStore((s) => s.phase);
  const wide = ch === 0 || (ch === CLOSE && phase === 0);
  return (
    <>
      <Tag show={wide} at={[3800, -700]} h={20}><Chip>Working pit</Chip></Tag>
      <Tag show={ch === 0} at={lakeTag} h={-6}><Chip tone="quiet">Old pit, flooded</Chip></Tag>
      <Tag show={wide || ch === 2} at={yardPt(0, 150)} h={70}><Chip>Coal handling plant <span className="opacity-60">· crusher</span></Chip></Tag>
      {PLACES.map((p) => <Tag key={p.n + p.p[0]} show={ch === 0 || ch === 5} at={p.p} h={18}><div className="place-name">{p.n === "Majari" ? "Majri" : p.n}</div></Tag>)}
      <Tag show={wide} at={[sidingMid.x, sidingMid.y]} h={40}><Chip>Majri siding</Chip></Tag>
      <Tag show={ch === 0} at={[W.lease[1][0] - 900, W.lease[1][1] + 40]}><Chip tone="quiet">Mining lease boundary</Chip></Tag>
      <Tag show={ch === 0} at={[-3560, 1500]}><Chip tone="quiet">Rail to Karnataka ↗</Chip></Tag>
      <Tag show={ch === 0} at={faceTag} h={46}><Chip tone="quiet">Loading face</Chip></Tag>
      <Tag show={ch === 0} at={routeTag}><Chip tone="sys">Haul route, face to crusher</Chip></Tag>
      <Tag show={ch === 5} at={[roadMid.x, roadMid.y + 260]}><Chip tone="quiet">Mapped road {MAPPED_KM.toFixed(2)} km · ILMS 11.5 km</Chip></Tag>
      <Tag show={ch === 1} at={zoneTag} h={30}><Chip tone="sys">Loading zone · set by GPS</Chip></Tag>
      <Tag show={ch === 2} at={corridorTag} h={30}><Chip tone="sys">Allowed corridor</Chip></Tag>
      {KM.map((k) => <Tag key={k.n} show={ch === 2} at={k.at} h={16}><Chip tone="quiet">{k.n} km</Chip></Tag>)}
      <Tag show={ch === 5} at={sidingWb} h={40}><Chip tone="sys">Siding weighbridge</Chip></Tag>
      <Tag show={ch === 6} at={imwbTag} h={46}><Chip tone="sys">In-motion weighbridge</Chip></Tag>
    </>
  );
}

function Weigh({ at, total, label }: { at: number; total: number; label: string }) {
  // 0 = waiting, 1 = counting up, 2 = done
  const st = useDerived(() => (clock.t >= at ? 2 : clock.t > at - 1.7 ? 1 : 0));
  const num = useLive<HTMLSpanElement>((el) => { el.textContent = (total * ramp(clock.t, at - 1.7, at - 0.2)).toFixed(1); });
  return (
    <Chip tone={st === 2 ? "ok" : "plain"}>
      <span style={{ display: st === 0 ? "inline" : "none" }}>{label}</span>
      <span style={{ display: st === 1 ? "inline" : "none" }}>Weighing · <span ref={num} /> t</span>
      <span style={{ display: st === 2 ? "inline" : "none" }}>{label.startsWith("Weighbridge · empty") ? "Empty" : "Full"} · {total.toFixed(1)} t ✓</span>
    </Chip>
  );
}
function Crusher() {
  const on = useStore((s) => s.chapter) === 3;
  const tag = useDerived(() => clock.t >= T4.tag), body = useDerived(() => clock.t >= T4.bodyUp), shale = useDerived(() => clock.t > T_SHALE);
  return (
    <>
      <Tag show={on} at={yardPt(YARD.gate, LANE_V)} h={44}><Chip tone={tag ? "ok" : "plain"}>{tag ? "Tag read ✓" : "Gate · tag reader"}</Chip></Tag>
      <Tag show={on} at={yardPt(YARD.wbIn, LANE_V - 20)} h={34}><Weigh at={T4.full} total={31.2} label="Weighbridge · no operator" /></Tag>
      <Tag show={on} at={yardPt(YARD.hopper + 34, LANE_V - 22)} h={12}><Chip tone={body ? "ok" : "plain"}>{body ? "Body raised at hopper ✓" : "Hopper"}</Chip></Tag>
      <Tag show={on} at={yardPt(YARD.wbOut, LANE_V - 20)} h={34}><Weigh at={T4.empty} total={12.5} label="Weighbridge · empty" /></Tag>
      <Tag show={on && shale} at={SAMPLER_AT} h={62}><Chip tone="sys">Automatic sampler on the belt</Chip></Tag>
    </>
  );
}

function Night() {
  const ch = useStore((s) => s.chapter);
  const mode = useStore((s) => s.mode);
  const k = useStore((s) => s.scenario);
  const on = ch === NIGHT, sys = on && mode === "system", road = on && k <= 1;
  const nt = nightT(k);
  // road scenarios: 0 on route, 1 off route, 2 dark, 3 camera read
  const st = useDerived(() => (clock.t > T5.cam ? 3 : clock.t >= nt.dark ? 2 : clock.t > nt.off ? 1 : 0));
  const weighed = useDerived(() => clock.t > TS.shaleWeigh), flagged = useDerived(() => clock.t > TS.shaleFlag);
  const bal = useDerived(() => (clock.t > TS.ballastFlag ? 2 : clock.t > TS.ballastOn ? 1 : 0));
  const dup = useDerived(() => (clock.t > TS.dupRefused ? 2 : clock.t > TS.dupPass ? 1 : 0));
  const reg = truckInfo(THIEF_ID).reg;
  return (
    <>
      {/* 0 diverted truck, 1 jammer */}
      <Tag show={sys && k === 1 && st >= 2} at={lastFix} h={64}><Chip tone="bad">Last GPS fix · 02:40:11</Chip></Tag>
      <Tag show={sys && road} at={camPole.at} h={46}><Chip tone={st >= 3 ? "bad" : "sys"}>{st >= 3 ? (k === 1 ? "No tag · camera records the truck" : `Tag read: ${reg} · on camera`) : "Village crossing camera"}</Chip></Tag>
      <Tag show={sys && road && !(k === 1 && st >= 2)} follow={THIEF_ID}><Chip tone={st >= 1 ? "bad" : "sys"}>{reg}{st >= 1 && k === 0 ? " · off route" : ""}</Chip></Tag>
      <Tag show={sys && k === 1 && st >= 2} follow={THIEF_ID} up={74}><Chip tone="warn">GPS lost · hidden tracker still alive · jammer</Chip></Tag>
      <Tag show={road} at={[2990, -470]} h={10}><Chip tone="quiet">Haul route to crusher</Chip></Tag>
      <Tag show={road} at={[3470, -1190]} h={10}><Chip tone="quiet">Village road</Chip></Tag>
      {/* 2 shale */}
      <Tag show={on && k === 2} at={yardPt(YARD.wbIn, LANE_V - 20)} h={34}><Chip tone={weighed ? "ok" : "plain"}>{weighed ? "Full · 31.2 t · in order ✓" : "Weighbridge"}</Chip></Tag>
      <Tag show={sys && k === 2} at={SAMPLER_AT} h={62}><Chip tone={flagged ? "bad" : "sys"}>{flagged ? "Sampler: not coal" : "Automatic sampler on the belt"}</Chip></Tag>
      <Tag show={on && !sys && k === 2} at={SAMPLER_AT} h={62}><Chip tone="quiet">No quality check today</Chip></Tag>
      <Tag show={on && k === 2} follow={THIEF_ID} up={40}><Chip tone="quiet">{reg} · grey rock on board</Chip></Tag>
      {/* 3 ballast */}
      <Tag show={sys && k === 3} at={yardPt(YARD.wbOut, LANE_V - 20)} h={34}><Chip tone={bal === 2 ? "bad" : "sys"}>{bal === 2 ? "Empty 14.1 t · on record 12.5 t" : bal === 1 ? "Random empty re-weigh…" : "Weighbridge · empty"}</Chip></Tag>
      <Tag show={on && !sys && k === 3} at={yardPt(YARD.wbOut, LANE_V - 20)} h={34}><Chip tone="quiet">Empty weight taken once, never re-checked</Chip></Tag>
      <Tag show={on && k === 3} follow={THIEF_ID} up={40}><Chip tone="quiet">{reg} · ballast under a sheet</Chip></Tag>
      {/* 4 duplicate pass */}
      <Tag show={on && k === 4} follow={THIEF_ID} up={40}><Chip tone={dup >= 1 ? "ok" : "plain"}>{reg}{dup >= 1 ? " · pass issued 09:14" : ""}</Chip></Tag>
      <Tag show={on && k === 4 && dup === 2} at={EXIT_AT} h={52}><Chip tone={sys ? "bad" : "warn"}>{sys ? "Second pass 09:19: refused" : "Second pass 09:19: issued"}</Chip></Tag>
    </>
  );
}

function Close() {
  const ch = useStore((s) => s.chapter);
  const phase = useStore((s) => s.phase);
  const on = ch === CLOSE;
  const p1 = on && phase === 1, p2 = on && phase === 2, p3 = on && phase === 3;
  const mid = PIT.at(PIT.total * 0.62, 60);
  return (
    <>
      <Tag show={p1} at={EXIT_AT} h={60}><Chip tone="sys">Crusher dispatch gate · control room</Chip></Tag>
      <Tag show={p1} at={[roadMid.x, roadMid.y + 200]} h={20}><Chip tone="sys">Road to Majri · one pass per trip, tracking checked</Chip></Tag>
      <Tag show={p1} at={sidingWb} h={50}><Chip tone="sys">Majri gate · two weighbridges · fenced yard in bays</Chip></Tag>
      <Tag show={p1} at={imwbTag} h={56}><Chip tone="sys">In-motion weighbridge · wagon number reader</Chip></Tag>
      <Tag show={p2} at={[FACE[0] - 40, FACE[1] + 60]} h={50}><Chip tone="sys">Loading zone · GPS</Chip></Tag>
      <Tag show={p2} at={yardPt(60, 200)} h={80}><Chip tone="sys">Crusher checkpoint · two weighbridges, hopper reader, sampler</Chip></Tag>
      <Tag show={p2} follow={12} up={170}><Chip tone="sys">On every tipper: tag, GPS, body sensor</Chip></Tag>
      <Tag show={p2} at={GATES[0].at} h={60}><Chip tone="sys">Gated exit · barrier, camera, tag reader</Chip></Tag>
      <Tag show={p2} at={camPole.at} h={50}><Chip tone="sys">Camera at village crossing</Chip></Tag>
      <Tag show={p3} at={[RADARS[0][0] + 90, RADARS[0][1] - 260]} h={20}><Chip tone="sys">Pilot mast · ground radar + heat camera</Chip></Tag>
      <Tag show={p3} at={FIBRE_TAG} h={10}><Chip tone="sys">Buried fibre · 2 km pilot</Chip></Tag>
      <Tag show={p3} at={DRONE_AT} h={A.TETHER_H + 46}><Chip tone="sys">Tethered drone</Chip></Tag>
      <Tag show={p3} follow={12} up={60}><Chip tone="sys">Backup tracker on a share of tippers</Chip></Tag>
    </>
  );
}

function Heroes() {
  const ch = useStore((s) => s.chapter);
  const opened = useDerived(() => clock.t > T_OPEN);
  const road = useDerived(() => (clock.t > T6.recv ? 2 : clock.t > T6.pass ? 1 : 0));
  const weighing = useDerived(() => { const n = wagonsWeighed(6, clock.t); return n > 0 && n < 58; });
  const n = useLive<HTMLSpanElement>((el) => { el.textContent = String(wagonsWeighed(6, clock.t)); });
  const hero = truckInfo(HERO), rd = truckInfo(HERO_ROAD);
  return (
    <>
      <Tag show={(ch === 1 && opened) || ch === 2} follow={HERO}><Chip tone="sys">{hero.reg}</Chip></Tag>
      <Tag show={ch === 5} follow={HERO_ROAD}><Chip tone={road === 2 ? "ok" : "sys"}>{rd.reg}{road === 2 ? " · received ✓" : road === 1 ? " · pass issued" : ""}</Chip></Tag>
      <Tag show={ch === 6 && weighing} at={[imwb.x, imwb.y]} h={30}><Chip tone="ok">Wagon <span ref={n} /> weighed</Chip></Tag>
    </>
  );
}

function Map() {
  const on = useStore((s) => s.chapter) === INDIA;
  const a = useDerived(() => clock.t > 8.5), b = useDerived(() => clock.t > 14.2);
  return (
    <>
      {CITIES.map(([name, p]) => <Tag key={name} show={on} flat at={[p[0], p[1] - 90]} h={34}><Chip tone="quiet">{name}</Chip></Tag>)}
      <Tag show={on} flat at={[MINE_AT[0] - 520, MINE_AT[1] + 40]} h={60}><Chip tone="sys">Baranj mine · Majri siding</Chip></Tag>
      <Tag show={on} flat at={[RTPS_AT[0] - 560, RTPS_AT[1] + 120]} h={120}><Chip tone={a ? "ok" : "plain"}>RTPS · Raichur{a ? " · rake received, wagons tippled ✓" : " · wagon tippler"}</Chip></Tag>
      <Tag show={on} flat at={[BTPS_AT[0] - 520, BTPS_AT[1] - 260]} h={120}><Chip tone={b ? "ok" : "plain"}>BTPS · Ballari{b ? " · rake received, wagons tippled ✓" : " · wagon tippler"}</Chip></Tag>
      <Tag show={on} flat at={MAP(75.55, 15.95)} h={40}><div className="map-name">Karnataka</div></Tag>
      <Tag show={on} flat at={MAP(75.9, 19.6)} h={40}><div className="map-name">Maharashtra</div></Tag>
      <Tag show={on} flat at={MAP(79.9, 18.2)} h={40}><Chip tone="quiet">about 700 km by rail</Chip></Tag>
    </>
  );
}

// ---------- the build tour ----------
type R = [Tone, string] | null | false | undefined;
/** A label that belongs to one build stop. f(l) gives its tone and text at stop-local time l, or nothing to hide it. */
function BL({ stop, at, h = 0, flat, follow, up, pos, f }: { stop: Slug; at?: V2; h?: number; flat?: boolean; follow?: number; up?: number; pos?: (out: THREE.Vector3) => void; f: (l: number) => R }) {
  const v = useDerived(() => { const l = stopL(stop); if (l < 0) return ""; const r = f(l); return r ? `${r[0]}|${r[1]}` : ""; });
  const last = useRef("plain|");
  if (v) last.current = v;
  const k = last.current.indexOf("|");
  return <Tag show={!!v} at={at} h={h} flat={flat} follow={follow} up={up} pos={pos}><Chip tone={last.current.slice(0, k) as Tone}>{last.current.slice(k + 1)}</Chip></Tag>;
}
const at = (k: string) => (o: THREE.Vector3) => { o.copy(PT[k]); };
const seen = (k: string) => PT[k].y > -1e4;
const count = (l: number, t0: number, t1: number, total: number) => (total * ramp(l, t0, t1)).toFixed(1);
const ahead = (id: number, fwd: number, upY: number) => (o: THREE.Vector3) => { truckPoint(truckPose(id), fwd, upY, 0, o); };
const B = (() => {
  const g = A.EXIT_GATE, d = A.DISPATCH, m = A.MAJRI_IN, mo = A.MAJRI_OUT, im = A.IMWB, T = A.TIPPLER;
  const tip = (a: number, b: number): V2 => A.local(T, a, b);
  return {
    zone: ((p) => [p.x, p.y] as V2)(PIT.at(ZONE_R + 4, 46)),
    corridor: ((p) => [p.x, p.y] as V2)(PIT.at(A.BACKUP_D0 - 420, -30)),
    dump: [A.DUMP.c[0] + 150, A.DUMP.c[1] - 20] as V2,
    gatePole: A.GATE_POLE, crossPole: A.CROSSING_POLE.at,
    fibreCab: [A.FIBRE.cab[0] + Math.sin(A.FIBRE.ang) * 9 - Math.cos(A.FIBRE.ang) * 20, A.FIBRE.cab[1] - Math.cos(A.FIBRE.ang) * 9 - Math.sin(A.FIBRE.ang) * 20] as V2,
    fibreOpen: [A.FIBRE.open[0] - Math.sin(A.FIBRE.ang) * 18, A.FIBRE.open[1] + Math.cos(A.FIBRE.ang) * 18] as V2,
    thermal: [A.PILOT_MAST[0] - 30, A.PILOT_MAST[1] + 4] as V2,
    hopperReader: yardPt(A.HOPPER_READER[0], A.HOPPER_READER[1] + 6),
    dReader: A.local(d, 28, 13), dDeck: A.local(d, -8, -20), dBar: A.local(d, 44, 4),
    mReader: A.local(m, 29, 12), mDeck: A.local(m, -10, -22), moDeck: A.local(mo, 6, -24),
    cctv: A.CCTV[0].at,
    imScale: A.local(im, -30, -30), imCam: A.local(im, 34, -30), imMid: A.local(im, 0, 34),
    fixes: TB.road.fix.map((t) => { const p = ROAD.at(roadTourD(t)); return [p.x, p.y] as V2; }),
    tipReader: tip(-26, 12), tipName: tip(30, 4), tipBoth: tip(70, -34), tipLog: tip(K.TIP_LOG[0] + 6, K.TIP_LOG[1] + 4), tipCam: tip(-4, -12),
    seal: (() => { const p = A.beltAt(A.SAMPLER_F); return yardPt(p[0] - 12, p[1] - 10); })(),
    mDeckR: A.local(m, -10, 24),
    fence: ((p) => [p.x, p.y] as V2)(SPUR.at(A.FENCE_D[1] - 140, A.FENCE_OFF[1])), net: ((p) => [p.x, p.y] as V2)(SPUR.at(A.FENCE_D[0] + 220, A.NET_OFF)),
    rtps: [A.MAP_RTPS[0] - 560, A.MAP_RTPS[1] + 120] as V2, btps: [A.MAP_BTPS[0] + 760, A.MAP_BTPS[1] + 380] as V2, majri: [MINE_AT[0] - 520, MINE_AT[1] + 40] as V2,
  };
})();
const DECK_H = A.MAP_H + A.TIPPLER_DECK;
function Build() {
  const P = TB.pit, C = TB.crossings, F = TB.fibre, M = TB.mast, I = TB.intake, Bt = TB.belt, D = TB.dispatch, J = TB.majri, Rk = TB.rake, Pl = TB.plants;
  const heat = useDerived(() => stopL("mast") >= M.lock + 0.3);
  const legend = useDerived(() => stopL("survey") >= TB.survey.fill0 + 0.3);
  const hero = truckInfo(HERO), rd = truckInfo(HERO_ROAD);
  return (
    <>
      {/* 1 loading face */}
      <BL stop="pit" pos={at("tag")} f={() => seen("tag") && ["plain", "Windscreen tag"]} />
      <BL stop="pit" pos={at("gps")} f={() => seen("gps") && ["plain", "GPS tracker"]} />
      <BL stop="pit" pos={at("body")} f={() => seen("body") && ["plain", "Body-up sensor"]} />
      <BL stop="pit" at={B.zone} h={30} f={(l) => l > P.leave - 0.6 && ["sys", "Loading zone · set by GPS"]} />
      <BL stop="pit" follow={HERO} up={36} f={(l) => l >= P.open && ["ok", `${hero.reg} · trip opened ✓`]} />
      {/* 2 survey */}
      <BL stop="survey" pos={at("sdrone")} f={(l) => l < TB.survey.fly1 + 1.2 && ["plain", "Survey drone"]} />
      <BL stop="survey" at={[A.SURVEY.dugAt[0] + 60, A.SURVEY.dugAt[1] - 150]} h={30} f={(l) => (l >= TB.survey.done ? ["ok", "41,300 m³ × 1.4 t/m³ ≈ 57,800 t · crusher weighed 57,100 t ✓"] : l >= TB.survey.fill0 ? ["sys", "Dug since last month's survey"] : null)} />
      <BL stop="survey" at={[A.SURVEY.c[0] - 150, A.SURVEY.c[1] - 150]} h={30} f={(l) => l > 1.4 && l < TB.survey.fill0 + 0.6 && ["quiet", l >= TB.survey.build ? "Millions of points · a 3D surface" : "Overlapping photos, pass by pass"]} />
      <Tag show={legend} at={[A.SURVEY.dugAt[0] + 235, A.SURVEY.dugAt[1] - 10]} h={30}>
        <div className="legend"><p>Dug since last survey</p><div className="legend-bar" style={{ background: `linear-gradient(to right, ${DUG_RAMP.join(", ")})` }} /><div className="legend-ends"><span>0 m</span><span>{DUG_MAX} m</span></div><p className="legend-note">Sample data</p></div>
      </Tag>
      {/* 3 haul */}
      <BL stop="haul" follow={HERO} up={36} f={() => ["sys", "Coal · to the crusher"]} />
      <BL stop="haul" follow={WASTE_ID} up={40} f={(l) => (l >= TB.haul.tipped ? ["ok", "Waste unloaded here ✓"] : ["plain", "Waste rock · to the dump"])} />
      <BL stop="haul" at={B.dump} h={10} f={() => ["sys", "Dump zone · set by GPS"]} />
      <BL stop="haul" at={B.corridor} h={20} f={() => ["sys", "Haul corridor"]} />
      {/* 4 exits and crossings */}
      <BL stop="crossings" at={A.TRENCH.at} h={26} f={(l) => l < C.gate + 1.2 && ["plain", "Side track · closed by a trench"]} />
      <BL stop="crossings" at={B.gatePole} h={36} f={(l) => l > C.gate - 1 && l < C.cross + 0.6 && (l >= C.clear ? ["ok", "No open trip · barrier lifts ✓"] : l >= C.cam ? ["sys", "Tag read · camera clip saved"] : l >= C.tag ? ["sys", "Tag read"] : ["plain", "Kept exit · reader, camera, barrier, solar"])} />
      <BL stop="crossings" at={B.crossPole} h={36} f={(l) => l > C.cross - 0.4 && (l >= C.read ? ["bad", "No tag · camera records the vehicle"] : l >= C.noTag ? ["warn", "No tag answers"] : ["plain", "Village crossing · road stays open"])} />
      {/* 5 buried fibre */}
      <BL stop="fibre" at={B.fibreCab} h={30} f={(l) => (l >= F.pulse1 ? ["sys", `Located · ${A.FIBRE.km.toFixed(2)} km along the cable`] : ["plain", "Sensing box at the cable's end"])} />
      <BL stop="fibre" at={B.fibreOpen} h={12} f={() => ["quiet", "Buried fibre · opened here to show it"]} />
      <BL stop="fibre" at={A.FIBRE.hit} h={50} f={(l) => (l >= F.found ? ["bad", "Heavy vehicle crossed here"] : l >= F.hit ? ["warn", "Vibration"] : null)} />
      {/* 6 pilot mast and drone */}
      <BL stop="mast" at={A.PILOT_MAST} h={66} f={(l) => (l >= M.detect ? ["warn", "Radar: something is moving"] : ["sys", "Pilot mast · ground radar"])} />
      <BL stop="mast" pos={at("intruder")} f={(l) => l >= M.detect + 0.3 && ["bad", "Vehicle · off the road"]} />
      <BL stop="mast" pos={at("tdrone")} f={(l) => l >= M.wide + 1 && ["sys", "Tethered drone · hovers for hours"]} />
      <BL stop="mast" at={[A.TETHER[0] - 16, A.TETHER[1] - 14]} h={14} f={(l) => l >= M.wide + 1.6 && ["quiet", "Ground station and cable reel"]} />
      <Tag show={heat} at={B.thermal} h={40}>
        <div className="heat"><div className="heat-view"><span className="heat-truck" /><span className="heat-cab" /><span className="heat-w1" /><span className="heat-w2" /></div><p>Heat view</p></div>
      </Tag>
      {/* 7 backup tracker */}
      <BL stop="backup" pos={at("lora")} f={() => seen("lora") && ["plain", "Hidden backup tracker"]} />
      <BL stop="backup" at={A.GATEWAY} h={52} f={() => ["sys", "Radio gateway"]} />
      <BL stop="backup" pos={ahead(HERO, -6, -9)} f={(l) => (l >= TB.backup.dark ? ["warn", "Both signals lost · investigate"] : ["ok", "GPS and backup · both reporting"])} />
      {/* 8 crusher intake */}
      <BL stop="crusher-intake" at={A.GATE_AT} h={44} f={(l) => l < 2.8 && (l >= I.tag ? ["ok", "Tag read ✓"] : ["plain", "Gate · tag reader"])} />
      <BL stop="crusher-intake" at={yardPt(YARD.wbIn, LANE_V - 20)} h={34} f={(l) => l < 6.6 && (l >= I.full ? ["ok", "Full · 31.2 t ✓"] : l > I.weigh0 ? ["plain", `Weighing · ${count(l, I.weigh0, I.full - 0.2, 31.2)} t`] : ["plain", "Scale 1 · weighs full"])} />
      <BL stop="crusher-intake" at={yardPt(YARD.wbIn, LANE_V + 22)} h={16} f={(l) => l >= I.full + 0.4 && l < 6.6 && ["quiet", "Reading signed · sent to server"]} />
      <BL stop="crusher-intake" at={B.hopperReader} h={26} f={(l) => l > 4.4 && l < 11.6 && (l >= I.bodyUp ? ["ok", "Body raised at the hopper ✓"] : l >= I.reader ? ["sys", "Tag read at the hopper"] : ["plain", "Hopper tag reader"])} />
      <BL stop="crusher-intake" at={yardPt(YARD.wbOut, LANE_V - 20)} h={34} f={(l) => l > 9.6 && (l >= I.closed ? ["ok", "31.2 − 12.5 = 18.7 t received ✓"] : l >= I.empty ? ["ok", "Empty · 12.5 t ✓"] : l > I.weigh1 ? ["plain", `Weighing · ${count(l, I.weigh1, I.empty - 0.2, 12.5)} t`] : ["plain", "Scale 2 · weighs empty"])} />
      {/* 9 product belt */}
      <BL stop="belt" flat at={A.WEIGHER_AT} h={A.WEIGHER_H - 10.5} f={(l) => l < Bt.toSampler + 0.8 && (l >= Bt.weigh ? ["sys", `Belt weigher · shift total ${(3412 + l * 2.3).toFixed(0)} t`] : ["plain", "Belt weigher · load sensors under the belt"])} />
      <BL stop="belt" flat at={A.SAMPLER_AT} h={A.SAMPLER_H + 19} f={(l) => l > Bt.toSampler - 0.8 && l < Bt.bag && (l >= Bt.cut1 ? ["sys", "Cutter sweeps across the belt"] : ["plain", "Automatic sampler"])} />
      <BL stop="belt" flat at={B.seal} h={A.SAMPLER_H - 9} f={(l) => l >= Bt.bag - 0.2 && (l >= Bt.sealed ? ["ok", "Sealed on camera · QR S-0412 ✓"] : ["sys", "Sample bagged under the camera"])} />
      {/* 10 dispatch */}
      <BL stop="dispatch" at={B.dReader} h={27} f={(l) => l < D.leave + 0.8 && (l >= D.cam ? ["ok", "Tag read · camera clip saved ✓"] : l >= D.tag ? ["sys", "Tag read"] : ["plain", "Tag reader and evidence camera"])} />
      <BL stop="dispatch" at={B.dDeck} h={18} f={(l) => l < D.control - 0.4 && (l >= D.refused ? ["warn", "Second pass for this trip: refused"] : l >= D.weighed ? ["ok", "41.2 t gross · 28.7 t of coal ✓"] : l > D.weigh0 ? ["plain", `Weighing · ${count(l, D.weigh0, D.weighed - 0.2, 41.2)} t`] : ["plain", "Existing scale · unmanned kit"])} />
      <BL stop="dispatch" follow={HERO_ROAD} up={38} f={(l) => l >= D.pass && l < 10.8 && ["ok", `${rd.reg} · pass issued`]} />
      <BL stop="dispatch" at={A.CONTROL_AT} h={34} f={(l) => l >= D.control - 0.8 && ["sys", "Control room"]} />
      {/* 11 road */}
      {B.fixes.map((p, i) => <BL key={i} stop="road" at={p} h={128} f={(l) => l >= TB.road.fix[i] && ["sys", `${["09:16", "09:23", "09:30", "09:37"][i]} · on route`]} />)}
      <BL stop="road" follow={HERO_ROAD} up={60} f={() => ["plain", rd.reg]} />
      {/* 12 Majri */}
      <BL stop="majri" at={B.mReader} h={27} f={(l) => l < J.yard - 0.2 && (l >= J.cam ? ["ok", "Tag read · camera clip saved ✓"] : l >= J.tag ? ["sys", "Tag read"] : ["plain", "Tag reader and evidence camera"])} />
      <BL stop="majri" at={B.mDeck} h={18} f={(l) => l < J.yard - 0.2 && (l >= J.diff ? ["ok", "Sent 28.7 t · received 28.7 t · 0.0 t lost ✓"] : l >= J.weighed ? ["ok", "28.7 t of coal ✓"] : l > J.weigh0 ? ["plain", `Weighing · ${count(l, J.weigh0, J.weighed - 0.2, 41.2)} t`] : ["plain", "Scale 1 · arrivals"])} />
      <BL stop="majri" at={B.moDeck} h={18} f={(l) => l < J.yard - 0.2 && ["quiet", "Scale 2 · empties out"]} />
      <BL stop="majri" at={B.cctv} h={34} f={(l) => l >= J.yard - 0.4 && ["sys", "Stockyard camera · 1 of 16"]} />
      <BL stop="majri" at={A.STOCK_LOOK} h={26} f={(l) => l >= J.balance && ["ok", "Stock = opening + received − loaded"]} />
      <BL stop="majri" at={B.mDeckR} h={14} f={(l) => l >= J.weighed + 0.3 && l < J.yard - 0.2 && ["quiet", "Reading signed · sent to server"]} />
      <BL stop="majri" at={A.BAY_AT(A.TOUR_BAY)} h={24} f={(l) => l >= J.bays && ["sys", `Bay ${A.TOUR_BAY} · loaded to rake R-118`]} />
      <BL stop="majri" at={B.fence} h={10} f={(l) => l >= J.fence && ["sys", "Fence · the siding gate is the only way in"]} />
      <BL stop="majri" at={B.net} h={18} f={(l) => l >= J.nets && ["sys", "Wind nets · windward side"]} />
      {/* 13 rake */}
      <BL stop="rake" pos={at("wagon")} f={(l) => (l >= Rk.net ? ["ok", `${WAGON_NO} · 69.5 t from bay ${A.TOUR_BAY} ✓`] : l >= Rk.full ? ["sys", `${WAGON_NO} · full 91.5 t`] : l >= Rk.empty ? ["sys", `${WAGON_NO} · empty 22.0 t`] : ["plain", WAGON_NO])} />
      <BL stop="rake" at={B.imScale} h={9} f={() => ["sys", "In-motion rail scale"]} />
      <BL stop="rake" at={B.imCam} h={12} f={(l) => (l >= Rk.read ? ["ok", `Number read: ${WAGON_NO} ✓`] : ["plain", "Wagon number reader"])} />
      <BL stop="rake" at={B.imMid} h={36} f={(l) => l >= Rk.load0 - 0.2 && l < Rk.out0 + 0.6 && ["sys", `Loaded from bay ${A.TOUR_BAY} · a few hours later`]} />
      {/* 14 plants */}
      <BL stop="plants" flat at={B.majri} h={60} f={(l) => l < Pl.zoom && ["sys", "Majri siding"]} />
      <BL stop="plants" flat at={B.rtps} h={120} f={(l) => l < Pl.zoom && ["plain", "RTPS, Raichur · wagons tippled and weighed"]} />
      <BL stop="plants" flat at={B.btps} h={120} f={(l) => l < Pl.zoom && ["plain", "BTPS, Ballari · wagons tippled and weighed"]} />
      <BL stop="plants" pos={at("tipWagon")} f={(l) => l > Pl.zoom + 0.9 && (l >= Pl.match ? ["ok", `${WAGON_NO} · 69.5 t · matches Majri ✓`] : l >= Pl.empty ? ["sys", `${WAGON_NO} · empty 22.0 t`] : l >= Pl.turn0 ? ["plain", `${WAGON_NO} · emptying`] : l >= Pl.full ? ["sys", `${WAGON_NO} · full 91.5 t`] : ["plain", WAGON_NO])} />
      <BL stop="plants" flat at={B.tipReader} h={DECK_H + 17} f={(l) => l > Pl.zoom + 0.9 && (l >= Pl.read ? ["ok", "Number read ✓"] : ["plain", "Wagon number reader"])} />
      <BL stop="plants" flat at={B.tipName} h={DECK_H - 6} f={(l) => l > Pl.zoom + 0.9 && ["sys", "RTPS tippler · scale built in"]} />
      <BL stop="plants" flat at={B.tipLog} h={DECK_H + 6} f={(l) => l >= Pl.turn0 - 0.2 && l < Pl.back1 + 0.6 && (l >= Pl.turn1 ? ["ok", "Rotation 162° · full turn ✓"] : ["sys", `Rotation ${Math.round(162 * ramp(l, Pl.turn0, Pl.turn1))}°`])} />
      <BL stop="plants" flat at={B.tipCam} h={DECK_H + 26} f={(l) => l > Pl.zoom + 0.9 && (l >= Pl.back1 + 0.2 ? ["ok", "Wagon empty ✓ · photo saved"] : ["plain", "Wagon camera"])} />
      <BL stop="plants" flat at={B.tipBoth} h={DECK_H + 30} f={(l) => l > Pl.zoom + 1.6 && ["quiet", "BTPS, Ballari has its own tippler · same check"]} />
    </>
  );
}
void K; void STRANGER_ID;

/** The survey stop explained as the four steps a survey firm actually follows; the current one is lit. */
const SURVEY_STEPS: [number, string, string][] = [
  [0, "Fly", "The drone flies the pit in parallel passes about 80 m up, taking photos that overlap."],
  [TB.survey.build, "Build", "Software stitches the photos into a 3D surface of the pit, accurate to a few centimetres."],
  [TB.survey.fill0, "Compare", "This month's surface minus last month's gives the volume dug. Colour shows metres dug."],
  [TB.survey.done, "Check", "Volume × coal density = tonnes mined. That is checked against the crusher weighbridge."],
];
function SurveySteps() {
  const step = useDerived(() => { const l = stopL("survey"); if (l < 0) return -1; let i = 0; SURVEY_STEPS.forEach(([t], k) => { if (l >= t) i = k; }); return i; });
  if (step < 0) return null;
  return (
    <div className="steps">
      <p className="steps-h">How a drone survey works</p>
      <ol>
        {SURVEY_STEPS.map(([, h, d], k) => (
          <li key={h} className={k === step ? "on" : k < step ? "done" : ""}><span className="steps-n">{k + 1}</span><span><b>{h}.</b> {d}</span></li>
        ))}
      </ol>
      <p className="legend-note">Sample volumes, for illustration</p>
    </div>
  );
}

export default function Labels() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <SurveySteps />
      <Mine />
      <Crusher />
      <Night />
      <Close />
      <Heroes />
      <Map />
      <Build />
    </div>
  );
}
