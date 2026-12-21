/* Scanner room: a generic PET/CT gantry, table and the phantom in Three.js, with gantry lasers
   projected onto the phantom. Units are cm. Reads ACR.S.room; renders on demand. */
(function () {
  'use strict';
  const T = window.THREE;
  const Y_ISO = 100, LZ = 4, BORE = 35;

  let renderer, scene, camera, root, dyn, host, hudEl;
  let orbit = { th: 0.85, ph: 1.12, r: 330, tx: 0, ty: 92, tz: 45 };
  let ok = false;

  function mat(color, o) { return new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.05 }, o || {})); }

  function buildStatic() {
    scene.add(new T.HemisphereLight(0xdde8f0, 0x20262b, 0.9));
    const d = new T.DirectionalLight(0xffffff, 0.9); d.position.set(150, 300, 250); scene.add(d);
    const d2 = new T.DirectionalLight(0xbfd8ff, 0.35); d2.position.set(-200, 150, -100); scene.add(d2);
    // floor and walls
    const floor = new T.Mesh(new T.PlaneGeometry(900, 900), mat(0x2a3138, { roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const grid = new T.GridHelper(900, 30, 0x38434c, 0x303a42); grid.position.y = 0.05; scene.add(grid);
    const wall = new T.Mesh(new T.PlaneGeometry(900, 320), mat(0x3a4650, { roughness: 1 }));
    wall.position.set(0, 160, -200); scene.add(wall);

    // gantry: housing with a bore
    const g = new T.Group();
    const sh = new T.Shape();
    const W = 110, Hh = 105, rr = 30;
    sh.moveTo(-W + rr, Y_ISO - Hh); sh.lineTo(W - rr, Y_ISO - Hh); sh.quadraticCurveTo(W, Y_ISO - Hh, W, Y_ISO - Hh + rr);
    sh.lineTo(W, Y_ISO + Hh - rr); sh.quadraticCurveTo(W, Y_ISO + Hh, W - rr, Y_ISO + Hh); sh.lineTo(-W + rr, Y_ISO + Hh);
    sh.quadraticCurveTo(-W, Y_ISO + Hh, -W, Y_ISO + Hh - rr); sh.lineTo(-W, Y_ISO - Hh + rr); sh.quadraticCurveTo(-W, Y_ISO - Hh, -W + rr, Y_ISO - Hh);
    const hole = new T.Path(); hole.absarc(0, Y_ISO, BORE, 0, Math.PI * 2, true); sh.holes.push(hole);
    const front = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 40, bevelEnabled: true, bevelThickness: 3, bevelSize: 3, bevelSegments: 4, curveSegments: 48 }), mat(0xe9edf0, { roughness: 0.45 }));
    front.position.z = -40; g.add(front);
    const back = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 70, bevelEnabled: false, curveSegments: 48 }), mat(0xcfd6dc, { roughness: 0.5 }));
    back.position.z = -115; g.add(back);
    // CT / PET seam ring and bore liner
    const seam = new T.Mesh(new T.TorusGeometry(BORE + 0.6, 1.2, 12, 64), mat(0x4cc9e0, { emissive: 0x0f3a44, roughness: 0.3 }));
    seam.position.set(0, Y_ISO, 3.2); g.add(seam);
    const liner = new T.Mesh(new T.CylinderGeometry(BORE, BORE, 115, 64, 1, true), mat(0xbfc8cf, { side: T.BackSide }));
    liner.rotation.x = Math.PI / 2; liner.position.set(0, Y_ISO, -57); g.add(liner);
    // section labels and gantry control panels
    g.add(label('CT', -70, Y_ISO + 78, 3.5, 20));
    g.add(label('PET', 70, Y_ISO + 78, 3.5, 20));
    [-1, 1].forEach(s => {
      const p = new T.Mesh(new T.BoxGeometry(26, 16, 2), mat(0x1b2731, { roughness: 0.3 }));
      p.position.set(s * 62, Y_ISO - 55, 4); g.add(p);
      const scr = new T.Mesh(new T.PlaneGeometry(20, 8), new T.MeshBasicMaterial({ color: 0x3fb8d6 }));
      scr.position.set(s * 62, Y_ISO - 52, 5.1); g.add(scr);
      for (let i = 0; i < 4; i++) { const b = new T.Mesh(new T.BoxGeometry(3.4, 2.2, 1), mat(i === 3 ? 0x2fa66b : 0x8ea0ad)); b.position.set(s * 62 - 7.5 + i * 5, Y_ISO - 59, 5.3); g.add(b); }
    });
    // laser emitters
    const em = (x, y) => { const m = new T.Mesh(new T.BoxGeometry(4, 4, 2), new T.MeshBasicMaterial({ color: 0x551111 })); m.position.set(x, y, 4); g.add(m); };
    em(0, Y_ISO + 90); em(-95, Y_ISO); em(95, Y_ISO);
    scene.add(g);

    // table base
    const base = new T.Mesh(new T.BoxGeometry(50, 50, 170), mat(0xdfe4e8, { roughness: 0.5 }));
    base.position.set(0, 25, 150); scene.add(base);
    const foot = new T.Mesh(new T.BoxGeometry(70, 6, 190), mat(0x9aa6af)); foot.position.set(0, 3, 150); scene.add(foot);
  }

  function label(text, x, y, z, size) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#3d4b56'; ctx.font = '600 80px IBM Plex Sans, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 64);
    const m = new T.Mesh(new T.PlaneGeometry(size * 2, size), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true }));
    m.position.set(x, y, z); return m;
  }

  function tube(points, color, r) {
    if (points.length < 2) return null;
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], p[1], p[2])));
    return new T.Mesh(new T.TubeGeometry(curve, Math.max(8, points.length * 2), r || 0.16, 6, false), new T.MeshBasicMaterial({ color }));
  }
  const line = (a, b, color, r) => tube([a, b], color, r);

  /* Each phantom: an outline (cross-section, cm, around its reference point), its axial extent around the
     reference plane, how far the reference point sits above the table, and a builder for its mesh. */
  function circle(r, n) { const o = []; for (let i = 0; i < (n || 64); i++) { const a = i / (n || 64) * Math.PI * 2; o.push([Math.cos(a) * r, Math.sin(a) * r]); } return o; }
  function dShape(hw, hh) {
    const o = [], rc = 2.5;
    // flat bottom with rounded corners, straight sides to the middle, half-ellipse top
    for (let i = 0; i <= 8; i++) { const a = Math.PI + i / 8 * Math.PI / 2; o.push([hw - rc + Math.cos(a + Math.PI / 2) * rc * -1, -hh + rc + Math.sin(a) * rc]); }
    o.length = 0;
    o.push([-hw + rc, -hh]); o.push([hw - rc, -hh]);
    for (let i = 1; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; o.push([hw - rc + Math.cos(a) * rc, -hh + rc + Math.sin(a) * rc]); }
    o.push([hw, 0]);
    for (let i = 1; i < 24; i++) { const a = i / 24 * Math.PI; o.push([Math.cos(a) * hw, Math.sin(a) * hh]); }
    o.push([-hw, 0]);
    for (let i = 0; i < 6; i++) { const a = Math.PI + i / 6 * Math.PI / 2; o.push([-hw + rc + Math.cos(a) * rc, -hh + rc + Math.sin(a) * rc]); }
    return o;
  }
  function geom(A, S) {
    const kind = S.kind || 'acr', rm = S.room;
    if (kind === 'hoffman') {
      const Ro = A.R + 0.6, L = A.PH_LEN + 1.2;
      const holder = rm.orient !== 'flat';
      return { outline: circle(Ro), near: -L / 2, far: L / 2, bottom: Ro + (holder ? 2.2 : 0), lying: true, build: g => buildHoffman(A, S, g, Ro, L, holder) };
    }
    if (kind === 'nema') {
      const L = A.PH_LEN, hw = A.HALF_W + 0.6, hh = A.HALF_H + 0.6;
      return { outline: dShape(hw, hh), near: -7.6, far: L - 7.6, bottom: hh, lying: rm.orient === 'flat', build: g => buildNema(A, S, g, hw, hh, L) };
    }
    if (A.GEOM) {
      const G = A.GEOM, lying = rm.orient !== 'upright';
      return { outline: circle(G.R), near: -G.L / 2, far: G.L / 2, bottom: G.R + (G.qcHolder && rm.orient === 'holder' ? 1.5 : 0), lying, build: g => buildCyl(A, S, g, G) };
    }
    const R = A.R, L = A.PH_LEN;
    return { outline: circle(R), near: -L / 2, far: L / 2, bottom: R, lying: rm.orient === 'side', build: g => buildAcr(A, S, g, R, L) };
  }
  const glass = () => mat(0xbfe6ff, { transparent: true, opacity: 0.3, roughness: 0.1 });
  function tape(g, outline, zMid, zA, zB) {
    const blk = 0x101010, up = outline.reduce((m, p) => p[1] > m[1] ? p : m, outline[0]);
    const ring = outline.concat([outline[0]]).map(p => [p[0] * 1.004, p[1] * 1.004, zMid]);
    g.add(tube(ring, blk, 0.09));
    const xs = outline.filter(p => Math.abs(p[1]) < 0.3).map(p => p[0]); const xr = Math.max(...xs), xl = Math.min(...xs);
    g.add(line([0, up[1] + 0.05, zA], [0, up[1] + 0.05, zB], blk, 0.09));
    g.add(line([xr + 0.05, 0, zA], [xr + 0.05, 0, zB], blk, 0.09));
    g.add(line([xl - 0.05, 0, zA], [xl - 0.05, 0, zB], blk, 0.09));
  }
  /* ACR: built along y then turned so its axis runs along z */
  function buildAcr(A, S, ph, R, L) {
    const inner = new T.Group();
    inner.add(new T.Mesh(new T.CylinderGeometry(R, R, L, 48), glass()));
    inner.add(new T.Mesh(new T.CylinderGeometry(R - 0.6, R - 0.6, L - 1.2, 40), mat(0x6fb6e0, { transparent: true, opacity: 0.5 })));
    const fp = new T.Mesh(new T.CylinderGeometry(R + 0.4, R + 0.4, 1.4, 48), mat(0x9fb0bb, { transparent: true, opacity: 0.85 })); fp.position.y = L / 2 + 0.6; inner.add(fp);
    A.CYL.forEach(c => {
      const st = S.cyl[c.id];
      const color = c.fixed ? 0xf0f0f0 : st === 'hot' ? 0xffb347 : st === 'cold' ? 0x6fb6e0 : 0x223038;
      const m = new T.Mesh(new T.CylinderGeometry(c.d / 20, c.d / 20, 4, 20), mat(color, { emissive: st === 'hot' ? 0x553000 : 0x000000 }));
      m.position.set(c.x / 10, L / 2 - 2.4, c.y / 10); inner.add(m);
    });
    const rodLen = 3.8, inst = new T.InstancedMesh(new T.CylinderGeometry(1, 1, rodLen, 10), mat(0xe6eef3, { transparent: true, opacity: 0.8 }), A.RODS.length), mtx = new T.Matrix4();
    A.RODS.forEach((r, i) => { mtx.makeScale(r.d / 20, 1, r.d / 20); mtx.setPosition(r.x / 10, -L / 2 + 0.6 + rodLen / 2, r.y / 10); inst.setMatrixAt(i, mtx); });
    inner.add(inst);
    inner.rotation.x = Math.PI / 2;
    if (S.room.orient === 'side') tape(ph, circle(R), 0, -L / 2, L / 2);
    ph.add(inner);
  }
  /* generic cylinder for the QC scenarios: uniform cylinder, sealed Ge-68 source, alignment phantom */
  function buildCyl(A, S, ph, G) {
    const R = G.R, L = G.L;
    if (G.sealed) {
      ph.add(new T.Mesh(new T.CylinderGeometry(R, R, L, 48).rotateX(Math.PI / 2), mat(G.color, { roughness: 0.6 })));
      const lbl = new T.Mesh(new T.CylinderGeometry(R + 0.02, R + 0.02, 6, 48, 1, true, -0.6, 1.2).rotateX(Math.PI / 2), mat(0xffd400, { side: T.DoubleSide })); ph.add(lbl);
      if (G.qcHolder && S.room.orient === 'holder') {
        const base = new T.Mesh(new T.BoxGeometry(2 * R + 4, 1.5, 8), mat(0x37424b, { roughness: 0.7 })); base.position.set(0, -R - 0.75, -L / 2 + 4); ph.add(base);
        const arm = new T.Mesh(new T.BoxGeometry(2 * R + 4, 1.5, 8), mat(0x37424b, { roughness: 0.7 })); arm.position.set(0, -R - 0.75, L / 2 - 4); ph.add(arm);
      }
    } else {
      ph.add(new T.Mesh(new T.CylinderGeometry(R, R, L, 48).rotateX(Math.PI / 2), glass()));
      const P = S.ph || {}, hot = !!P.act, full = P.water || G.markers;
      if (full && !G.markers) {
        const w = new T.Mesh(new T.CylinderGeometry(R - 0.5, R - 0.5, L - 1, 40).rotateX(Math.PI / 2), mat(hot ? 0xffb347 : 0x6fb6e0, { transparent: true, opacity: hot ? 0.5 : 0.4 }));
        ph.add(w);
      }
      if (G.markers) {
        ph.add(new T.Mesh(new T.CylinderGeometry(R - 0.4, R - 0.4, L - 0.8, 40).rotateX(Math.PI / 2), mat(0xdde8ef, { transparent: true, opacity: 0.25 })));
        G.markers.forEach(m => {
          const w = S.wells && S.wells[m.id], c = w && w.act ? 0xffb347 : 0x223038;
          const b = new T.Mesh(new T.SphereGeometry(0.6, 14, 10), mat(c, { emissive: w && w.act ? 0x553000 : 0 })); b.position.set(m.x / 10, m.y / 10, m.z / 10); ph.add(b);
        });
      }
      [-1, 1].forEach(sg => { const cap = new T.Mesh(new T.CylinderGeometry(R + 0.3, R + 0.3, 0.8, 48).rotateX(Math.PI / 2), mat(0x9fb0bb, { transparent: true, opacity: 0.8 })); cap.position.z = sg * (L / 2 + 0.4); ph.add(cap); });
    }
    tape(ph, circle(R), 0, -L / 2, L / 2);
  }
  function buildHoffman(A, S, ph, Ro, L, holder) {
    ph.add(new T.Mesh(new T.CylinderGeometry(Ro, Ro, L, 48).rotateX(Math.PI / 2), glass()));
    const brain = new T.Group();
    const hot = !!(S.ph && S.ph.act);
    // stacked plates shaped like axial brain slices
    for (let i = 0; i < 19; i++) {
      const u = -1 + 2 * (i + 0.5) / 19, w = Math.sqrt(Math.max(0, 1 - Math.pow(u * 1.02, 2)));
      if (w < 0.12) continue;
      const e = new T.Mesh(new T.CylinderGeometry(1, 1, 0.55, 40), mat(hot ? 0xf0b070 : 0xd8c9b8, { transparent: true, opacity: 0.85 }));
      e.scale.set(8.0 * w, 1, 9.4 * w); e.position.set(0, -2 + u * 7.5, 0);
      brain.add(e);
    }
    brain.rotation.x = Math.PI / 2;      // slices stack along the scanner axis
    if (S.room.orient === 'rotated') brain.rotation.z = Math.PI / 2;
    ph.add(brain);
    const port = new T.Mesh(new T.CylinderGeometry(1.4, 1.4, 1.5, 20).rotateX(Math.PI / 2), mat(0x7d8a94)); port.position.set(0, Ro - 2.5, L / 2 + 0.7); ph.add(port);
    if (S.ph && (S.ph.trapped || S.ph.port)) {
      const n = S.ph.trapped + S.ph.port;
      for (let i = 0; i < n; i++) { const b = new T.Mesh(new T.SphereGeometry(0.35, 10, 8), mat(0xffffff, { transparent: true, opacity: 0.8 })); const a = i * 2.4; b.position.set(Math.cos(a) * (3 + i % 5), Math.sin(a) * (3 + i % 4), -6 + (i * 1.7) % 12); ph.add(b); }
    }
    tape(ph, circle(Ro), 0, -L / 2, L / 2);
    if (holder) {
      const cr = []; for (let i = 0; i <= 24; i++) { const a = Math.PI + i / 24 * Math.PI; cr.push(new T.Vector2(Math.cos(a) * (Ro + 0.4), Math.sin(a) * (Ro + 0.4))); }
      const sh = new T.Shape(); sh.moveTo(-(Ro + 3), 2); sh.lineTo(-(Ro + 3), -(Ro + 2.2)); sh.lineTo(Ro + 3, -(Ro + 2.2)); sh.lineTo(Ro + 3, 2); sh.lineTo(Ro + 0.4, 2);
      cr.slice().reverse().forEach(p => sh.lineTo(p.x, p.y)); sh.lineTo(-(Ro + 3), 2);
      const h = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: L + 4, bevelEnabled: false, curveSegments: 24 }), mat(0x37424b, { roughness: 0.7 }));
      h.position.z = -L / 2 - 2; ph.userData.holder = h;
    }
  }
  function buildNema(A, S, ph, hw, hh, L) {
    const o = dShape(hw, hh), sh = new T.Shape(); o.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
    const body = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }), glass()); body.position.z = -7.6; ph.add(body);
    const water = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: L - 1, bevelEnabled: false }), mat(0x6fb6e0, { transparent: true, opacity: S.ph && S.ph.water ? 0.45 : 0.08 }));
    water.scale.set(0.95, 0.94, 1); water.position.z = -7.1; ph.add(water);
    const lid = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false }), mat(0x9fb0bb, { transparent: true, opacity: 0.8 })); lid.position.z = -8.8; ph.add(lid);
    const lung = new T.Mesh(new T.CylinderGeometry(2.55, 2.55, L - 1, 24).rotateX(Math.PI / 2), mat(S.ph && S.ph.lung === 'beads' ? 0xeeeeee : 0x8fa3b3, { transparent: true, opacity: 0.85 }));
    lung.position.z = -7.6 + L / 2; ph.add(lung);
    A.SPH.forEach(s => {
      const st = S.sph[s.id].st;
      const m = new T.Mesh(new T.SphereGeometry(s.d / 20, 24, 16), mat(st === 'hot' ? 0xffb347 : st === 'cold' ? 0x6fb6e0 : 0x2a3640, { emissive: st === 'hot' ? 0x553000 : 0, transparent: true, opacity: 0.95 }));
      m.position.set(s.x / 10, -s.y / 10, 0); ph.add(m);
      const stem = new T.Mesh(new T.CylinderGeometry(0.25, 0.25, 7, 8).rotateX(Math.PI / 2), mat(0xcfd8de)); stem.position.set(s.x / 10, -s.y / 10, -3.6); ph.add(stem);
    });
    tape(ph, o, 0, -7.6, L - 7.6);
  }
  /* where a vertical or horizontal line crosses the outline */
  function crossX(o, x) { const ys = []; for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) ys.push(p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0])); } return ys; }
  function crossY(o, y) { const xs = []; for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) xs.push(p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])); } return xs; }

  function buildDynamic() {
    if (dyn) { scene.remove(dyn); dyn.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    dyn = new T.Group(); scene.add(dyn);
    const A = window.SCEN, S = A.S, rm = S.room;
    const placed = rm.placed, G = geom(A, S);
    const cx = placed ? rm.x : 0;
    const cy = Y_ISO + (placed ? rm.h : -9);
    const tableTop = cy - G.bottom;
    const cz = LZ + (placed && rm.zTable != null ? rm.zTable : 30);
    const zNear = cz + G.near, zFar = cz + G.far;
    const palletHead = placed ? zNear - rm.z : 20;
    const palletLen = 200;

    const pallet = new T.Mesh(new T.BoxGeometry(46, 3, palletLen), mat(0x2b3740, { roughness: 0.4 }));
    pallet.position.set(0, tableTop - 1.5, palletHead + palletLen / 2); dyn.add(pallet);
    const pad = new T.Mesh(new T.BoxGeometry(42, 1.2, palletLen - 6), mat(0x4a5c69, { roughness: 0.9 }));
    pad.position.set(0, tableTop - 0.6, palletHead + palletLen / 2 + 2); dyn.add(pad);
    const col = new T.Mesh(new T.BoxGeometry(40, Math.max(2, tableTop - 50), 110), mat(0xd2d9de));
    col.position.set(0, 50 + (tableTop - 50) / 2 - 3, 150); dyn.add(col);
    if (rm.plate) {
      const plate = new T.Mesh(new T.BoxGeometry(38, 0.4, 15), mat(0x9aa3aa, { metalness: 0.8, roughness: 0.3 }));
      plate.position.set(0, tableTop + 0.05, palletHead + 7.5); dyn.add(plate);
    }

    if (placed) {
      const ph = new T.Group();
      G.build(ph);
      if (ph.userData.holder) { ph.userData.holder.position.x = cx; ph.userData.holder.position.y = cy; ph.userData.holder.position.z += cz; dyn.add(ph.userData.holder); }
      if (!G.lying) {
        // standing on its end: axis vertical
        ph.rotation.x = -Math.PI / 2;
        ph.position.set(cx, tableTop + (G.far - G.near) / 2, cz);
      } else {
        ph.position.set(cx, cy, cz);
        ph.rotation.x = -(A.tilt() * Math.PI / 180);
      }
      dyn.add(ph);
    }

    if (rm.lasers) {
      const red = 0xff2a2a, parts = [], o = G.outline, onPh = placed && G.lying;
      // sagittal plane x = 0
      const ys = onPh ? crossX(o, -cx) : [];
      if (ys.length) {
        const yTop = cy + Math.max(...ys) + 0.1;
        parts.push(line([0, yTop, zNear], [0, yTop, zFar], red));
        parts.push(line([0, tableTop + 0.1, palletHead], [0, tableTop + 0.1, zNear], red));
        parts.push(line([0, tableTop + 0.1, zFar], [0, tableTop + 0.1, palletHead + palletLen], red));
      } else parts.push(line([0, tableTop + 0.1, palletHead], [0, tableTop + 0.1, palletHead + palletLen], red));
      // coronal plane y = Y_ISO
      const xs = onPh ? crossY(o, Y_ISO - cy) : [];
      if (xs.length >= 2) {
        parts.push(line([cx + Math.min(...xs) - 0.1, Y_ISO, zNear], [cx + Math.min(...xs) - 0.1, Y_ISO, zFar], red));
        parts.push(line([cx + Math.max(...xs) + 0.1, Y_ISO, zNear], [cx + Math.max(...xs) + 0.1, Y_ISO, zFar], red));
      }
      // axial plane z = LZ
      if (onPh && LZ > zNear && LZ < zFar) {
        const pts = o.concat([o[0]]).map(p => [cx + p[0] * 1.006, cy + p[1] * 1.006, LZ]).filter(p => p[1] >= tableTop);
        let run = []; pts.forEach(p => run.push(p)); parts.push(tube(run, red, 0.16));
      }
      if (LZ > palletHead) parts.push(line([-23, tableTop + 0.1, LZ], [23, tableTop + 0.1, LZ], red));
      parts.filter(Boolean).forEach(p => dyn.add(p));
      const beam = new T.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.07, side: T.DoubleSide, depthWrite: false });
      const g1 = new T.BufferGeometry().setFromPoints([new T.Vector3(0, Y_ISO + 90, 4), new T.Vector3(0, tableTop, zNear), new T.Vector3(0, tableTop, Math.min(zFar + 60, 200))]);
      g1.setIndex([0, 1, 2]); dyn.add(new T.Mesh(g1, beam));
    }
    hud();
  }

  function hud() {
    if (!hudEl) return;
    const A = window.SCEN, S = A.S, rm = S.room;
    if (!rm.placed) { hudEl.innerHTML = 'Place the phantom on the table.'; return; }
    const lv = A.tilt();
    const show = S.mode === 'guided';
    const L = A.laserState();
    const pos = Math.max(-50, Math.min(50, lv * 30));
    hudEl.innerHTML =
      'Level <span class="level"><i style="left:calc(50% - 11px + ' + pos + 'px)"></i></span> ' + (show ? lv.toFixed(1) + '\u00b0' : '') +
      (show && rm.lasers ? '<br>Lateral ' + fmt(L.lateral) + ' cm<br>Vertical ' + fmt(L.vertical) + ' cm<br>Axial ' + fmt(L.axial) + ' cm' : '') +
      (rm.landmark ? '<br>Landmark set' : '');
  }
  const fmt = v => (v >= 0 ? '+' : '') + v.toFixed(1);

  function place() {
    const o = orbit;
    camera.position.set(o.tx + o.r * Math.sin(o.ph) * Math.sin(o.th), o.ty + o.r * Math.cos(o.ph), o.tz + o.r * Math.sin(o.ph) * Math.cos(o.th));
    camera.lookAt(o.tx, o.ty, o.tz);
  }
  function render() { if (!ok) return; place(); renderer.render(scene, camera); }

  const VIEWS = {
    room: { th: 0.85, ph: 1.12, r: 330, tx: 0, ty: 92, tz: 45 },
    side: { th: Math.PI / 2, ph: 1.45, r: 260, tx: 0, ty: 95, tz: 30 },
    front: { th: 0.18, ph: 1.32, r: 200, tx: 0, ty: 100, tz: 20 },
    close: { th: 0.55, ph: 0.95, r: 95, tx: 0, ty: 100, tz: 25 },
    top: { th: 0.001, ph: 0.02, r: 240, tx: 0, ty: 100, tz: 40 }
  };
  function view(name) {
    Object.assign(orbit, VIEWS[name] || VIEWS.room);
    const S = window.SCEN.S;
    if (S.room.placed && (name === 'close' || name === 'front' || name === 'top')) { orbit.tx = S.room.x; orbit.ty = Y_ISO + S.room.h * 0.5; orbit.tz = LZ + (S.room.zTable || 0) * 0.6; }
    render();
  }

  function mount(el) {
    host = el;
    const canvas = el.querySelector('canvas');
    hudEl = el.querySelector('.hud');
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    } catch (e) { el.querySelector('.hud').textContent = '3D view needs WebGL, which this browser has turned off.'; return; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    scene = new T.Scene(); scene.background = new T.Color(0x151c22);
    camera = new T.PerspectiveCamera(40, 2, 1, 3000);
    buildStatic(); ok = true;
    resize();
    let drag = null;
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, th: orbit.th, ph: orbit.ph }; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      orbit.th = drag.th - (e.clientX - drag.x) * 0.008;
      orbit.ph = Math.max(0.05, Math.min(1.55, drag.ph - (e.clientY - drag.y) * 0.006));
      render();
    });
    canvas.addEventListener('pointerup', () => { drag = null; canvas.style.cursor = ''; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); orbit.r = Math.max(40, Math.min(600, orbit.r * (e.deltaY > 0 ? 1.1 : 0.9))); render(); }, { passive: false });
    window.addEventListener('resize', resize);
    update();
  }
  function resize() {
    if (!ok) return;
    const c = renderer.domElement, w = c.clientWidth || 800, h = c.clientHeight || 440;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); render();
  }
  function update() { if (!ok) return; buildDynamic(); render(); }
  function unmount() { if (renderer) { renderer.dispose(); } ok = false; renderer = null; window.removeEventListener('resize', resize); }

  window.PetScanner = { mount, update, view, unmount, resize, Y_ISO, LZ };
})();
