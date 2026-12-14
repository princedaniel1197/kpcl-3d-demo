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
  const wide = ch === 0;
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
      <Tag show={ch === 2} at={corridorTag} h={30}><Chip tone="sys">Pit geofence · haul road</Chip></Tag>
      {KM.map((k) => <Tag key={k.n} show={ch === 2} at={k.at} h={16}><Chip tone="quiet">{k.n} km</Chip></Tag>)}
      <Tag show={ch === 5} at={sidingWb} h={40}><Chip tone="sys">Majri weighbridges · full in, empty out</Chip></Tag>
      <Tag show={ch === 6} at={[sidingMid.x, sidingMid.y]} h={40}><Chip tone="sys">Stockyard · weighed in − railway receipts out</Chip></Tag>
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
  const inFence = useDerived(() => clock.t >= T4.tag), body = useDerived(() => clock.t >= T4.bodyUp), empty = useDerived(() => clock.t >= T4.empty);
  return (
    <>
      <Tag show={on} at={yardPt(YARD.gate, LANE_V)} h={44}><Chip tone={inFence ? "ok" : "plain"}>{inFence ? "Entered the crusher geofence ✓" : "Crusher geofence"}</Chip></Tag>
      <Tag show={on} at={yardPt(YARD.hopper + 34, LANE_V - 22)} h={12}><Chip tone={body ? "ok" : "plain"}>{body ? "Body raised at the hopper ✓" : "Hopper"}</Chip></Tag>
      <Tag show={on && body} follow={HERO} up={40}><Chip tone={empty ? "ok" : "sys"}>{empty ? "Load sensor: empty · trip closed ✓" : "Unloading"}</Chip></Tag>
    </>
  );
}
void Weigh;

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
      <Tag show={sys && road && !(k === 1 && st >= 2)} follow={THIEF_ID}><Chip tone={st >= 1 ? "bad" : "sys"}>{reg}{st >= 1 && k === 0 ? " · outside the pit geofence" : ""}</Chip></Tag>
      <Tag show={sys && k === 1 && st >= 2} follow={THIEF_ID} up={74}><Chip tone="warn">GPS lost · hidden tracker still alive · jammer</Chip></Tag>
      <Tag show={road} at={[2990, -470]} h={10}><Chip tone="quiet">Haul route to crusher</Chip></Tag>
      <Tag show={road} at={[3470, -1190]} h={10}><Chip tone="quiet">Village road</Chip></Tag>
      {/* 3 ballast */}
      <Tag show={sys && k === 3} at={yardPt(YARD.wbOut, LANE_V - 20)} h={34}><Chip tone={bal === 2 ? "bad" : "sys"}>{bal === 2 ? "Empty in 14.1 t · empty out of Majri 12.5 t" : bal === 1 ? "RFID tag read · weighed empty 14.1 t" : "Crusher entry weighbridge · empty"}</Chip></Tag>
      <Tag show={on && !sys && k === 3} at={yardPt(YARD.wbOut, LANE_V - 20)} h={34}><Chip tone="quiet">Empty weight taken once, never compared</Chip></Tag>
      <Tag show={on && k === 3} follow={THIEF_ID} up={40}><Chip tone="quiet">{reg} · ballast under a sheet</Chip></Tag>
      {/* 4 duplicate pass */}
      <Tag show={on && k === 4} follow={THIEF_ID} up={40}><Chip tone={dup >= 1 ? "ok" : "plain"}>{reg}{dup >= 1 ? " · full out 41.2 t" : ""}</Chip></Tag>
      <Tag show={on && k === 4 && dup === 2} at={EXIT_AT} h={52}><Chip tone={sys ? "bad" : "quiet"}>{sys ? "Majri: 38.9 t in · 2.3 t short" : "Majri weight not compared"}</Chip></Tag>
    </>
  );
}

function Close() {
  const on = useStore((s) => s.chapter) === CLOSE;
  const road = useDerived(() => clock.t > 1.5), pit = useDerived(() => clock.t > 6);
  return (
    <>
      <Tag show={on && pit} at={[FACE[0] - 40, FACE[1] + 60]} h={50}><Chip tone="sys">Pit geofence · every tipper: GPS tracker, load sensor, body-up sensor</Chip></Tag>
      <Tag show={on && pit} at={yardPt(60, 200)} h={80}><Chip tone="sys">Crusher geofence · trip closes at the hopper</Chip></Tag>
      <Tag show={on && road} at={EXIT_AT} h={60}><Chip tone="sys">Crusher · 2 weighbridges: empty in, full out</Chip></Tag>
      <Tag show={on && road} at={[roadMid.x, roadMid.y + 200]} h={20}><Chip tone="sys">Road to Majri · tracked · RFID tag on every road truck</Chip></Tag>
      <Tag show={on && road} at={sidingWb} h={50}><Chip tone="sys">Majri · 2 weighbridges: full in, empty out · stockyard balance</Chip></Tag>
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
      <Tag show={ch === 5} follow={HERO_ROAD}><Chip tone={road === 2 ? "ok" : "sys"}>{rd.reg}{road === 2 ? " · weighed in at Majri ✓" : road === 1 ? " · tracked on the road" : ""}</Chip></Tag>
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
      <Tag show={on} flat at={[RTPS_AT[0] - 560, RTPS_AT[1] + 120]} h={120}><Chip tone={a ? "ok" : "plain"}>RTPS · Raichur{a ? " · rake received ✓" : ""}</Chip></Tag>
      <Tag show={on} flat at={[BTPS_AT[0] - 520, BTPS_AT[1] - 260]} h={120}><Chip tone={b ? "ok" : "plain"}>BTPS · Ballari{b ? " · rake received ✓" : ""}</Chip></Tag>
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
  const P = TB.pit, I = TB.intake, D = TB.dispatch, J = TB.majri;
  const hero = truckInfo(HERO), rd = truckInfo(HERO_ROAD);
  return (
    <>
      {/* 1 loading face */}
      <BL stop="pit" pos={at("load")} f={() => seen("load") && ["plain", "Load sensor · axle"]} />
      <BL stop="pit" pos={at("gps")} f={() => seen("gps") && ["plain", "GPS tracker"]} />
      <BL stop="pit" pos={at("body")} f={() => seen("body") && ["plain", "Body-up sensor · hinge"]} />
      <BL stop="pit" at={B.zone} h={30} f={(l) => l > P.leave - 0.6 && ["sys", "Loading zone · geofence"]} />
      <BL stop="pit" follow={HERO} up={36} f={(l) => l >= P.open && ["ok", `${hero.reg} · trip opened ✓`]} />
      {/* 3 haul */}
      <BL stop="haul" follow={HERO} up={36} f={() => ["sys", "Coal · to the crusher"]} />
      <BL stop="haul" follow={WASTE_ID} up={40} f={(l) => (l >= TB.haul.tipped ? ["ok", "Waste unloaded here ✓"] : ["plain", "Waste rock · to the dump"])} />
      <BL stop="haul" at={B.dump} h={10} f={() => ["sys", "Dump · inside the pit geofence"]} />
      <BL stop="haul" at={B.corridor} h={20} f={() => ["sys", "Pit geofence · haul road"]} />
      {/* crusher hopper */}
      <BL stop="crusher-intake" at={A.GATE_AT} h={44} f={(l) => l < 4 && (l >= 1.2 ? ["ok", "Entered the crusher geofence ✓"] : ["plain", "Crusher geofence"])} />
      <BL stop="crusher-intake" at={B.hopperReader} h={26} f={(l) => l > 4.4 && l < 11.6 && (l >= I.bodyUp ? ["ok", "Body raised at the hopper ✓"] : ["plain", "Hopper"])} />
      <BL stop="crusher-intake" follow={HERO} up={38} f={(l) => l >= I.pour1 + 0.4 && ["ok", "Load sensor: empty · trip closed ✓"]} />
      {/* 10 dispatch */}
      <BL stop="dispatch" at={B.dReader} h={27} f={(l) => l < D.leave + 0.8 && (l >= D.tag ? ["ok", "RFID tag read ✓"] : ["plain", "RFID reader"])} />
      <BL stop="dispatch" at={B.dDeck} h={18} f={(l) => l < D.control - 0.4 && (l >= D.pass ? ["ok", "Empty in 12.5 t · full out 41.2 t · 28.7 t ✓"] : l >= D.weighed ? ["ok", "Full · 41.2 t ✓"] : l > D.weigh0 ? ["plain", `Weighing · ${count(l, D.weigh0, D.weighed - 0.2, 41.2)} t`] : ["plain", "Exit weighbridge · full out"])} />
      <BL stop="dispatch" follow={HERO_ROAD} up={38} f={(l) => l >= D.pass && l < 10.8 && ["ok", `${rd.reg} · trip RT-4410`]} />
      <BL stop="dispatch" at={A.CONTROL_AT} h={34} f={(l) => l >= D.control - 0.8 && ["sys", "Control room"]} />
      {/* 11 road */}
      {B.fixes.map((p, i) => <BL key={i} stop="road" at={p} h={128} f={(l) => l >= TB.road.fix[i] && ["sys", `${["09:16", "09:23", "09:30", "09:37"][i]} · on route · body down`]} />)}
      <BL stop="road" follow={HERO_ROAD} up={60} f={() => ["plain", rd.reg]} />
      {/* Majri */}
      <BL stop="majri" at={B.mReader} h={27} f={(l) => l < J.yard - 0.2 && (l >= J.tag ? ["ok", "RFID tag read ✓"] : ["plain", "RFID reader"])} />
      <BL stop="majri" at={B.mDeck} h={18} f={(l) => l < J.yard - 0.2 && (l >= J.diff ? ["ok", "Sent 28.7 t · received 28.7 t · 0.0 t short ✓"] : l >= J.weighed ? ["ok", "Full in · 41.2 t ✓"] : l > J.weigh0 ? ["plain", `Weighing · ${count(l, J.weigh0, J.weighed - 0.2, 41.2)} t`] : ["plain", "Entry weighbridge · full in"])} />
      <BL stop="majri" at={B.moDeck} h={18} f={(l) => l < J.yard - 0.2 && (l >= 3.6 ? ["ok", "Empty out · 12.5 t ✓"] : ["quiet", "Exit weighbridge · empty out"])} />
      <BL stop="majri" at={A.STOCK_LOOK} h={26} f={(l) => (l >= J.balance ? ["ok", "4,120 t in − 3,950 t out = +170 t today ✓"] : l >= J.fence ? ["sys", "Railway receipts out · 3,950 t"] : l >= J.bays ? ["sys", "Weighed in today · 4,120 t"] : null)} />
    </>
  );
}
void K; void STRANGER_ID; void imwb; void imwbTag;

export default function Labels() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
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
