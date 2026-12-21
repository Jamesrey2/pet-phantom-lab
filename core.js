/* Shared lab machinery for the Hoffman and NEMA scenarios: clock, decay, logging, step gating,
   stock and dilution vials, tuberculin draws, the dose calibrator, and the scanner-room positioning.
   No DOM access. Each scenario file calls PetCore.make(spec) and adds its own steps. */
(function (root) {
  'use strict';
  const MIN = 60e3, TZ = 'America/Phoenix';
  const NUC = () => window.PetNuc.cur;
  const DIAL = { 'F-18': 450, 'Tc-99m': 80, 'Ga-68': 442, 'I-131': 151 };
  let rng = Math.random;
  const gauss = () => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  const decay = dtMin => Math.pow(0.5, dtMin / NUC().hl);
  const actAt = (x, t) => x ? x.A * decay((t - x.t) / MIN) : 0;
  const add = (x, A, t) => ({ A: actAt(x, t) + A, t });
  const fmtTime = t => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(t);
  const fmtClock = t => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(t);
  const fmtAct = mCi => window.PetUnits.fmt(mCi);
  const parseHM = hm => { const m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); return m ? Date.parse('2026-12-21T' + m[1].padStart(2, '0') + ':' + m[2] + ':00-07:00') : null; };

  function make(spec) {
    let S;
    const api = {};
    const res = (ok, msg) => ({ ok, msg });
    const tick = min => { S.t += Math.round(min * MIN); };
    const log = (step, text, ok, critical) => S.log.push({ t: S.t, step, text, ok: ok !== false, critical: !!critical });
    const complete = id => { if (!S.done[id]) S.done[id] = S.t; };
    const nextStep = () => spec.STEPS.find(s => !S.done[s[0]]);
    function gate(id) {
      if (S.mode !== 'guided') return null;
      const i = spec.STEPS.findIndex(s => s[0] === id);
      if (i < 0) return null;
      const missing = spec.STEPS.slice(0, i).find(s => !S.done[s[0]]);
      return missing ? 'Not yet: first ' + missing[2].charAt(0).toLowerCase() + missing[2].slice(1) + '.' : null;
    }

    function fresh(opts) {
      opts = opts || {};
      const mode = opts.mode || 'guided';
      const faults = Object.assign({}, opts.faults || {});
      if (mode === 'assessment' && !opts.faults) Object.keys(spec.FAULTS).forEach(k => { if (rng() < 0.35) faults[k] = true; });
      const t0 = Date.parse('2026-12-21T07:30:00-07:00');
      const cr = NUC().conc, stockLabel = +(cr[0] + rng() * (cr[1] - cr[0])).toFixed(1);
      const st = {
        kind: spec.id, nuc: NUC().id, mode, faults, t: t0, t0,
        stock: { label: stockLabel, vol: NUC().vol, act: { A: stockLabel * NUC().vol * (faults.hotStock ? 1.15 : 1), t: t0 } },
        dil: null, syr: {}, rec: {},
        cal: { setting: faults.calTc ? 'Tc-99m' : NUC().id, item: null, qcDone: !faults.qcDue, bkgDone: false, bias: 1 + gauss() * 0.004 },
        room: { placed: false, orient: null, z: 0, x: 0, h: 0, zTable: null, shim: false, lasers: false, landmark: null, tableSag: faults.tilt ? 1.5 : 0.2, plate: !!faults.plate },
        con: null, scan: null, result: null, done: {}, log: []
      };
      return spec.init ? spec.init(st, { rng, gauss }) : st;
    }

    /* planning and calibrator setup */
    function doQC() {
      if (S.cal.qcDone) { log('qc', 'Confirmed daily constancy and QC are current.'); complete('qc'); tick(0.5); return res(true, 'QC log shows daily constancy, linearity and accuracy are current.'); }
      tick(4); S.cal.qcDone = true; complete('qc'); log('qc', 'Ran daily constancy (Cs-137) before use.');
      return res(true, 'Daily constancy was not done. You ran it now: Cs-137 within 2%. QC is current.');
    }
    function doBkg() {
      const g = gate('bkg'); if (g) return res(false, g);
      if (S.cal.item) return res(false, 'Take the source out of the chamber before setting background.');
      tick(1); S.cal.bkgDone = true; complete('bkg'); log('bkg', 'Zeroed and set background on the dose calibrator.');
      return res(true, 'Background set: 0.4 \u00b5Ci.');
    }

    /* hot lab */
    const stockConc = t => actAt(S.stock.act, t) / S.stock.vol;
    function makeDilution(stockMl, waterMl) {
      stockMl = +stockMl; waterMl = +waterMl;
      if (!(stockMl > 0) || !(waterMl >= 0)) return res(false, 'Enter the stock volume and water volume.');
      if (stockMl > S.stock.vol) return res(false, 'Only ' + S.stock.vol.toFixed(2) + ' mL left in the stock vial.');
      const A = stockConc(S.t) * stockMl * (1 + gauss() * (stockMl < 0.05 ? 0.12 : 0.01));
      S.stock.act = add(S.stock.act, -A, S.t); S.stock.vol -= stockMl;
      S.dil = { act: { A, t: S.t }, vol: stockMl + waterMl };
      tick(2); log('dil', 'Made a dilution vial: ' + stockMl + ' mL stock + ' + waterMl + ' mL water.');
      return res(true, 'Dilution vial ready.');
    }
    function draw(which, fromKey, ml) {
      const d = spec.DOSES.find(x => x[0] === which); if (!d) return res(false, 'Unknown dose.');
      const id = d[2];
      const g = gate(id); if (g) return res(false, g);
      ml = +ml; const cap = d[3] || 1;
      if (!(ml > 0)) return res(false, 'Enter a volume.');
      if (ml > cap) return res(false, 'That syringe holds ' + cap + ' mL.');
      const src = fromKey === 'dil' ? S.dil : null;
      if (fromKey === 'dil' && !src) return res(false, 'Make a dilution vial first.');
      const vol = fromKey === 'dil' ? src.vol : S.stock.vol;
      if (ml > vol) return res(false, 'Not enough volume in the vial.');
      const conc = fromKey === 'dil' ? actAt(src.act, S.t) / src.vol : stockConc(S.t);
      const small = ml < 0.05;
      const A = conc * ml * (1 + gauss() * (small ? 0.12 : 0.012));
      if (fromKey === 'dil') { src.act = add(src.act, -A, S.t); src.vol -= ml; } else { S.stock.act = add(S.stock.act, -A, S.t); S.stock.vol -= ml; }
      S.syr[which] = { act: { A, t: S.t }, vol: ml, from: fromKey };
      delete S.rec[which];
      tick(1); complete(id);
      log(id, 'Drew ' + ml + ' mL from the ' + (fromKey === 'dil' ? 'dilution vial' : 'stock vial') + ' for ' + d[1] + '.' + (small ? ' Under 0.05 mL is hard to draw accurately.' : ''), !small);
      return res(true, d[1] + ' drawn. Assay it in the dose calibrator.');
    }
    function adjust(which, ml) {
      const sy = S.syr[which]; if (!sy || sy.gone) return res(false, 'Draw that dose first.');
      ml = +ml; if (!(ml > 0) || ml >= sy.vol) return res(false, 'Enter a volume to push back, less than ' + sy.vol + ' mL.');
      const A = actAt(sy.act, S.t) * ml / sy.vol;
      sy.act = add(sy.act, -A, S.t); sy.vol = +(sy.vol - ml).toFixed(3);
      if (sy.from === 'dil') { S.dil.act = add(S.dil.act, A, S.t); S.dil.vol += ml; } else { S.stock.act = add(S.stock.act, A, S.t); S.stock.vol += ml; }
      delete S.rec[which]; tick(0.5);
      return res(true, 'Pushed ' + ml + ' mL back. Re-assay.');
    }
    /* inject a syringe's contents into a container {act, ...}; keeps a residual */
    function inject(which, keep) {
      const sy = S.syr[which]; if (!sy || sy.gone) return null;
      const all = actAt(sy.act, S.t), A = all * (1 - (keep == null ? 0.02 : keep));
      sy.res = { A: all - A, t: S.t }; sy.gone = true;
      return A;
    }

    /* dose calibrator */
    function items() {
      const out = [];
      spec.DOSES.forEach(d => {
        const sy = S.syr[d[0]];
        if (sy && !sy.gone) out.push({ key: d[0], label: d[1] + ' syringe' });
        if (sy && sy.gone) out.push({ key: 'res' + d[0], label: d[1] + ' syringe (residual)' });
      });
      (spec.extraItems ? spec.extraItems(S) : []).forEach(i => out.push(i));
      if (S.dil) out.push({ key: 'dil', label: 'Dilution vial' });
      out.push({ key: 'stock', label: NUC().stock });
      return out;
    }
    function label(k) { const it = items().find(i => i.key === k); if (it) return it.label; const d = spec.DOSES.find(x => x[0] === k || 'res' + x[0] === k); return d ? d[1] + (k.startsWith('res') ? ' syringe (residual)' : ' syringe') : k; }
    function trueAct(k, t) {
      if (k === 'stock') return actAt(S.stock.act, t);
      if (k === 'dil') return S.dil ? actAt(S.dil.act, t) : 0;
      if (k.startsWith('res')) { const sy = S.syr[k.slice(3)]; return sy && sy.res ? actAt(sy.res, t) : 0; }
      if (S.syr[k]) return actAt(S.syr[k].act, t);
      return spec.extraAct ? spec.extraAct(S, k, t) : 0;
    }
    const setSetting = n => { S.cal.setting = n; };
    const place = k => { S.cal.item = k && items().some(i => i.key === k) ? k : null; };
    function reading() {
      const bkg = S.cal.bkgDone ? 0 : 0.0015;
      const f = DIAL[NUC().id] / DIAL[S.cal.setting];
      if (!S.cal.item) return bkg * f;
      return trueAct(S.cal.item, S.t) * S.cal.bias * f * (1 + gauss() * 0.002) + bkg;
    }
    function record() {
      const k = S.cal.item; if (!k) return res(false, 'Put something in the chamber first.');
      const hook = spec.recordStep ? spec.recordStep(S, k) : null;
      if (hook) { const g = gate(hook); if (g) return res(false, g); }
      const val = reading();
      S.rec[k] = { val, t: S.t, setting: S.cal.setting };
      tick(0.5);
      let msg = 'Recorded ' + label(k) + ': ' + fmtAct(val) + ' at ' + fmtTime(S.t) + '.';
      let ok = S.cal.bkgDone && S.cal.setting === NUC().id;
      if (S.cal.setting !== NUC().id) msg += ' The calibrator is on ' + S.cal.setting + '!';
      const tgt = spec.target ? spec.target(S, k) : null;
      if (tgt) {
        const dev = (val / tgt - 1) * 100, inTol = Math.abs(dev) <= (spec.tolPct || 10);
        msg += ' Target ' + fmtAct(tgt) + ', ' + (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%.' + (inTol ? ' Within ' + (spec.tolPct || 10) + '%.' : ' Outside ' + (spec.tolPct || 10) + '%: adjust and re-assay.');
        if (inTol && S.cal.setting === NUC().id && hook) complete(hook);
        log(hook || 'cal', 'Assayed ' + label(k) + ': ' + fmtAct(val) + ' (' + (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%) on ' + S.cal.setting + '.', ok && inTol);
      } else {
        if (hook && spec.recordDone && spec.recordDone(S, hook)) complete(hook);
        log(hook || 'cal', 'Assayed ' + label(k) + ': ' + fmtAct(val) + ' on ' + S.cal.setting + '.', ok);
      }
      return res(true, msg);
    }

    /* scanner room */
    const tilt = () => S.room.tableSag - (S.room.shim ? (S.room.tableSag > 1 ? 1.4 : 0.6) : 0);
    function placePhantom(orient, zcm) {
      const g = gate('place'); if (g) return res(false, g);
      if (spec.readyToCarry && !spec.readyToCarry(S)) return res(false, 'Finish preparing the phantom first.');
      if (!S.room.placed) { S.room.x = +((rng() - 0.5) * 6).toFixed(1); S.room.h = +(-6 - rng() * 6).toFixed(1); S.room.zTable = +(22 + rng() * 18).toFixed(1); }
      S.room.placed = true; S.room.orient = orient; S.room.z = +zcm; tick(1);
      const p = spec.placementCheck(S, orient, +zcm);
      if (p.ok) complete('place');
      log('place', p.msg, p.ok);
      return res(true, p.msg);
    }
    function setShim(on) { S.room.shim = !!on; }
    function checkLevel() {
      const g = gate('level'); if (g) return res(false, g);
      const t = tilt(); tick(0.5);
      if (Math.abs(t) <= 0.5) { complete('level'); return res(true, 'Bubble level reads ' + t.toFixed(1) + '\u00b0. Level.'); }
      return res(true, 'Bubble level reads ' + t.toFixed(1) + '\u00b0. Shim the low end.');
    }
    function laserState() { const r = S.room; return { lateral: r.x, vertical: r.h, axial: r.zTable == null ? 99 : r.zTable }; }
    function setLandmark() {
      const g = gate('lasers'); if (g) return res(false, g);
      if (!S.room.placed) return res(false, 'Place the phantom first.');
      if (!S.room.lasers) return res(false, 'Turn on the lasers first.');
      const L = laserState(); S.room.landmark = Object.assign({}, L); tick(0.5);
      const ok = Math.abs(L.lateral) <= 0.5 && Math.abs(L.vertical) <= 0.5 && Math.abs(L.axial) <= 1;
      if (ok) complete('lasers');
      log('lasers', 'Set landmark. Offsets: lateral ' + L.lateral.toFixed(1) + ' cm, vertical ' + L.vertical.toFixed(1) + ' cm, axial ' + L.axial.toFixed(1) + ' cm.', ok);
      return res(true, ok ? 'Landmark set with the phantom centered.' : 'Landmark set, but the phantom is not centered on all three lasers.');
    }
    function enterConsole(f) {
      const g = gate('console'); if (g) return res(false, g);
      S.con = Object.assign({}, f); tick(1.5);
      const issues = spec.consoleCheck(S, f);
      complete('console');
      log('console', 'Entered console data: ' + Object.keys(f).map(k => k + ' ' + f[k]).join(', ') + '.', issues.length === 0);
      return res(true, issues.length ? 'Saved, with problems a reviewer would flag: ' + issues.join(' ') : 'Console data saved.');
    }
    function acquire() {
      const g = gate('scan'); if (g) return res(false, g);
      if (!S.room.placed || (spec.readyToCarry && !spec.readyToCarry(S))) return res(false, 'Prepare the phantom and place it on the table first.');
      if (!S.room.landmark) return res(false, 'Set the landmark first.');
      if (!S.con) return res(false, 'Enter the console data first.');
      const w = spec.scanWindow(S);
      S.scan = { t: S.t, delay: w.delay };
      log('scan', w.msg, w.ok, !w.ok);
      tick(spec.scanMinutes || 15); complete('scan');
      S.result = spec.analyze(S, api);
      return res(true, 'Scan complete.');
    }

    Object.assign(api, {
      id: spec.id, name: spec.name, STEPS: spec.STEPS, FAULTS: spec.FAULTS, DOSES: spec.DOSES, FOOT: spec.FOOT, SHEET: spec.SHEET, NUCS: spec.NUCS || ['F-18'], TABS: spec.TABS, DIAL,
      reset(opts) { S = fresh(opts); return S; }, setRng(f) { rng = f; },
      tick, now: () => S.t, fmtTime, fmtClock, fmtAct, nextStep, gate, log, complete, res, actAt, add, decay, gauss: () => gauss(), rand: () => rng(), parseHM,
      doQC, doBkg, makeDilution, draw, adjust, inject, items, label, setSetting, place, reading, record, trueAct,
      placePhantom, setShim, tilt, checkLevel, laserState, setLandmark, enterConsole, acquire,
      stockConc: () => stockConc(S.t),
      score: () => spec.score(S, api), debrief: () => spec.debrief(S, api)
    });
    Object.defineProperty(api, 'S', { get: () => S, enumerable: true });
    Object.defineProperty(api, 'HL_F18', { get: () => NUC().hl, enumerable: true });   // half-life of the run's nuclide (name kept for older callers)
    S = fresh();
    return api;
  }

  root.PetCore = { make, MIN, DIAL };
  Object.defineProperty(root.PetCore, 'HL_F18', { get: () => NUC().hl });
})(window);
