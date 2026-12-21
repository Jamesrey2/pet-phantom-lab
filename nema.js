/* NEMA NU 2-2024 image quality test with the IEC body phantom, as this site runs it: no scatter phantom or
   out-of-field line source. Targets (5.3 kBq/mL background at scan start, spheres 4:1 or 8:1) and sphere sizes are
   from published NU 2 work; which spheres are hot in the 2024 text is marked verify. Recovery, background variability,
   lung residual and the simplified D-shaped outline are simulation values for teaching. */
(function (root) {
  'use strict';
  const C = root.PetCore;
  const BG_KBQ = 5.3, UCI_PER_KBQ = 1 / 37;      // 1 uCi = 37 kBq
  const BG_MCI_ML = BG_KBQ * UCI_PER_KBQ / 1000;  // mCi/mL
  const V_NOM = 9400;                             // mL, body less inserts, nominal
  const SOL_ML = 100;                             // sphere solution container
  const SPH = [10, 13, 17, 22, 28, 37].map((d, i) => {
    const a = (-90 + i * 60 + 30) * Math.PI / 180;   // ring of radius 57.2 mm around the lung insert
    return { id: 's' + d, d, vol: +(Math.PI / 6 * Math.pow(d / 10, 3)).toFixed(2), x: +(57.2 * Math.cos(a)).toFixed(1), y: +(57.2 * Math.sin(a)).toFixed(1) };
  });
  const RC = { s10: 0.32, s13: 0.48, s17: 0.62, s22: 0.73, s28: 0.81, s37: 0.87 };
  const BV0 = { s10: 9.5, s13: 7.6, s17: 6.0, s22: 4.8, s28: 3.9, s37: 3.2 };
  const GA_RC_ = { s10: 0.72, s13: 0.82, s17: 0.89, s22: 0.93, s28: 0.96, s37: 0.97 };
  const GA_RC = new Proxy({}, { get: (_, k) => window.PetNuc.id === 'Ga-68' ? GA_RC_[k] : 1 });
  const HALF_W = 14.5, HALF_H = 11.05, LEN = 18.0;     // cm; simplified outline, lung insert axis at the origin

  const STEPS = [
    ['qc', 'Plan', 'Confirm dose calibrator daily QC is current'],
    ['bkg', 'Plan', 'Zero and set background on the dose calibrator'],
    ['plan', 'Plan', 'Set the sphere-to-background ratio and work out both activities for the scan time'],
    ['drawS', 'Hot lab', 'Draw the sphere activity'],
    ['assayS', 'Calibrator', 'Assay the sphere activity within 10% and record the time'],
    ['mixS', 'Fill', 'Add it to the 100 mL sphere solution container and mix well'],
    ['fillSph', 'Fill', 'Fill every sphere slowly, bottom up, with a syringe and long needle'],
    ['seal', 'Fill', 'Seal each sphere stem'],
    ['lung', 'Fill', 'Fill the lung insert with low-density beads and water, no activity'],
    ['mount', 'Fill', 'Mount the spheres and lung insert on the lid and close the phantom'],
    ['water', 'Fill', 'Fill the body with water, leaving a little air'],
    ['weigh', 'Fill', 'Weigh the phantom to get the background volume'],
    ['drawB', 'Hot lab', 'Draw the background activity'],
    ['assayB', 'Calibrator', 'Assay the background activity within 10% and record the time'],
    ['injB', 'Fill', 'Inject the background activity and flush the syringe'],
    ['mixB', 'Fill', 'Mix the body thoroughly (the air bubble helps)'],
    ['topoff', 'Fill', 'Top off, remove all air and check for leaks'],
    ['resid', 'Calibrator', 'Assay both residuals'],
    ['place', 'Scanner', 'Lay the phantom flat on the table, axis along the scanner'],
    ['level', 'Scanner', 'Level the phantom (shim if needed)'],
    ['lasers', 'Scanner', 'Center the lung insert on the lasers with the sphere plane on the axial laser; set landmark'],
    ['console', 'Scanner', 'Choose the NEMA image quality protocol and enter the data'],
    ['scan', 'Scanner', 'Acquire at the planned time (no scatter phantom at this site)']
  ];
  const FAULTS = {
    hotStock: 'Stock vial is 15% hotter than its label',
    calTc: 'Dose calibrator left on the Tc-99m setting',
    qcDue: 'Daily constancy not done yet today',
    clock: 'Scanner clock runs 6 minutes ahead of the dose calibrator',
    tilt: 'Table sags: phantom sits 1.5 degrees off level',
    leaky: 'One sphere stem O-ring is worn'
  };

  const decayTo = (S, tFrom) => Math.pow(0.5, (S.slot - tFrom) / C.MIN / C.HL_F18);
  const api = C.make({
    id: 'nema', name: 'NEMA IEC body', FOOT: 'NEMA steps follow the NU 2-2024 image quality test with the IEC body phantom (5.3 kBq/mL background, 4:1 or 8:1 spheres), without the scatter phantom or line source. The phantom outline is simplified; contrast, variability, lung residual and the scanner model are simulated. Your vendor specification and your physicist govern acceptance testing. Builds on the dose calibrator lab.', STEPS, FAULTS, NUCS: ['F-18', 'Ga-68'],
    DOSES: [['S', 'Sphere activity', 'drawS', 1], ['B', 'Background activity', 'drawB', 3]],
    init(st, h) {
      st.slot = st.t0 + Math.round(95 + h.rng() * 30) * C.MIN;
      st.ratio = null;
      st.vTrue = Math.round(V_NOM * (1 + (h.rng() - 0.5) * 0.03));
      st.sol = { act: null, vol: SOL_ML, mixes: 0 };
      st.sph = Object.fromEntries(SPH.map(s => [s.id, { st: 'empty', air: 0, act: null }]));
      st.ph = { sealed: false, lung: null, mounted: false, water: false, air: 0, vMeasured: null, act: null, vol: 0, mixes: 0, topped: false, leak: 0 };
      if (st.faults.leaky) st.leakSphere = SPH[Math.floor(h.rng() * 6)].id;
      return st;
    },
    target(S, k) {
      if (k === 'S' && S.ratio) return S.ratio * BG_MCI_ML * SOL_ML / decayTo(S, S.t);
      if (k === 'B') return BG_MCI_ML * (S.ph.vMeasured || V_NOM) / decayTo(S, S.t);
      return null;
    },
    recordStep(S, k) { return k === 'S' ? 'assayS' : k === 'B' ? 'assayB' : (k === 'resS' || k === 'resB') ? 'resid' : null; },
    recordDone(S, id) { return id === 'resid' && S.rec.resS && S.rec.resB; },
    readyToCarry: S => S.ph.topped,
    placementCheck(S, orient) {
      return orient === 'flat' ? { ok: true, msg: 'Lying flat, axis along the scanner, lid toward the gantry.' } : { ok: false, msg: 'Standing on its end: the sphere plane is no longer transaxial.' };
    },
    consoleCheck(S, f) {
      const out = [];
      if (f.protocol !== 'nema') out.push('Use the NEMA image quality protocol.');
      if ((f.nuc || 'F-18') !== window.PetNuc.id) out.push('Set the console nuclide to ' + window.PetNuc.id + '.');
      if (S.rec.B && Math.abs(+f.activity / S.rec.B.val - 1) > 0.02) out.push('Enter the assayed background activity.');
      if (S.rec.B && f.time !== api.fmtTime(S.rec.B.t)) out.push('Enter the background assay time.');
      return out;
    },
    scanWindow(S) {
      const d = (S.t - S.slot) / C.MIN, cb = bgConc(S, S.t) * 37000; // kBq/mL
      const ok = Math.abs(cb / BG_KBQ - 1) <= 0.1;
      return { delay: d, ok, msg: 'Started the scan ' + (d >= 0 ? d.toFixed(0) + ' min after' : (-d).toFixed(0) + ' min before') + ' the planned time; background ' + cb.toFixed(2) + ' kBq/mL' + (ok ? '.' : ' (target 5.3 \u00b1 10%).') };
    },
    scanMinutes: 15,
    analyze(S) {
      const t = S.scan.t, cb = bgConc(S, t);
      const mixBad = Math.max(0, 1 - S.ph.mixes / 6);
      const tiltDeg = Math.abs(api.tilt());
      const lm = S.room.landmark || { axial: 3, lateral: 3, vertical: 3 };
      const blur = 1 - Math.min(0.35, tiltDeg * 0.05 + Math.max(0, Math.abs(lm.axial) - 0.5) * 0.06);
      const aTrue = {}, q = {}, bv = {};
      SPH.forEach(s => {
        const sp = S.sph[s.id];
        const ch = sp.st === 'hot' ? api.actAt(sp.act, t) / (s.vol) * (1 - sp.air) : 0;
        aTrue[s.id] = cb ? ch / cb : 0;
        const meas = cb + RC[s.id] * (GA_RC[s.id] || 1) * blur * (ch - cb) * (1 + api.gauss() * 0.03);
        const aRef = S.ratio || 4;
        q[s.id] = sp.st === 'hot' ? ((meas / cb) - 1) / (aRef - 1) * 100 : NaN;
        bv[s.id] = BV0[s.id] * Math.sqrt(BG_KBQ / Math.max(0.5, cb * 37000)) * (1 + mixBad * 1.5) * (1 + api.gauss() * 0.05);
      });
      const lung = { beads: 4.5, water: 22, air: 1.5 }[S.ph.lung] || 20;
      const aMean = SPH.reduce((s, x) => s + (aTrue[x.id] || 0), 0) / 6;
      return {
        cbKBq: cb * 37000, cbRep: cb * 37000 * (window.PetNuc.cur.br / window.PetNuc.NUCS[(S.con && S.con.nuc) || 'F-18'].br), aTrue, aMean, q, bv, lung: lung * (1 + api.gauss() * 0.08), blur, tilt: tiltDeg,
        sphBubbles: SPH.filter(s => S.sph[s.id].air > 0).map(s => s.d), leak: S.ph.leak,
        pass: { bg: Math.abs(cb * 37000 / BG_KBQ - 1) <= 0.1, ratio: S.ratio && Math.abs(aMean / S.ratio - 1) <= 0.1, bubbles: SPH.every(s => !S.sph[s.id].air), lung: S.ph.lung === 'beads' }
      };
    },
    score(S) {
      const d = S.done, L = S.log, r = S.result || { pass: {} };
      const bad = id => L.some(e => e.step === id && !e.ok);
      const cat = (name, w, items) => ({ name, w, pts: Math.round(w * items.filter(Boolean).length / items.length) });
      const cats = [
        cat('Calculations and planning', 25, [d.qc, d.bkg, !!S.ratio, d.weigh, r.pass.bg]),
        cat('Dose handling', 20, [d.assayS && !bad('assayS'), d.assayB && !bad('assayB'), !!(S.rec.resS && S.rec.resB), !L.some(e => /on Tc-99m/.test(e.text))]),
        cat('Sphere and insert filling', 20, [S.sol.mixes >= 4, r.pass.bubbles, S.ph.sealed, S.ph.lung === 'beads', r.pass.ratio]),
        cat('Background fill and mixing', 10, [S.ph.mixes >= 6, S.ph.topped]),
        cat('Positioning', 15, [S.room.orient === 'flat', Math.abs(api.tilt()) <= 0.5, !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 0.5)]),
        cat('Console and protocol', 10, [!bad('console')])
      ];
      const total = cats.reduce((s, c) => s + c.pts, 0), critical = L.filter(e => e.critical).map(e => e.text);
      return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
    },
    debrief(S) {
      const r = S.result, out = []; if (!r) return out;
      if (!r.pass.bg) out.push(['drawB', 'Background was ' + r.cbKBq.toFixed(2) + ' kBq/mL at scan start, not 5.3. Decay-correct the background activity to the planned scan time and use the weighed volume.']);
      if (!r.pass.ratio) out.push(['plan', 'The measured sphere-to-background ratio was ' + r.aMean.toFixed(2) + ':1 against ' + (S.ratio || '?') + ':1. Both solutions must be referenced to the same scan time.']);
      if (r.sphBubbles.length) out.push(['fillSph', 'Air was left in the ' + r.sphBubbles.join(', ') + ' mm sphere' + (r.sphBubbles.length > 1 ? 's' : '') + ', which lowers ' + (r.sphBubbles.length > 1 ? 'their' : 'its') + ' contrast. Fill slowly from the bottom up.']);
      if (!S.ph.sealed) out.push(['seal', 'The sphere stems were not sealed, so sphere solution can leak into the background.']);
      if (r.leak) out.push(['seal', 'A worn O-ring leaked sphere solution into the background. Check every stem before closing the phantom.']);
      if (S.ph.lung !== 'beads') out.push(['lung', 'The lung insert should hold low-density material (about 0.3 g/mL) with no activity; lung residual error is ' + r.lung.toFixed(1) + '%.']);
      if (S.con && (S.con.nuc || 'F-18') !== window.PetNuc.id) out.push(['console', 'The console nuclide was ' + (S.con.nuc || 'F-18') + ' for a ' + window.PetNuc.id + ' phantom, so the scanner reported ' + r.cbRep.toFixed(2) + ' kBq/mL instead of ' + r.cbKBq.toFixed(2) + '.']);
      if (window.PetNuc.id === 'Ga-68') out.push(['scan', 'Ga-68 run: positron range lowers contrast in the small spheres compared with F-18. NU 2 specifications are written for F-18.']);
      if (!S.done.weigh) out.push(['weigh', 'Without weighing, the background volume is the nominal value, which can be off by 1 to 2%.']);
      if (S.ph.mixes < 6) out.push(['mixB', 'The background was not mixed thoroughly, which raises background variability.']);
      if (r.tilt > 0.5) out.push(['level', 'The phantom was ' + r.tilt.toFixed(1) + '\u00b0 off level, so the spheres are not all in one slice.']);
      if (S.room.landmark && Math.abs(S.room.landmark.axial) > 0.5) out.push(['lasers', 'The sphere plane was ' + S.room.landmark.axial.toFixed(1) + ' cm off the axial laser, which cuts the sphere maxima.']);
      if (S.faults.clock) out.push(['console', 'The scanner clock runs 6 min ahead of the dose calibrator. Sync clocks before phantom work.']);
      return out;
    }
  });

  function bgConc(S, t) {
    if (!S.ph.act) return 0;
    let A = api.actAt(S.ph.act, t);
    return A / S.vTrue;
  }
  const res = api.res, gate = api.gate, log = api.log, complete = api.complete, tick = api.tick;
  const S = () => api.S;

  function setRatio(r) {
    const s = S(), g = gate('plan'); if (g) return res(false, g);
    s.ratio = +r; tick(1); complete('plan');
    log('plan', 'Planned ' + r + ':1 spheres to background, background 5.3 kBq/mL at ' + api.fmtTime(s.slot) + '.');
    return res(true, 'Plan set: ' + r + ':1 at ' + api.fmtTime(s.slot) + '.');
  }
  function addToSolution() {
    const s = S(), g = gate('mixS'); if (g) return res(false, g);
    if (!s.syr.S || s.syr.S.gone) return res(false, 'Draw and assay the sphere activity first.');
    if (!s.rec.S) log('mixS', 'Added the sphere activity without recording its assay.', false, true);
    const A = api.inject('S', 0.03);
    s.sol.act = api.add(s.sol.act, A, s.t); s.sol.vol += s.syr.S.vol; tick(1);
    return res(true, 'Sphere activity is in the 100 mL container. Mix it well before filling.');
  }
  function mixSolution() {
    const s = S(); if (!s.sol.act) return res(false, 'Add the sphere activity first.');
    s.sol.mixes++; tick(0.3); if (s.sol.mixes >= 4) complete('mixS');
    return res(true, 'Capped and inverted the container (' + s.sol.mixes + ').' + (s.sol.mixes < 4 ? ' Keep mixing.' : ' Well mixed.'));
  }
  function fillSphere(id, how) {
    const s = S(), g = gate('fillSph'); if (g) return res(false, g);
    if (s.ph.mounted) return res(false, 'The lid is closed. Spheres are filled before mounting.');
    const sp = s.sph[id], meta = SPH.find(x => x.id === id);
    if (how === 'cold') { sp.st = 'cold'; sp.act = null; sp.air = 0; }
    else {
      if (!s.sol.act) return res(false, 'Make the sphere solution first.');
      const c = api.actAt(s.sol.act, s.t) / s.sol.vol * (1 + (1 - Math.min(1, s.sol.mixes / 4)) * (api.rand() - 0.5) * 0.6);
      sp.st = 'hot'; sp.air = how === 'fast' ? +(0.08 + api.rand() * 0.15).toFixed(2) : 0;
      sp.act = { A: c * meta.vol * (1 - sp.air), t: s.t };
      s.sol.act = api.add(s.sol.act, -c * meta.vol * 1.5, s.t); s.sol.vol -= meta.vol * 1.5;
    }
    tick(meta.d > 20 ? 1.5 : 1);
    if (SPH.every(x => s.sph[x.id].st !== 'empty')) complete('fillSph');
    return res(true, meta.d + ' mm sphere ' + (how === 'cold' ? 'filled with cold water.' : how === 'fast' ? 'filled quickly; a bubble is trapped at the top.' : 'filled slowly from the bottom up, no air.'));
  }
  function sealStems(ok) {
    const s = S(), g = gate('seal'); if (g) return res(false, g);
    s.ph.sealed = !!ok; tick(1); complete('seal');
    if (s.faults.leaky && ok) { s.ph.leak = 0; return res(true, 'Sealed all stems. The ' + s.leakSphere.slice(1) + ' mm stem O-ring looked worn, so you replaced it.'); }
    return res(true, ok ? 'All sphere stems sealed.' : '');
  }
  function fillLung(kind) {
    const s = S(), g = gate('lung'); if (g) return res(false, g);
    s.ph.lung = kind; tick(2); complete('lung');
    log('lung', 'Filled the lung insert with ' + ({ beads: 'low-density beads and water', water: 'water only', air: 'nothing (air)' }[kind]) + '.', kind === 'beads');
    return res(true, 'Lung insert ready.');
  }
  function mount() {
    const s = S(), g = gate('mount'); if (g) return res(false, g);
    if (!s.ph.lung) return res(false, 'Prepare the lung insert first.');
    if (!s.ph.sealed) { s.ph.leak = 1; log('mount', 'Closed the phantom with unsealed sphere stems.', false); }
    s.ph.mounted = true; tick(2); complete('mount');
    return res(true, 'Spheres and lung insert mounted on the lid; phantom closed.');
  }
  function fillWater() {
    const s = S(), g = gate('water'); if (g) return res(false, g);
    if (!s.ph.mounted) return res(false, 'Close the phantom first.');
    s.ph.water = true; s.ph.air = 100; s.ph.vol = s.vTrue - 100; tick(4); complete('water');
    return res(true, 'Body filled with water, about 100 mL of air left for mixing.');
  }
  function weigh() {
    const s = S(), g = gate('weigh'); if (g) return res(false, g);
    if (!s.ph.water) return res(false, 'Fill the body with water first.');
    const net = s.ph.vol + api.gauss() * 4;
    s.ph.vMeasured = Math.round(net + s.ph.air); tick(2); complete('weigh');
    log('weigh', 'Weighed the phantom: ' + Math.round(net) + ' g of water plus about ' + s.ph.air + ' mL of air space = ' + s.ph.vMeasured + ' mL background volume.');
    return res(true, 'Net water ' + Math.round(net) + ' g. With the ' + s.ph.air + ' mL air space, the background volume is about ' + s.ph.vMeasured + ' mL. Use it for the background activity.');
  }
  function injectB() {
    const s = S(), g = gate('injB'); if (g) return res(false, g);
    if (!s.syr.B || s.syr.B.gone) return res(false, 'Draw and assay the background activity first.');
    if (!s.ph.water) return res(false, 'Fill the body with water first.');
    if (!s.rec.B) log('injB', 'Injected the background without recording its assay.', false, true);
    const A = api.inject('B', 0.02);
    s.ph.act = { A, t: s.t }; s.ph.vol += s.syr.B.vol; s.ph.air -= s.syr.B.vol;
    if (s.ph.leak) { const leak = SPH[0]; void leak; }
    tick(1); complete('injB'); log('injB', 'Injected the background activity and flushed the syringe.');
    return res(true, 'Background activity is in. Mix thoroughly while there is still air.');
  }
  function mixB() {
    const s = S(), g = gate('mixB'); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'Inject the background first.');
    s.ph.mixes += s.ph.air > 20 ? 1 : 0.4; tick(0.5); if (s.ph.mixes >= 6) complete('mixB');
    return res(true, 'Inverted and rolled the phantom.' + (s.ph.mixes < 6 ? ' Keep going.' : ' Looks uniform.'));
  }
  function topOff() {
    const s = S(), g = gate('topoff'); if (g) return res(false, g);
    if (!s.ph.water) return res(false, 'Fill the body first.');
    s.ph.vol += s.ph.air; s.ph.air = 0; s.ph.topped = true; tick(1.5); complete('topoff');
    if (s.ph.leak) {
      // unsealed or worn stem: some sphere solution reaches the background
      SPH.forEach(x => { const sp = s.sph[x.id]; if (sp.act) { const lost = api.actAt(sp.act, s.t) * 0.3; sp.act = api.add(sp.act, -lost, s.t); s.ph.act = api.add(s.ph.act, lost, s.t); } });
    } else if (s.faults.leaky && !s.ph.sealed) { s.ph.leak = 1; }
    log('topoff', 'Topped off, removed all air and checked for leaks.');
    return res(true, 'No air left. No drips at the ports.');
  }

  Object.assign(api, {
    SPH, BG_KBQ, BG_MCI_ML, V_NOM, SOL_ML, HALF_W, HALF_H, PH_LEN: LEN, R: HALF_H,
    ORIENTS: [['flat', 'Flat, axis along the scanner'], ['upright', 'Standing on its end']],
    setRatio, addToSolution, mixSolution, fillSphere, sealStems, fillLung, mount, fillWater, weigh, injectB, mixB, topOff,
    bgConcKBq: () => bgConc(api.S, api.S.t) * 37000
  });
  /* the worn O-ring fault leaks unless the trainee seals and checks the stems */
  root.NEMA = api;
})(window);
