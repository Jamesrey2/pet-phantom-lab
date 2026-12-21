/* Hoffman 3D brain phantom scenario. Steps follow the SCAN PET Technical Procedures Manual (fill, remove ~50 mL,
   spinal-needle injection, top off to ~10 mL then ~1 mL with mixing, roll 30-60 s, ~0.6 mCi F-18 at scan start,
   four 5-minute frames) with this site's choices: distilled water, no wetting agent. Bubble counts, release rates,
   noise and the gray/white partial-volume factor are simulation values for teaching. */
(function (root) {
  'use strict';
  const C = root.PetCore;
  const VOL = 1200;                        // mL, Data Spectrum spec ~1.2 L
  const TARGET_SCAN = 0.6;                 // mCi at scan start
  const R = 10.4, LEN = 17.5;              // cm inner radius and height (spec 208 mm x 175 mm)

  const STEPS = [
    ['qc', 'Plan', 'Confirm dose calibrator daily QC is current'],
    ['bkg', 'Plan', 'Zero and set background on the dose calibrator'],
    ['water', 'Fill', 'Fill the phantom with distilled water and let it stand'],
    ['draw', 'Hot lab', 'Draw the brain dose so about 0.6 mCi is left at scan start'],
    ['assay', 'Calibrator', 'Assay the dose within 10% of your decay-corrected target and record the time'],
    ['remove', 'Fill', 'Remove about 50 mL of water to make room for mixing'],
    ['inject', 'Fill', 'Inject through the fill port with a spinal needle, tip in open water'],
    ['resid', 'Calibrator', 'Assay the residual in the syringe'],
    ['top10', 'Fill', 'Top off to within about 10 mL and mix thoroughly'],
    ['top1', 'Fill', 'Top off to within about 1 mL and mix again'],
    ['agitate', 'Fill', 'Agitate (tilt, rotate, tap, roll) until no bubbles are trapped in the plates'],
    ['final', 'Fill', 'Top off the last mL at the fill port and seal'],
    ['inspect', 'Fill', 'Inspect for bubbles before carrying it to the scanner'],
    ['place', 'Scanner', 'Place it in the head holder, supine, frontal cortex toward the top of the gantry'],
    ['level', 'Scanner', 'Level the phantom (shim if needed)'],
    ['lasers', 'Scanner', 'Center with the lasers in all three axes and set the landmark'],
    ['console', 'Scanner', 'Choose the brain protocol and enter the dose data'],
    ['scan', 'Scanner', 'Acquire at the scheduled time: four 5-minute frames']
  ];
  const FAULTS = {
    hotStock: 'Stock vial is 15% hotter than its label',
    calTc: 'Dose calibrator left on the Tc-99m setting',
    qcDue: 'Daily constancy not done yet today',
    fresh: 'Phantom water was only just drawn (more dissolved air)',
    clock: 'Scanner clock runs 6 minutes ahead of the dose calibrator',
    tilt: 'Head holder sits 1.5 degrees off level'
  };

  const api = C.make({
    id: 'hoffman', name: 'Hoffman 3D brain', FOOT: 'Hoffman steps follow common practice for the Hoffman 3D brain phantom: distilled water, no wetting agent, about 0.6 mCi F-18 at scan start. Bubble behavior, gray/white contrast, the 2.6 ratio limit and the scanner model are simulated. Your site SOP and your physicist govern real testing. Builds on the dose calibrator lab.', STEPS, FAULTS,
    DOSES: [['D', 'Brain dose', 'draw', 3]],
    init(st, h) {
      const slot = st.t0 + Math.round(80 + h.rng() * 30) * C.MIN;
      st.slot = slot;
      st.ph = { water: null, stood: false, wetting: false, act: null, vol: 0, air: 0, removed: 0, technique: null, mixes10: 0, mixes1: 0, trapped: 0, port: 0, inspected: false, final: false, rolled: 0, hotspot: false };
      return st;
    },
    target(S, k) {
      if (k !== 'D') return null;
      return TARGET_SCAN / Math.pow(0.5, (S.slot - S.t) / C.MIN / C.HL_F18);
    },
    recordStep(S, k) { return k === 'D' ? 'assay' : k === 'resD' ? 'resid' : null; },
    recordDone(S, id) { return id === 'resid'; },
    readyToCarry: S => S.ph.final,
    placementCheck(S, orient) {
      if (orient === 'holder') return { ok: true, msg: 'In the head holder, supine, frontal cortex toward the top of the gantry.' };
      if (orient === 'rotated') return { ok: false, msg: 'Placed rotated 90 degrees: the brain will not be in the orientation the protocol expects.' };
      return { ok: false, msg: 'Placed flat on the table without the head holder: it can roll and sits too low.' };
    },
    consoleCheck(S, f) {
      const out = [];
      if (f.protocol !== 'brain') out.push('Use the brain protocol.');
      if (f.frames !== '4x5') out.push('Acquire four 5-minute frames (20 min).');
      const rec = S.rec.D;
      if (rec && Math.abs(+f.activity / rec.val - 1) > 0.02) out.push('Enter the assayed activity (' + api.fmtAct(rec.val) + ').');
      if (rec && f.time !== api.fmtTime(rec.t)) out.push('Enter the assay time (' + api.fmtTime(rec.t) + ').');
      if (S.rec.resD && Math.abs((+f.residual || 0) - S.rec.resD.val) > 0.005) out.push('Enter the residual you measured.');
      return out;
    },
    scanWindow(S) {
      const d = (S.t - S.slot) / C.MIN, A = phAct(S, S.t);
      const ok = Math.abs(d) <= 15 && A >= 0.5 && A <= 0.7;
      return { delay: d, ok, msg: 'Started the scan ' + (d >= 0 ? d.toFixed(0) + ' min after' : (-d).toFixed(0) + ' min before') + ' the scheduled time with ' + api.fmtAct(A) + ' in the phantom' + (ok ? '.' : ' (aim for about 0.6 mCi at the scheduled time).') };
    },
    scanMinutes: 22,
    analyze(S) {
      const A = phAct(S, S.scan.t);
      const noise = 0.07 * Math.sqrt(TARGET_SCAN / Math.max(0.05, A));
      const mixBad = Math.max(0, 1 - (Math.min(S.ph.mixes10, 3) + Math.min(S.ph.mixes1, 2) + Math.min(S.ph.rolled, 1)) / 6);
      const tiltDeg = Math.abs(api.tilt());
      const lm = S.room.landmark || { lateral: 3, vertical: 3, axial: 3 };
      const off = Math.hypot(lm.lateral, lm.vertical, lm.axial);
      const blur = 1 - Math.min(0.3, tiltDeg * 0.05 + Math.max(0, off - 1) * 0.04);
      const gw = 4 * 0.72 * blur * (1 + api.gauss() * 0.02);
      return {
        A, noise, mixBad, gw, bubbles: S.ph.trapped + (S.ph.final ? 0 : 0), portAir: S.ph.port, hotspot: S.ph.hotspot,
        orient: S.room.orient, tilt: tiltDeg, off,
        pass: { counts: A >= 0.5 && A <= 0.7, bubbles: S.ph.trapped === 0, gw: gw >= 2.6, uniform: mixBad < 0.25 }
      };
    },
    score(S) {
      const d = S.done, L = S.log, r = S.result || { pass: {} };
      const bad = id => L.some(e => e.step === id && !e.ok);
      const cat = (name, w, items) => ({ name, w, pts: Math.round(w * items.filter(Boolean).length / items.length) });
      const tol = S.rec.D && Math.abs(S.rec.D.val / (S.rec.D.tgt || 1) - 1) <= 0.1;
      const cats = [
        cat('Dose planning and assay', 25, [d.qc, d.bkg, d.assay && !bad('assay'), !!S.rec.resD, r.pass.counts]),
        cat('Water and injection', 20, [S.ph.water === 'distilled', S.ph.stood, S.ph.removed >= 40 && S.ph.removed <= 60, S.ph.technique === 'spinal']),
        cat('Mixing and bubbles', 20, [S.ph.mixes10 >= 3, S.ph.mixes1 >= 2, S.ph.trapped === 0, S.ph.inspected, S.ph.final]),
        cat('Positioning', 15, [S.room.orient === 'holder', Math.abs(api.tilt()) <= 0.5, !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 1)]),
        cat('Console and protocol', 10, [!bad('console')]),
        cat('Image result', 10, [r.pass.bubbles, r.pass.gw, r.pass.uniform])
      ];
      void tol;
      const total = cats.reduce((s, c) => s + c.pts, 0), critical = L.filter(e => e.critical).map(e => e.text);
      return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
    },
    debrief(S) {
      const r = S.result, out = []; if (!r) return out;
      if (!r.pass.counts) out.push(['assay', 'The phantom held ' + api.fmtAct(r.A) + ' at scan start; the target is about 0.6 mCi. Decay-correct the draw to the scheduled scan time.']);
      if (r.bubbles) out.push(['agitate', r.bubbles + ' bubble' + (r.bubbles > 1 ? 's were' : ' was') + ' still trapped between the plates. They show as cold holes in the cortex. Tilt, rotate and tap until the inspection is clear.']);
      if (S.ph.water !== 'distilled') out.push(['water', 'Tap water carries more dissolved air and minerals. This site uses distilled water.']);
      if (!S.ph.stood) out.push(['water', 'Freshly drawn water releases more bubbles. Let it stand for several hours or fill the day before.']);
      if (r.hotspot) out.push(['inject', 'The needle tip was pushed against the plates. A scratch or a pocket of undiluted activity shows as a hot spot.']);
      if (S.ph.technique === 'short') out.push(['inject', 'A short needle left the activity near the port, so mixing took longer.']);
      if (r.mixBad >= 0.25) out.push(['top10', 'Mixing was not thorough, so the activity is uneven from one end of the brain to the other.']);
      if (r.orient !== 'holder') out.push(['place', 'The phantom was not in the head holder in the patient orientation.']);
      if (r.tilt > 0.5) out.push(['level', 'The phantom was ' + r.tilt.toFixed(1) + '\u00b0 off level, which blurs gray/white contrast.']);
      if (r.off > 1) out.push(['lasers', 'The phantom was ' + r.off.toFixed(1) + ' cm off center at the landmark.']);
      if (S.faults.clock) out.push(['console', 'The scanner clock runs 6 min ahead of the dose calibrator. Sync clocks before phantom work.']);
      return out;
    }
  });

  function phAct(S, t) { return S.ph.act ? api.actAt(S.ph.act, t) : 0; }
  const res = api.res, gate = api.gate, log = api.log, complete = api.complete, tick = api.tick;
  const S = () => api.S;

  function fillWater(type, stood) {
    const s = S(), g = gate('water'); if (g) return res(false, g);
    s.ph.water = type; s.ph.stood = !!stood; s.ph.vol = VOL; s.ph.air = 0;
    let b = 9 + Math.floor(api.rand() * 5);
    if (type !== 'distilled') b += 6;
    if (!stood || s.faults.fresh) b += 7;
    s.ph.trapped = b;
    tick(stood ? 1 : 8); complete('water');
    log('water', 'Filled the phantom with ' + type + ' water' + (stood ? ' that had stood overnight.' : ', freshly drawn.'), type === 'distilled' && stood);
    return res(true, 'Phantom full of ' + type + ' water. Small bubbles cling to the plates; you will work them out after the activity goes in.');
  }
  function removeWater(ml) {
    const s = S(), g = gate('remove'); if (g) return res(false, g);
    ml = +ml; if (!(ml > 0) || ml > 150) return res(false, 'Enter a volume between 1 and 150 mL.');
    s.ph.removed = ml; s.ph.vol -= ml; s.ph.air += ml; tick(1); complete('remove');
    const ok = ml >= 40 && ml <= 60;
    log('remove', 'Removed ' + ml + ' mL of water.', ok);
    return res(true, 'Removed ' + ml + ' mL.' + (ok ? '' : ' About 50 mL is the usual amount.'));
  }
  function injectDose(tech) {
    const s = S(), g = gate('inject'); if (g) return res(false, g);
    if (!s.syr.D || s.syr.D.gone) return res(false, 'Draw and assay the brain dose first.');
    if (!s.ph.removed) return res(false, 'Remove some water first, or the phantom will overflow.');
    if (!s.rec.D) log('inject', 'Injected the dose without recording its assay.', false, true);
    const A = api.inject('D', tech === 'spinal' ? 0.02 : 0.04);
    s.ph.act = { A, t: s.t }; s.ph.vol += s.syr.D.vol; s.ph.air -= s.syr.D.vol; s.ph.technique = tech;
    if (tech === 'stab') s.ph.hotspot = true;
    tick(1); complete('inject');
    log('inject', tech === 'spinal' ? 'Injected through the fill port with a spinal needle, tip in open water.' : tech === 'stab' ? 'Injected with the needle tip pushed against the plates.' : 'Injected with a short needle at the port.', tech === 'spinal');
    return res(true, tech === 'spinal' ? 'Dose is in. Assay the residual, then top off and mix.' : tech === 'stab' ? 'Dose is in, but the needle tip scraped the plates.' : 'Dose is in, but it sits near the port; it will need more mixing.');
  }
  function topTo(left) {
    const s = S(), id = left === 10 ? 'top10' : 'top1';
    const g = gate(id); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'Inject the dose first.');
    if (s.ph.air <= left) return res(false, 'There is already less than ' + left + ' mL of air.');
    s.ph.vol += s.ph.air - left; s.ph.air = left; tick(1);
    return res(true, 'Topped off, about ' + left + ' mL of air left. Now mix.');
  }
  function mix() {
    const s = S();
    if (!s.ph.act) return res(false, 'There is no activity in the phantom yet.');
    const stage = s.ph.air > 5 ? 10 : 1;
    const id = stage === 10 ? 'top10' : 'top1';
    const g = gate(id); if (g) return res(false, g);
    const eff = s.ph.technique === 'short' ? 0.6 : 1;
    if (stage === 10) { s.ph.mixes10 += eff; if (s.ph.mixes10 >= 3 && s.ph.air <= 10) complete('top10'); }
    else { s.ph.mixes1 += eff; if (s.ph.mixes1 >= 2) complete('top1'); }
    release(0.08);
    tick(0.5);
    const n = stage === 10 ? s.ph.mixes10 : s.ph.mixes1, need = stage === 10 ? 3 : 2;
    return res(true, 'Inverted and rolled the phantom.' + (n < need ? ' Keep going.' : ' Mixed.'));
  }
  function release(frac) {
    const s = S(); if (!s.ph.trapped) return 0;
    const n = Math.min(s.ph.trapped, Math.max(1, Math.round(s.ph.trapped * frac * (0.7 + api.rand() * 0.6))));
    s.ph.trapped -= n; s.ph.port += n; return n;
  }
  function agitate(kind) {
    const s = S(), g = gate('agitate'); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'Inject the dose first.');
    const f = { tilt: 0.35, tap: 0.22, roll: 0.18 }[kind] || 0.2;
    if (kind === 'roll') s.ph.rolled++;
    const n = release(f); tick(kind === 'roll' ? 1 : 0.5);
    if (s.ph.trapped === 0) complete('agitate');
    const what = { tilt: 'Tilted and rotated the phantom so trapped air could rise to the port', tap: 'Tapped around the sides', roll: 'Rolled it on absorbent pads for 30 to 60 seconds' }[kind];
    return res(true, what + '. ' + (n ? n + ' bubble' + (n > 1 ? 's' : '') + ' worked free to the fill port.' : 'Nothing moved.') + (s.ph.trapped ? ' Some are still clinging to the plates.' : ''));
  }
  function finalTop() {
    const s = S(), g = gate('final'); if (g) return res(false, g);
    if (!s.ph.act) return res(false, 'Inject the dose first.');
    const removed = s.ph.port; s.ph.vol += s.ph.air; s.ph.air = 0; s.ph.port = 0; s.ph.final = true; tick(1); complete('final');
    if (s.ph.trapped) log('final', 'Sealed with ' + s.ph.trapped + ' bubbles still trapped in the plates.', false);
    else log('final', 'Topped off the last mL and sealed; no air left.');
    return res(true, 'Topped off the last mL' + (removed ? ' and the ' + removed + ' freed bubble' + (removed > 1 ? 's' : '') : '') + ', then sealed the port.');
  }
  function inspect() {
    const s = S(), g = gate('inspect'); if (g) return res(false, g);
    s.ph.inspected = true; tick(0.5);
    if (s.ph.trapped === 0 && s.ph.final) { complete('inspect'); log('inspect', 'Inspected: no bubbles.'); return res(true, 'Held it up to the light: no bubbles in the plates or at the port.'); }
    log('inspect', 'Inspected and found ' + (s.ph.trapped + s.ph.port) + ' bubbles.', false);
    return res(true, 'You can see ' + (s.ph.trapped + s.ph.port) + ' bubble' + (s.ph.trapped + s.ph.port === 1 ? '' : 's') + '. Keep agitating' + (s.ph.final ? ', then open the port and top off again.' : '.'));
  }
  function reopen() { const s = S(); s.ph.final = false; s.ph.air = 1; delete s.done.final; delete s.done.inspect; tick(0.5); return res(true, 'Opened the fill port again.'); }

  Object.assign(api, {
    VOL, TARGET_SCAN, R, PH_LEN: LEN,
    ORIENTS: [['holder', 'Head holder, supine, frontal toward top'], ['rotated', 'Head holder, rotated 90\u00b0'], ['flat', 'Flat on the table, no holder']],
    fillWater, removeWater, injectDose, topTo, mix, agitate, finalTop, inspect, reopen, phAct: () => phAct(api.S, api.S.t)
  });
  /* keep the target for scoring */
  const rec0 = api.record;
  api.record = function () { const k = api.S.cal.item; const r = rec0(); if (r.ok && k === 'D' && api.S.rec.D) api.S.rec.D.tgt = TARGET_SCAN / Math.pow(0.5, (api.S.slot - api.S.rec.D.t) / C.MIN / C.HL_F18); return r; };
  root.HOFFMAN = api;
})(window);
