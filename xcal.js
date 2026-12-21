/* Scanner-to-dose-calibrator cross-calibration with a uniform cylinder (SUV check).
   Fill with water, add a known assayed activity, weigh for the true volume, scan with the routine
   clinical protocol, and compare the scanner's concentration with the one expected from the assay.
   The +/-5% limit, the cylinder size and the drift fault are simulator values; use your vendor's
   procedure and your physicist's limits for real cross-calibration. */
(function (root) {
  'use strict';
  const C = root.PetCore;
  const R = 10.0, LEN = 18.6;                         // cm inner radius and length
  const V_NOM = Math.round(Math.PI * R * R * LEN);    // about 5840 mL
  const TARGET_SCAN = 2.0;                            // mCi in the cylinder at scan start
  const TARE_G = 3150;                                // empty cylinder, g
  const TOL = 0.05;

  const STEPS = [
    ['qc', 'Plan', 'Confirm dose calibrator daily QC is current'],
    ['bkg', 'Plan', 'Zero and set background on the dose calibrator'],
    ['weighE', 'Fill', 'Weigh the empty, dry cylinder'],
    ['water', 'Fill', 'Fill with water, leaving about 100 mL of air for mixing'],
    ['draw', 'Hot lab', 'Draw the calibration dose so about 2 mCi is in the cylinder at scan start'],
    ['assay', 'Calibrator', 'Assay the dose within 10% of your decay-corrected target and record the time'],
    ['inject', 'Fill', 'Inject below the water surface and flush the syringe'],
    ['resid', 'Calibrator', 'Assay the residual in the syringe'],
    ['mix', 'Fill', 'Mix thoroughly while the air bubble is still there'],
    ['topoff', 'Fill', 'Top off, remove all air and check for leaks'],
    ['weighF', 'Fill', 'Weigh the full cylinder: net water mass is the volume'],
    ['place', 'Scanner', 'Place it on the pallet, axis along the scanner, centered in the field of view'],
    ['level', 'Scanner', 'Level the cylinder (shim if needed)'],
    ['lasers', 'Scanner', 'Center with the lasers in all three axes and set the landmark'],
    ['console', 'Scanner', 'Use the routine clinical protocol and enter dose, times and phantom weight'],
    ['scan', 'Scanner', 'Acquire near the planned time'],
    ['review', 'Results', 'Measure the large central ROI and decide: in tolerance or not']
  ];
  const FAULTS = {
    hotStock: 'Stock vial is 15% hotter than its label',
    calTc: 'Dose calibrator left on the Tc-99m setting',
    qcDue: 'Daily constancy not done yet today',
    clock: 'Scanner clock runs 6 minutes ahead of the dose calibrator',
    drift: 'Scanner calibration has drifted 7% high',
    tilt: 'Table sags: cylinder sits 1.5 degrees off level'
  };

  const api = C.make({
    id: 'xcal', name: 'Cross-calibration (SUV)', SHEET: 'Cross-calibration worksheet', STEPS, FAULTS, NUCS: ['F-18', 'Ga-68'],
    FOOT: 'Cross-calibration follows the usual approach: a uniform cylinder with a known assayed activity, weighed for its volume, scanned with the clinical protocol, and compared with the dose calibrator. The cylinder size, the \u00b15% limit and the drift fault are simulator values. Your vendor procedure and your physicist set the real limits. Builds on the dose calibrator lab.',
    DOSES: [['X', 'Calibration dose', 'draw', 3]],
    init(st, h) {
      st.slot = st.t0 + Math.round(70 + h.rng() * 30) * C.MIN;
      st.vTrue = Math.round(V_NOM * (1 + (h.rng() - 0.5) * 0.02));
      st.scal = (st.faults.drift ? 1.07 : 1) * (1 + h.gauss() * 0.008);
      st.ph = { tare: null, water: false, air: 0, act: null, vol: 0, mixes: 0, topped: false, gross: null, net: null, flushed: false };
      st.verdict = null;
      return st;
    },
    target(S, k) { return k === 'X' ? TARGET_SCAN / Math.pow(0.5, (S.slot - S.t) / C.MIN / C.HL_F18) : null; },
    recordStep(S, k) { return k === 'X' ? 'assay' : k === 'resX' ? 'resid' : null; },
    recordDone(S, id) { return id === 'resid'; },
    readyToCarry: S => S.ph.topped,
    placementCheck(S, orient) {
      if (orient === 'side') return { ok: true, msg: 'Lying on the pallet, axis along the scanner.' };
      return { ok: false, msg: 'Standing on its end: the uniform length along the axis is too short for the clinical protocol and the ROI.' };
    },
    consoleCheck(S, f) {
      const out = [], rec = S.rec.X;
      if ((f.nuc || 'F-18') !== window.PetNuc.id) out.push('Set the console nuclide to ' + window.PetNuc.id + '.');
      if (f.protocol !== 'wb') out.push('Use the routine clinical whole-body protocol and reconstruction; that is what you are calibrating.');
      if (rec && Math.abs(+f.activity / rec.val - 1) > 0.02) out.push('Enter the assayed activity (' + api.fmtAct(rec.val) + ').');
      if (rec && f.time !== api.fmtTime(rec.t)) out.push('Enter the assay time (' + api.fmtTime(rec.t) + ').');
      if (S.rec.resX && Math.abs((+f.residual || 0) - S.rec.resX.val) > 0.01) out.push('Enter the residual you measured.');
      if (S.ph.net && Math.abs(+f.weight * 1000 / S.ph.net - 1) > 0.01) out.push('Enter the net water mass as the weight (' + (S.ph.net / 1000).toFixed(3) + ' kg).');
      return out;
    },
    scanWindow(S) {
      const d = (S.t - S.slot) / C.MIN, A = phAct(S, S.t);
      const ok = Math.abs(d) <= 20;
      return { delay: d, ok: true, msg: 'Started the scan ' + (d >= 0 ? d.toFixed(0) + ' min after' : (-d).toFixed(0) + ' min before') + ' the planned time with ' + api.fmtAct(A) + ' in the cylinder' + (ok ? '.' : '; counts differ from the plan, but the ratio still works.') };
    },
    scanMinutes: 12,
    analyze(S) {
      const t = S.scan.t, f = S.faults, con = S.con;
      const cTrue = phAct(S, t) / S.vTrue * 37000;                       // kBq/mL
      const brF = window.PetNuc.cur.br / window.PetNuc.NUCS[con.nuc || 'F-18'].br;
      const mixBad = Math.max(0, 1 - S.ph.mixes / 5);
      const air = S.ph.topped ? 0 : 0.015;
      const cMeas = cTrue * S.scal * brF * (1 - air) * (1 + api.gauss() * 0.004);
      const tEnt = api.parseHM(con.time) || (S.rec.X ? S.rec.X.t : S.t);
      const scannerT = t + (f.clock ? 6 * C.MIN : 0);
      const Aent = Math.max(0.001, (+con.activity || 0) - (+con.residual || 0)) * window.PetNuc.decayWith(con.nuc || 'F-18', (scannerT - tEnt) / C.MIN);
      const wG = (+con.weight || 0) * 1000;
      const cExp = Aent / Math.max(1, wG) * 37000;                         // what the scanner expects, kBq/mL (water: 1 g = 1 mL)
      const ratio = cMeas / cExp;                                         // = SUVmean
      const sd = (3.5 + mixBad * 6) * Math.sqrt(2.0 / Math.max(0.2, phAct(S, t)));
      const prepOk = !!(S.rec.X && S.rec.X.setting === window.PetNuc.id && S.ph.net && Math.abs(wG / S.ph.net - 1) <= 0.01 && Math.abs(+con.activity / S.rec.X.val - 1) <= 0.02 && (con.nuc || 'F-18') === window.PetNuc.id && S.ph.topped && !f.clock);
      return { cTrue, cMeas, cExp, ratio, sd, mixBad, air, prepOk, tilt: Math.abs(api.tilt()), pass: { ratio: Math.abs(ratio - 1) <= TOL, uniform: mixBad < 0.25 } };
    },
    score(S) {
      const d = S.done, L = S.log, r = S.result || { pass: {} };
      const bad = id => L.some(e => e.step === id && !e.ok);
      const cat = (name, w, items) => ({ name, w, pts: Math.round(w * items.filter(Boolean).length / items.length) });
      const cats = [
        cat('Dose and assay', 25, [d.qc, d.bkg, d.assay && !bad('assay'), !!S.rec.resX, !L.some(e => /on Tc-99m/.test(e.text))]),
        cat('Volume by weight', 15, [d.weighE, d.weighF, S.ph.topped]),
        cat('Mixing', 10, [S.ph.mixes >= 5, S.ph.flushed]),
        cat('Positioning', 15, [S.room.orient === 'side', Math.abs(api.tilt()) <= 0.5, !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 1)]),
        cat('Console data', 15, [!bad('console')]),
        cat('Decision', 20, [S.verdict && S.verdict === correctVerdict(S)])
      ];
      const total = cats.reduce((s, c) => s + c.pts, 0), critical = L.filter(e => e.critical).map(e => e.text);
      return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
    },
    debrief(S) {
      const r = S.result, out = []; if (!r) return out;
      const pct = ((r.ratio - 1) * 100).toFixed(1);
      if (!r.pass.ratio) {
        if (S.faults.drift && r.prepOk) out.push(['review', 'Your preparation and console data were right, yet the scanner read ' + pct + '%. That points to scanner calibration drift: stop, tell the physicist, and do not use SUVs until it is recalibrated.']);
        if (S.con && S.ph.net && Math.abs(+S.con.weight * 1000 / S.ph.net - 1) > 0.01) out.push(['console', 'The weight entered was not the net water mass. With SUV the weight is the volume, so any error goes straight into the ratio.']);
        if (S.rec.X && S.con && Math.abs(+S.con.activity / S.rec.X.val - 1) > 0.02) out.push(['console', 'The activity entered was not the assayed value.']);
        if (S.con && (S.con.nuc || 'F-18') !== window.PetNuc.id) out.push(['console', 'The console nuclide did not match the ' + window.PetNuc.id + ' in the cylinder, so branching and decay corrections were wrong.']);
      }
      if (S.faults.clock) out.push(['console', 'The scanner clock runs 6 min ahead of the dose calibrator, which shifts the result by about ' + (100 * (1 - Math.pow(0.5, 6 / window.PetNuc.cur.hl))).toFixed(1) + '%. Sync clocks before cross-calibration; it can hide or fake a real drift.']);
      if (!S.ph.topped) out.push(['topoff', 'Air was left in the cylinder; the ROI must stay well away from the bubble and the volume is wrong.']);
      if (!S.done.weighE || !S.done.weighF) out.push(['weighF', 'Weigh empty and full: the printed volume is only nominal.']);
      if (S.ph.mixes < 5) out.push(['mix', 'Mixing was not thorough, so the ROI standard deviation is high and the mean depends on where you draw it.']);
      if (!S.ph.flushed) out.push(['inject', 'The syringe was not flushed, so more activity stayed in it. The residual assay only fixes that if the residual is entered at the console.']);
      if (S.verdict && S.verdict !== correctVerdict(S)) out.push(['review', 'Your decision was "' + VERDICTS[S.verdict] + '". The better call here was "' + VERDICTS[correctVerdict(S)] + '".']);
      if (window.PetNuc.id === 'Ga-68') out.push(['scan', 'Ga-68 run: sites that image Ga-68 cross-calibrate with Ga-68 too, because the dose calibrator setting and branching fraction differ from F-18.']);
      return out;
    }
  });

  const VERDICTS = { pass: 'In tolerance: release for clinical SUV use', repeat: 'Out of tolerance: my preparation or data entry is suspect, find it and repeat', service: 'Out of tolerance with a clean preparation: stop and call the physicist or service' };
  function correctVerdict(S) {
    const r = S.result; if (!r) return null;
    if (r.pass.ratio) return 'pass';
    return r.prepOk ? 'service' : 'repeat';
  }
  function phAct(S, t) { return S.ph.act ? api.actAt(S.ph.act, t) : 0; }
  const res = api.res, gate = api.gate, log = api.log, complete = api.complete, tick = api.tick;
  const S = () => api.S;

  function weighEmpty() {
    const s = S(), g = gate('weighE'); if (g) return res(false, g);
    if (s.ph.water) return res(false, 'It is already full. Tare is measured empty and dry.');
    s.ph.tare = Math.round(TARE_G + api.gauss() * 3); tick(1); complete('weighE');
    log('weighE', 'Weighed the empty cylinder: ' + s.ph.tare + ' g.');
    return res(true, 'Empty, dry cylinder with its caps: ' + s.ph.tare + ' g.');
  }
  function fillWater() {
    const s = S(), g = gate('water'); if (g) return res(false, g);
    s.ph.water = true; s.ph.air = 100; s.ph.vol = s.vTrue - 100; tick(4); complete('water');
    return res(true, 'Filled with water, about 100 mL of air left for mixing.');
  }
  function injectDose(flush) {
    const s = S(), g = gate('inject'); if (g) return res(false, g);
    if (!s.syr.X || s.syr.X.gone) return res(false, 'Draw and assay the calibration dose first.');
    if (!s.ph.water) return res(false, 'Fill the cylinder with water first.');
    if (!s.rec.X) log('inject', 'Injected without recording the assay.', false, true);
    const A = api.inject('X', flush ? 0.015 : 0.05);
    s.ph.act = { A, t: s.t }; s.ph.vol += s.syr.X.vol; s.ph.air -= s.syr.X.vol; s.ph.flushed = !!flush;
    tick(1); complete('inject');
    log('inject', flush ? 'Injected below the surface and flushed the syringe three times with phantom water.' : 'Injected without flushing the syringe.', !!flush);
    return res(true, 'Activity is in. Assay the residual, then mix.');
  }
  function mix() {
    const s = S(), g = gate('mix'); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'There is no activity in the cylinder yet.');
    s.ph.mixes += s.ph.air > 20 ? 1 : 0.4; tick(0.5);
    if (s.ph.mixes >= 5) complete('mix');
    return res(true, 'Inverted and rolled it' + (s.ph.air > 20 ? ', the bubble sweeping the length.' : '; with almost no air, mixing is slow.') + (s.ph.mixes >= 5 ? ' Mixed.' : ' Keep going.'));
  }
  function topOff() {
    const s = S(), g = gate('topoff'); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'Add the activity first.');
    s.ph.vol += s.ph.air; s.ph.air = 0; s.ph.topped = true; tick(1.5); complete('topoff');
    log('topoff', 'Topped off, removed all air and checked for leaks.');
    return res(true, 'No air left. Caps tight, no drips.');
  }
  function weighFull() {
    const s = S(), g = gate('weighF'); if (g) return res(false, g);
    if (!s.ph.topped) return res(false, 'Top off first, so the weight is the full volume.');
    const tare = s.ph.tare || TARE_G;
    s.ph.gross = Math.round(TARE_G + s.vTrue + api.gauss() * 3);
    s.ph.net = s.ph.gross - tare; tick(1); complete('weighF');
    log('weighF', 'Weighed the full cylinder: ' + s.ph.gross + ' g gross' + (s.ph.tare ? ', ' + s.ph.net + ' g net.' : ' (no tare, used the nominal empty weight).'), !!s.ph.tare);
    return res(true, 'Full: ' + s.ph.gross + ' g. Net water ' + s.ph.net + ' g, so the volume is about ' + s.ph.net + ' mL (' + (s.ph.net / 1000).toFixed(3) + ' kg for the console).');
  }
  function decide(v) {
    const s = S(); if (!s.result) return res(false, 'Scan and review first.');
    if (!VERDICTS[v]) return res(false, 'Pick a decision.');
    s.verdict = v; tick(1); complete('review');
    const right = v === correctVerdict(s);
    log('review', 'Decision: ' + VERDICTS[v] + '.', right);
    return res(true, 'Recorded your decision.');
  }

  Object.assign(api, {
    R, PH_LEN: LEN, V_NOM, TARGET_SCAN, TOL, VERDICTS, correctVerdict: () => correctVerdict(api.S),
    GEOM: { R: R + 0.6, L: LEN + 1.6, color: 0x6fb6e0 },
    ORIENTS: [['side', 'Lying on the pallet, axis along the scanner'], ['upright', 'Standing on its end']],
    weighEmpty, fillWater, injectDose, mix, topOff, weighFull, decide, phAct: () => phAct(api.S, api.S.t)
  });
  const rec0 = api.record;
  api.record = function () { const k = api.S.cal.item; const r = rec0(); if (r.ok && k === 'X' && api.S.rec.X) api.S.rec.X.tgt = TARGET_SCAN / Math.pow(0.5, (api.S.slot - api.S.rec.X.t) / C.MIN / C.HL_F18); return r; };
  root.XCAL = api;
})(window);
