/* PET/CT alignment check: small F-18 marker wells mixed with CT contrast in an acrylic cylinder, imaged
   on PET and CT, comparing each marker's centroid between the two. The marker layout, the 2 mm limit
   and the misregistration fault are simulator values; use your vendor's alignment procedure and limits. */
(function (root) {
  'use strict';
  const C = root.PetCore;
  const R = 10.0, LEN = 20.0;
  const WELL_ML = 0.1, VIAL_WATER = 2.0;
  const TARGET = 0.4;                               // mCi assayed for the marker vial
  const LIMIT_MM = 2.0;
  const MK = [                                      // marker well centers, mm (x right, y up, z along the axis)
    { id: 'm1', x: 60, y: 0, z: -70 }, { id: 'm2', x: -60, y: 0, z: -70 }, { id: 'm3', x: 0, y: 60, z: 0 },
    { id: 'm4', x: 0, y: -60, z: 0 }, { id: 'm5', x: 42, y: 42, z: 70 }, { id: 'm6', x: -42, y: -42, z: 70 }
  ];

  const STEPS = [
    ['qc', 'Plan', 'Confirm dose calibrator daily QC is current'],
    ['bkg', 'Plan', 'Zero and set background on the dose calibrator'],
    ['draw', 'Hot lab', 'Draw about 0.4 mCi for the marker solution'],
    ['assay', 'Calibrator', 'Assay it within 10% and record the time'],
    ['vial', 'Fill', 'Add it to 2 mL of iodinated CT contrast in the marker vial and mix'],
    ['wells', 'Fill', 'Fill all six marker wells with 0.1 mL each, no air'],
    ['cap', 'Fill', 'Cap the wells, wipe the phantom and survey for contamination'],
    ['place', 'Scanner', 'Place it on the pallet, axis along the scanner'],
    ['level', 'Scanner', 'Level the phantom (shim if needed)'],
    ['lasers', 'Scanner', 'Center with the lasers and set the landmark'],
    ['console', 'Scanner', 'Pick the PET/CT alignment QC protocol'],
    ['scan', 'Scanner', 'Acquire CT and PET'],
    ['review', 'Results', 'Compare marker centroids and decide']
  ];
  const FAULTS = {
    hotStock: 'Stock vial is 15% hotter than its label',
    calTc: 'Dose calibrator left on the Tc-99m setting',
    misreg: 'PET and CT are out of registration by about 3.5 mm along the axis',
    spill: 'A drop spills on the phantom surface while filling'
  };
  const VERDICTS = {
    pass: 'All markers within the limit: alignment OK',
    repeat: 'Markers poorly defined or phantom not set up right: fix it and repeat',
    service: 'Real offset with a good setup: stop PET/CT and call service'
  };

  const api = C.make({
    id: 'align', name: 'PET/CT alignment', SHEET: 'Alignment worksheet', STEPS, FAULTS,
    FOOT: 'PET/CT alignment check with F-18 marker wells and CT contrast. The phantom, marker layout, 2 mm limit and fault are simulator values; use your vendor\u2019s alignment phantom, procedure and limits. Builds on the dose calibrator lab.',
    DOSES: [['M', 'Marker activity', 'draw', 1]],
    init(st, h) {
      st.slot = st.t0 + Math.round(40 + h.rng() * 20) * C.MIN;
      st.vial = { act: null, vol: 0, contrast: null, mixes: 0 };
      st.wells = Object.fromEntries(MK.map(m => [m.id, { act: null, air: 0 }]));
      st.ph = { capped: false, wiped: false, contam: !!st.faults.spill, surveyed: false };
      st.verdict = null;
      return st;
    },
    target(S, k) { return k === 'M' ? TARGET : null; },
    recordStep(S, k) { return k === 'M' ? 'assay' : null; },
    readyToCarry: S => S.ph.capped,
    placementCheck(S, orient) {
      return orient === 'side' ? { ok: true, msg: 'Lying on the pallet, axis along the scanner.' } : { ok: false, msg: 'Standing on its end: the markers no longer span the axial field.' };
    },
    consoleCheck(S, f) { return f.protocol === 'align' ? [] : ['Pick the PET/CT alignment QC protocol (thin CT slices, PET with a small pixel).']; },
    scanWindow(S) { return { delay: (S.t - S.slot) / C.MIN, ok: true, msg: 'Acquired CT, then PET over the marker phantom.' }; },
    scanMinutes: 10,
    analyze(S) {
      const t = S.scan.t, f = S.faults, sys = f.misreg ? { x: 0.6, y: -0.4, z: 3.5 } : { x: 0.2 * api.gauss(), y: 0.2 * api.gauss(), z: 0.25 * api.gauss() };
      const ctN = S.vial.contrast === 'contrast' ? 0.25 : 1.1;               // CT centroid noise, mm
      const tilt = Math.abs(api.tilt());
      const mk = MK.map(m => {
        const w = S.wells[m.id];
        const a = w.act ? api.actAt(w.act, t) * 1000 : 0;                     // uCi
        const petN = a > 0 ? 0.35 * Math.sqrt(8 / Math.max(0.5, a)) : 9;
        const airShift = w.air ? 1.2 : 0;
        const d = {
          x: sys.x + api.gauss() * Math.hypot(petN, ctN) / 1.7,
          y: sys.y + airShift + api.gauss() * Math.hypot(petN, ctN) / 1.7,
          z: sys.z + api.gauss() * Math.hypot(petN, ctN) / 1.7
        };
        return { id: m.id, a, seen: a > 0.5, d, mag: Math.hypot(d.x, d.y, d.z) };
      });
      const seen = mk.filter(m => m.seen);
      const maxMag = seen.length ? Math.max(...seen.map(m => m.mag)) : NaN;
      const setupOk = seen.length === 6 && S.vial.contrast === 'contrast' && mk.every(m => !S.wells[m.id].air) && S.room.orient === 'side';
      return { mk, maxMag, setupOk, contam: S.ph.contam && !S.ph.wiped, pass: { markers: seen.length === 6, offset: maxMag <= LIMIT_MM } };
    },
    score(S) {
      const d = S.done, L = S.log;
      const bad = id => L.some(e => e.step === id && !e.ok);
      const cat = (name, w, items) => ({ name, w, pts: Math.round(w * items.filter(Boolean).length / items.length) });
      const wellsOk = MK.every(m => S.wells[m.id].act && !S.wells[m.id].air);
      const cats = [
        cat('Dose and assay', 20, [d.qc, d.bkg, d.assay && !bad('assay')]),
        cat('Marker preparation', 25, [S.vial.contrast === 'contrast', S.vial.mixes >= 3, wellsOk, S.ph.capped]),
        cat('Contamination control', 10, [S.ph.wiped, S.ph.surveyed]),
        cat('Positioning', 15, [S.room.orient === 'side', Math.abs(api.tilt()) <= 0.5, !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 1)]),
        cat('Decision', 30, [S.verdict && S.verdict === correctVerdict(S)])
      ];
      const total = cats.reduce((s, c) => s + c.pts, 0), critical = L.filter(e => e.critical).map(e => e.text);
      return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
    },
    debrief(S) {
      const r = S.result, out = []; if (!r) return out;
      if (S.faults.misreg && r.setupOk) out.push(['review', 'Every marker was shifted about ' + r.maxMag.toFixed(1) + ' mm, mostly along the axis, with a clean setup. That is a real PET/CT misregistration: attenuation correction and fusion will be off. Stop and call service.']);
      if (S.vial.contrast !== 'contrast') out.push(['vial', 'Without CT contrast the marker wells barely show on CT, so their CT centroids are poorly defined.']);
      if (MK.some(m => !S.wells[m.id].act)) out.push(['wells', 'Not every marker well was filled; you need all six to check alignment across the field.']);
      if (MK.some(m => S.wells[m.id].air)) out.push(['wells', 'An air bubble in a well shifts its centroid. Fill slowly and tap the bubble out.']);
      if (S.vial.mixes < 3) out.push(['vial', 'The marker vial was not mixed, so the wells got uneven activity.']);
      if (r.contam) out.push(['cap', 'A drop of activity stayed on the phantom surface and shows as an extra hot spot. Wipe and survey before scanning.']);
      if (S.verdict && S.verdict !== correctVerdict(S)) out.push(['review', 'You chose "' + VERDICTS[S.verdict] + '". The better call was "' + VERDICTS[correctVerdict(S)] + '".']);
      return out;
    }
  });

  function correctVerdict(S) {
    const r = S.result; if (!r) return null;
    if (!r.setupOk) return 'repeat';
    return r.pass.offset ? 'pass' : 'service';
  }
  const res = api.res, gate = api.gate, log = api.log, complete = api.complete, tick = api.tick;

  function makeVial(kind) {
    const s = api.S, g = gate('vial'); if (g) return res(false, g);
    if (!s.syr.M || s.syr.M.gone) return res(false, 'Draw and assay the marker activity first.');
    if (!s.rec.M) log('vial', 'Added the activity without recording its assay.', false, true);
    const A = api.inject('M', 0.03);
    s.vial.act = { A, t: s.t }; s.vial.vol = VIAL_WATER + s.syr.M.vol; s.vial.contrast = kind;
    tick(1);
    log('vial', 'Made the marker solution with ' + (kind === 'contrast' ? 'iodinated CT contrast.' : 'plain water.'), kind === 'contrast');
    return res(true, 'Activity added to ' + VIAL_WATER + ' mL of ' + (kind === 'contrast' ? 'CT contrast' : 'water') + '. Mix it.');
  }
  function mixVial() {
    const s = api.S; if (!s.vial.act) return res(false, 'Make the marker solution first.');
    s.vial.mixes++; tick(0.3); if (s.vial.mixes >= 3) complete('vial');
    return res(true, 'Swirled and inverted the vial.' + (s.vial.mixes >= 3 ? ' Mixed.' : ''));
  }
  function fillWell(id, how) {
    const s = api.S, g = gate('wells'); if (g) return res(false, g);
    if (!s.vial.act) return res(false, 'Make the marker solution first.');
    const w = s.wells[id]; if (!w) return res(false, 'Unknown well.');
    const conc = api.actAt(s.vial.act, s.t) / s.vial.vol * (s.vial.mixes >= 3 ? 1 : 0.5 + api.rand());
    w.act = { A: conc * WELL_ML, t: s.t }; w.air = how === 'fast';
    s.vial.act = api.add(s.vial.act, -conc * WELL_ML, s.t); s.vial.vol -= WELL_ML;
    tick(0.5);
    if (MK.every(m => s.wells[m.id].act)) complete('wells');
    return res(true, 'Well ' + id.slice(1) + ' filled' + (how === 'fast' ? ' quickly; a small bubble is trapped.' : ' slowly, bubble-free.'));
  }
  function capWells(wipe, survey) {
    const s = api.S, g = gate('cap'); if (g) return res(false, g);
    if (!MK.some(m => s.wells[m.id].act)) return res(false, 'Fill the wells first.');
    s.ph.capped = true; s.ph.wiped = !!wipe; s.ph.surveyed = !!survey; tick(1.5); complete('cap');
    const found = s.ph.contam && survey;
    if (found && wipe) s.ph.contam = false;
    log('cap', 'Capped the wells' + (wipe ? ', wiped the surface' : '') + (survey ? ' and surveyed it' + (found ? ' (found and cleaned a spill)' : ', clean') : '') + '.', !!(wipe && survey));
    return res(true, 'Wells capped.' + (survey ? (found ? ' The survey meter found a spot on the surface; you wiped it clean.' : ' Survey: clean.') : ''));
  }
  function decide(v) {
    const s = api.S; if (!s.result) return res(false, 'Scan and review first.');
    if (!VERDICTS[v]) return res(false, 'Pick a decision.');
    s.verdict = v; tick(1); complete('review');
    log('review', 'Decision: ' + VERDICTS[v] + '.', v === correctVerdict(s));
    return res(true, 'Recorded your decision.');
  }

  Object.assign(api, {
    R, PH_LEN: LEN, MK, LIMIT_MM, TARGET, VERDICTS, correctVerdict: () => correctVerdict(api.S),
    GEOM: { R: R + 0.6, L: LEN + 1.2, color: 0xcfe3ef, markers: MK },
    ORIENTS: [['side', 'Lying on the pallet, axis along the scanner'], ['upright', 'Standing on its end']],
    makeVial, mixVial, fillWell, capWells, decide
  });
  root.ALIGN = api;
})(window);
