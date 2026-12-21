/* ACR PET phantom scenario: lab state, actions, physics and scoring. No DOM access here.
   Procedure follows the ACR Accreditation Support page "Phantom Testing: PET" (revised Nov 2026).
   Recovery coefficients, noise, and artifact sizes are simulation values for teaching, not ACR data. */
(function (root) {
  'use strict';
  const MIN = 60e3;
  const NUC = () => window.PetNuc.cur;
  const TZ = 'America/Phoenix';
  const V_BG = 5800;                      // mL, background volume implied by the ACR dose table (Dose B / patient dose x 70 kg)
  const BAG_ML = 1000;
  const WEIGHT_G = 70000;

  /* ACR table: usual whole-body FDG dose -> Dose A (cylinders) and Dose B (background), mCi */
  const ROWS = [
    { pt: 4, A: 0.14, B: 0.33 }, { pt: 6, A: 0.21, B: 0.50 }, { pt: 8, A: 0.28, B: 0.66 },
    { pt: 10, A: 0.35, B: 0.83 }, { pt: 12, A: 0.42, B: 0.99 }, { pt: 14, A: 0.49, B: 1.15 },
    { pt: 16, A: 0.56, B: 1.32 }, { pt: 18, A: 0.63, B: 1.48 }, { pt: 20, A: 0.70, B: 1.65 }
  ];
  /* Dial settings (Capintec-style calibration numbers) used by the simulated dose calibrator */
  const DIAL = { 'F-18': 450, 'Tc-99m': 80, 'Ga-68': 442, 'I-131': 151 };

  /* Faceplate cylinders. Positions in mm from the phantom axis (transaxial view). */
  /* Faceplate inserts: all seven sit on one ring; the phantom center is background. Angles start at the top, clockwise. */
  const ring = (i, r) => { const a = (-90 + i * 360 / 7) * Math.PI / 180; return { x: +(r * Math.cos(a)).toFixed(1), y: +(r * Math.sin(a)).toFixed(1) }; };
  const CYL = [
    Object.assign({ id: 'c8', d: 8, label: '8 mm', want: 'hot' }, ring(0, 60)),
    Object.assign({ id: 'c12', d: 12, label: '12 mm', want: 'hot' }, ring(1, 60)),
    Object.assign({ id: 'c16', d: 16, label: '16 mm', want: 'hot' }, ring(2, 60)),
    Object.assign({ id: 'c25', d: 25, label: '25 mm', want: 'hot' }, ring(3, 60)),
    Object.assign({ id: 'bone', d: 25, label: 'Teflon (bone)', want: 'solid', fixed: true }, ring(4, 60)),
    Object.assign({ id: 'w25', d: 25, label: '25 mm (2nd)', want: 'cold' }, ring(5, 60)),
    Object.assign({ id: 'a25', d: 25, label: '25 mm (3rd, by fill cap)', want: 'air' }, ring(6, 60))
  ];
  /* Resolution section: six pie sectors of solid rods; the rod insert fills with the background solution.
     Rod diameters follow the ACR phantom (4.8 to 12.7 mm); rod layout and spacing (2 x diameter) are drawn for teaching. */
  const ROD_D = [4.8, 6.4, 7.9, 9.5, 11.1, 12.7];
  const RODS = (function () {
    const out = [];
    ROD_D.forEach((d, k) => {
      const a0 = (-90 + k * 60) * Math.PI / 180, a1 = a0 + Math.PI / 3, s = 2 * d;
      for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) {
        const x = i * s + (j % 2) * s / 2, y = j * s * Math.sqrt(3) / 2;
        const r = Math.hypot(x, y); if (r < 10 + d / 2 || r > 88 - d / 2) continue;
        let a = Math.atan2(y, x); while (a < a0) a += 2 * Math.PI; if (a > a1) continue;
        const da = Math.min(a - a0, a1 - a) * r; if (da < d * 0.75) continue;
        out.push({ x, y, d, sector: k });
      }
    });
    return out;
  })();
  const FWHM_MM = 7.0;  // simulated reconstructed resolution of the generic scanner
  const RC = { c8: 0.38, c12: 0.62, c16: 0.84, c25: 1.0 };  // simulated SUVmax recovery

  const STEPS = [
    ['qc', 'Plan', 'Confirm dose calibrator daily QC is current'],
    ['bkg', 'Plan', 'Zero and set background on the dose calibrator'],
    ['row', 'Plan', 'Pick the ACR dose row (round up between rows)'],
    ['drawA', 'Hot lab', 'Draw Dose A in a tuberculin syringe'],
    ['drawB', 'Hot lab', 'Draw Dose B in a tuberculin syringe'],
    ['assayA', 'Calibrator', 'Assay Dose A within 10% and record time (starts the 1 h clock)'],
    ['assayB', 'Calibrator', 'Assay Dose B within 10% and record time'],
    ['injA', 'Fill', 'Inject Dose A into the 1000 mL water bag'],
    ['flushA', 'Fill', 'Flush the Dose A syringe several times'],
    ['mixBag', 'Fill', 'Mix the bag well'],
    ['td1', 'Fill', 'Withdraw 50/60 mL from the bag as Test Dose 1'],
    ['cyl', 'Fill', 'Withdraw 40 mL and fill the 8, 12, 16, 25 mm cylinders; 2nd 25 mm cold water; 3rd 25 mm air'],
    ['water', 'Fill', 'Fill the phantom body with water'],
    ['teflon', 'Fill', 'Check the Teflon cylinder is secure, then fasten the faceplate'],
    ['injB', 'Fill', 'Inject Dose B into the phantom and flush the syringe'],
    ['mixPh', 'Fill', 'Mix the phantom thoroughly (an air bubble helps)'],
    ['td2', 'Fill', 'Withdraw 50/60 mL from the phantom as Test Dose 2'],
    ['assayTD', 'Calibrator', 'Assay Test Doses 1 and 2 and record them'],
    ['retTD2', 'Fill', 'Return Test Dose 2 to the phantom'],
    ['topoff', 'Fill', 'Fill the remaining air space with water'],
    ['mix2', 'Fill', 'Mix again'],
    ['resid', 'Calibrator', 'Assay the residuals in the Dose A and Dose B syringes'],
    ['place', 'Scanner', 'Place the phantom on its side at the end of the table, clear of metal'],
    ['level', 'Scanner', 'Align parallel to the table and level it (shim if needed)'],
    ['lasers', 'Scanner', 'Center the phantom with the lasers and set the landmark'],
    ['console', 'Scanner', 'Enter protocol and phantom data at the console'],
    ['scan', 'Scanner', 'Acquire 1 h after the Dose A assay (within 30 min)']
  ];

  let rng = Math.random;
  function gauss() { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
  const pick = a => a[Math.floor(rng() * a.length)];
  const decay = dtMin => Math.pow(0.5, dtMin / NUC().hl);
  const actAt = (x, t) => x ? x.A * decay((t - x.t) / MIN) : 0;       // x = {A (mCi), t (ms)}
  const add = (x, A, t) => { const cur = actAt(x, t); return { A: cur + A, t }; };
  const fmtTime = t => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(t);
  const fmtClock = t => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(t);

  const FAULTS = {
    hotStock: 'Stock vial is 15% hotter than its label',
    calTc: 'Dose calibrator left on the Tc-99m setting',
    qcDue: 'Daily constancy not done yet today',
    clock: 'Scanner clock runs 6 minutes ahead of the dose calibrator',
    tilt: 'Table sags: phantom sits 1.5 degrees off level',
    plate: 'Table end has a metal plate under the first 15 cm'
  };

  function fresh(opts) {
    opts = opts || {};
    const mode = opts.mode || 'guided';
    const faults = Object.assign({}, opts.faults || {});
    if (mode === 'assessment' && !opts.faults) {
      Object.keys(FAULTS).forEach(k => { if (rng() < 0.35) faults[k] = true; });
    }
    const t0 = Date.parse('2026-12-21T07:30:00-07:00');
    const siteDose = pick([5, 7, 9, 10, 11, 13, 15]);
    const stockLabel = NUC().id === 'F-18' ? +(30 + rng() * 45).toFixed(1) : +(NUC().conc[0] + rng() * (NUC().conc[1] - NUC().conc[0])).toFixed(1);        // mCi/mL at t0
    const stockTrue = stockLabel * (faults.hotStock ? 1.15 : 1);
    return {
      kind: 'acr', nuc: NUC().id, mode, faults, t: t0, t0, siteDose,
      stock: { label: stockLabel, vol: NUC().vol, act: { A: stockTrue * NUC().vol, t: t0 } },
      dil: null,                  // dilution vial {act, vol}
      row: null,
      syr: {},                    // A, B, TD1, TD2, CYL: {act, vol, from}
      rec: {},                    // recorded assays: key -> {val, t, setting}
      cal: { setting: faults.calTc ? 'Tc-99m' : NUC().id, item: null, qcDone: !faults.qcDue, bkgDone: false, bias: 1 + gauss() * 0.004 },
      bag: { act: null, vol: BAG_ML, mixes: 0, td1Out: false },
      cyl: Object.fromEntries(CYL.map(c => [c.id, c.fixed ? 'solid' : 'empty'])),
      cylAct: {},                 // id -> concentration ref {A per mL, t}
      ph: { water: false, teflon: false, faceplate: false, act: null, vol: 0, air: 0, mixes: 0, mixes2: 0, td2Out: false, td2Back: false, topped: false, flushB: false },
      flushA: 0,
      room: {
        placed: false, orient: null, z: 0, x: 0, h: 0, zTable: null, shim: false, lasers: false, landmark: null, inBore: false,
        tableSag: faults.tilt ? 1.5 : 0.2, plate: !!faults.plate
      },
      con: null, scan: null,
      done: {}, log: [], warn: []
    };
  }

  let S = fresh();
  const now = () => S.t;
  function tick(min) { S.t += Math.round(min * MIN); }
  function log(step, text, ok, critical) {
    S.log.push({ t: S.t, step, text, ok: ok !== false, critical: !!critical });
  }
  function stepIndex(id) { return STEPS.findIndex(s => s[0] === id); }
  function nextStep() { return STEPS.find(s => !S.done[s[0]]); }
  function complete(id) { if (!S.done[id]) { S.done[id] = S.t; } }
  /* Guided mode refuses steps that come too early. Returns an error string or null. */
  function gate(id) {
    if (S.mode !== 'guided') return null;
    const i = stepIndex(id);
    const missing = STEPS.slice(0, i).find(s => !S.done[s[0]] && !OPTIONAL[s[0]]);
    return missing ? 'Not yet: first ' + missing[2].charAt(0).toLowerCase() + missing[2].slice(1) + '.' : null;
  }
  const OPTIONAL = {};

  function res(ok, msg, extra) { return Object.assign({ ok, msg }, extra || {}); }

  /* ---------- Planning ---------- */
  function doQC() {
    if (S.cal.qcDone) { log('qc', 'Confirmed daily constancy and QC are current.'); complete('qc'); tick(0.5); return res(true, 'QC log shows daily constancy, linearity and accuracy are current.'); }
    tick(4); S.cal.qcDone = true; log('qc', 'Ran daily constancy (Cs-137) before use.'); complete('qc');
    return res(true, 'Daily constancy was not done. You ran it now: Cs-137 within 2%. QC is current.');
  }
  function doBkg() {
    const g = gate('bkg'); if (g) return res(false, g);
    if (S.cal.item) return res(false, 'Take the source out of the chamber before setting background.');
    tick(1); S.cal.bkgDone = true; complete('bkg'); log('bkg', 'Zeroed and set background on the dose calibrator.');
    return res(true, 'Background set: 0.4 \u00b5Ci.');
  }
  function chooseRow(pt) {
    const g = gate('row'); if (g) return res(false, g);
    const r = ROWS.find(x => x.pt === pt); if (!r) return res(false, 'Unknown row.');
    const right = ROWS.find(x => x.pt >= S.siteDose);
    S.row = r; complete('row');
    const ok = r.pt === right.pt;
    log('row', 'Chose the ' + r.pt + ' mCi row: Dose A ' + r.A + ' mCi, Dose B ' + r.B + ' mCi.' + (ok ? '' : ' Correct row for a ' + S.siteDose + ' mCi site is ' + right.pt + ' mCi.'), ok, !ok);
    return res(true, ok ? 'Row set.' : 'Row set.');
  }

  /* ---------- Hot lab ---------- */
  function stockConc(t) { return actAt(S.stock.act, t) / S.stock.vol; }
  function makeDilution(stockMl, waterMl) {
    stockMl = +stockMl; waterMl = +waterMl;
    if (!(stockMl > 0) || !(waterMl >= 0)) return res(false, 'Enter the stock volume and water volume.');
    if (stockMl > S.stock.vol) return res(false, 'Only ' + S.stock.vol.toFixed(2) + ' mL left in the stock vial.');
    const err = 1 + gauss() * (stockMl < 0.05 ? 0.12 : 0.01);
    const A = stockConc(S.t) * stockMl * err;
    S.stock.act = add(S.stock.act, -A, S.t); S.stock.vol -= stockMl;
    S.dil = { act: { A, t: S.t }, vol: stockMl + waterMl };
    tick(2); log('drawA', 'Made a dilution vial: ' + stockMl + ' mL stock + ' + waterMl + ' mL water.');
    return res(true, 'Dilution vial ready: ' + (A / S.dil.vol).toFixed(3) + ' mCi/mL (label math, check it in the calibrator).');
  }
  function draw(which, fromKey, ml) {
    const id = which === 'A' ? 'drawA' : 'drawB';
    const g = gate(id); if (g) return res(false, g);
    ml = +ml;
    if (!(ml > 0)) return res(false, 'Enter a volume.');
    if (ml > 1) return res(false, 'A tuberculin syringe holds 1 mL.');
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
    log(id, 'Drew ' + ml + ' mL from the ' + (fromKey === 'dil' ? 'dilution vial' : 'stock vial') + ' for Dose ' + which + '.' + (small ? ' Under 0.05 mL is hard to draw accurately in a tuberculin syringe.' : ''), !small);
    return res(true, 'Dose ' + which + ' drawn. Assay it in the dose calibrator.');
  }
  function adjust(which, ml) {
    const sy = S.syr[which]; if (!sy) return res(false, 'Draw Dose ' + which + ' first.');
    ml = +ml; if (!(ml > 0) || ml >= sy.vol) return res(false, 'Enter a volume to push back, less than ' + sy.vol + ' mL.');
    const frac = ml / sy.vol, A = actAt(sy.act, S.t) * frac;
    sy.act = add(sy.act, -A, S.t); sy.vol = +(sy.vol - ml).toFixed(3);
    const back = sy.from === 'dil' ? S.dil : null;
    if (back) { back.act = add(back.act, A, S.t); back.vol += ml; } else { S.stock.act = add(S.stock.act, A, S.t); S.stock.vol += ml; }
    delete S.rec[which]; tick(0.5);
    return res(true, 'Pushed ' + ml + ' mL back. Re-assay.');
  }

  /* ---------- Dose calibrator ---------- */
  function items() {
    const out = [];
    ['A', 'B', 'TD1', 'TD2'].forEach(k => { if (S.syr[k] && !S.syr[k].gone) out.push({ key: k, label: label(k) }); });
    if (S.syr.A && S.syr.A.gone) out.push({ key: 'resA', label: 'Dose A syringe (residual)' });
    if (S.syr.B && S.syr.B.gone) out.push({ key: 'resB', label: 'Dose B syringe (residual)' });
    if (S.dil) out.push({ key: 'dil', label: 'Dilution vial' });
    out.push({ key: 'stock', label: NUC().stock });
    return out;
  }
  function label(k) {
    return { A: 'Dose A syringe', B: 'Dose B syringe', TD1: 'Test Dose 1 (bag)', TD2: 'Test Dose 2 (phantom)', resA: 'Dose A syringe (residual)', resB: 'Dose B syringe (residual)', dil: 'Dilution vial', stock: NUC().stock }[k] || k;
  }
  function trueAct(k, t) {
    if (k === 'stock') return actAt(S.stock.act, t);
    if (k === 'dil') return S.dil ? actAt(S.dil.act, t) : 0;
    if (k === 'resA') return actAt(S.syr.A.res, t);
    if (k === 'resB') return actAt(S.syr.B.res, t);
    return S.syr[k] ? actAt(S.syr[k].act, t) : 0;
  }
  function setSetting(n) { S.cal.setting = n; }
  function place(k) { S.cal.item = k && items().some(i => i.key === k) ? k : null; }
  function reading() {
    const k = S.cal.item;
    const bkg = S.cal.bkgDone ? 0 : 0.0004 + 0.0011;
    if (!k) return bkg * (DIAL[NUC().id] / DIAL[S.cal.setting]);
    const A = trueAct(k, S.t) * S.cal.bias * (DIAL[NUC().id] / DIAL[S.cal.setting]);
    return A * (1 + gauss() * 0.002) + bkg;
  }
  function record() {
    const k = S.cal.item; if (!k) return res(false, 'Put something in the chamber first.');
    const isTD = k === 'TD1' || k === 'TD2', isRes = k === 'resA' || k === 'resB';
    const id = k === 'A' ? 'assayA' : k === 'B' ? 'assayB' : isTD ? 'assayTD' : isRes ? 'resid' : null;
    if (id) { const g = gate(id); if (g) return res(false, g); }
    const val = reading();
    S.rec[k] = { val, t: S.t, setting: S.cal.setting };
    tick(0.5);
    let msg = 'Recorded ' + label(k) + ': ' + fmtAct(val) + ' at ' + fmtTime(S.t) + '.';
    let ok = true;
    if (S.cal.setting !== NUC().id) { ok = false; msg += ' The calibrator is on ' + S.cal.setting + '!'; }
    if (!S.cal.bkgDone) ok = false;
    if ((k === 'A' || k === 'B') && S.row) {
      const tgt = S.row[k], dev = (val / tgt - 1) * 100;
      const inTol = Math.abs(dev) <= 10;
      msg += ' Target ' + tgt.toFixed(2) + ' mCi, ' + (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%.' + (inTol ? ' Within 10%.' : ' Outside 10%: adjust and re-assay.');
      if (inTol && S.cal.setting === NUC().id) complete(id);
      log(id, 'Assayed Dose ' + k + ': ' + fmtAct(val) + ' (' + (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%) on ' + S.cal.setting + '.', ok && inTol);
    } else {
      if (isTD && S.rec.TD1 && S.rec.TD2) complete('assayTD');
      if (isRes && S.rec.resA && S.rec.resB) complete('resid');
      log(id || 'cal', 'Assayed ' + label(k) + ': ' + fmtAct(val) + ' on ' + S.cal.setting + '.', ok);
    }
    if (isTD && S.rec.TD1 && S.rec.TD2) {
      const r = S.rec.TD1.val / S.rec.TD2.val;
      msg += ' Test dose ratio TD1/TD2 = ' + r.toFixed(2) + ' (designed about 2.45).';
    }
    return res(true, msg);
  }
  function fmtAct(mCi) { return window.PetUnits.fmt(mCi); }

  /* ---------- Fill station ---------- */
  function injectA() {
    const g = gate('injA'); if (g) return res(false, g);
    const sy = S.syr.A; if (!sy || sy.gone) return res(false, 'Draw and assay Dose A first.');
    if (!S.rec.A) log('injA', 'Injected Dose A without recording its assay.', false, true);
    const A = actAt(sy.act, S.t) * 0.97;            // 3% stays in the syringe before flushing
    sy.res = { A: actAt(sy.act, S.t) - A, t: S.t }; sy.gone = true;
    S.bag.act = add(S.bag.act, A, S.t); S.bag.vol += sy.vol;
    tick(1); complete('injA'); log('injA', 'Injected Dose A into the 1000 mL water bag.');
    return res(true, 'Dose A is in the bag. Flush the syringe by drawing bag water back and forth.');
  }
  function flushA() {
    const g = gate('flushA'); if (g) return res(false, g);
    const sy = S.syr.A; if (!sy || !sy.gone) return res(false, 'Inject Dose A first.');
    const move = actAt(sy.res, S.t) * 0.7;
    sy.res = add(sy.res, -move, S.t); S.bag.act = add(S.bag.act, move, S.t);
    S.flushA++; tick(0.3);
    if (S.flushA >= 3) complete('flushA');
    return res(true, 'Flushed ' + S.flushA + ' time' + (S.flushA > 1 ? 's' : '') + '.' + (S.flushA < 3 ? ' Flush a few more times.' : ''));
  }
  function mixBag() {
    const g = gate('mixBag'); if (g) return res(false, g);
    if (!S.bag.act) return res(false, 'The bag has no activity yet.');
    S.bag.mixes++; tick(0.2);
    if (S.bag.mixes >= 5) complete('mixBag');
    return res(true, 'Kneaded and inverted the bag (' + S.bag.mixes + ').' + (S.bag.mixes < 5 ? ' Keep mixing.' : ' Well mixed.'));
  }
  function bagConc(t) { return actAt(S.bag.act, t) / S.bag.vol; }
  function mixFactor(m, need) { return m >= need ? 1 : 1 - (need - m) / need; }
  function drawTD1(ml) {
    const g = gate('td1'); if (g) return res(false, g);
    ml = +ml; if (ml !== 50 && ml !== 60) return res(false, 'Use a 50 or 60 mL syringe, full.');
    if (!S.bag.act) return res(false, 'Put Dose A in the bag first.');
    const c = bagConc(S.t) * (1 + (1 - mixFactor(S.bag.mixes, 5)) * (rng() - 0.5) * 0.8);
    S.syr.TD1 = { act: { A: c * ml, t: S.t }, vol: ml };
    S.bag.act = add(S.bag.act, -c * ml, S.t); S.bag.vol -= ml; S.bag.td1Out = true;
    tick(1); complete('td1'); log('td1', 'Withdrew ' + ml + ' mL Test Dose 1 from the bag.');
    return res(true, 'Test Dose 1 set aside. Assay it later.');
  }
  function fillCyl(id, what) {
    const g = gate('cyl'); if (g) return res(false, g);
    const c = CYL.find(x => x.id === id); if (!c || c.fixed) return res(false, 'That cylinder is not fillable.');
    if (S.ph.faceplate) return res(false, 'The faceplate is fastened. Cylinders are filled before the background.');
    if (what === 'hot' && !S.bag.act) return res(false, 'The bag has no activity yet.');
    S.cyl[id] = what;
    if (what === 'hot') {
      const mf = mixFactor(S.bag.mixes, 5);
      S.cylAct[id] = { A: bagConc(S.t) * (1 + (1 - mf) * (rng() - 0.5) * 0.8), t: S.t };
    } else delete S.cylAct[id];
    tick(0.8);
    const filled = CYL.filter(x => !x.fixed).every(x => S.cyl[x.id] !== 'empty' || x.want === 'air');
    const touched = CYL.filter(x => !x.fixed && x.want !== 'air').every(x => S.cyl[x.id] !== 'empty');
    if (touched) complete('cyl');
    return res(true, c.label + ': ' + (what === 'hot' ? 'filled from the bag' : what === 'cold' ? 'filled with cold water' : 'left empty (air)') + '.' + (filled ? '' : ''));
  }
  function fillWater() {
    const g = gate('water'); if (g) return res(false, g);
    S.ph.water = true; S.ph.vol = V_BG - 80; S.ph.air = 80; tick(3); complete('water');
    log('water', 'Filled the phantom body with water, leaving a little air.');
    return res(true, 'Body filled with water, about 80 mL of air left for mixing.');
  }
  function checkTeflon(ok) {
    S.ph.teflon = !!ok; tick(0.2);
    return res(true, ok ? 'Teflon cylinder is seated and secure.' : '');
  }
  function fastenFaceplate() {
    const g = gate('teflon'); if (g) return res(false, g);
    if (!S.ph.water) return res(false, 'Fill the body with water first.');
    if (!S.ph.teflon) log('teflon', 'Fastened the faceplate without checking the Teflon cylinder.', false);
    S.ph.faceplate = true; tick(1); complete('teflon'); log('teflon', 'Fastened the faceplate.');
    return res(true, 'Faceplate fastened.');
  }
  function injectB() {
    const g = gate('injB'); if (g) return res(false, g);
    const sy = S.syr.B; if (!sy || sy.gone) return res(false, 'Draw and assay Dose B first.');
    if (!S.ph.faceplate) return res(false, 'Fasten the faceplate first.');
    if (!S.rec.B) log('injB', 'Injected Dose B without recording its assay.', false, true);
    const A = actAt(sy.act, S.t) * 0.97;
    sy.res = { A: actAt(sy.act, S.t) - A, t: S.t }; sy.gone = true;
    // flush
    const move = sy.res.A * 0.85; sy.res = add(sy.res, -move, S.t);
    S.ph.act = add(S.ph.act, A + move, S.t); S.ph.vol += sy.vol; S.ph.air -= sy.vol;
    tick(1); complete('injB'); log('injB', 'Injected Dose B into the phantom and flushed the syringe.');
    return res(true, 'Dose B injected and flushed.');
  }
  function mixPhantom() {
    const g = gate(S.done.retTD2 ? 'mix2' : 'mixPh'); if (g) return res(false, g);
    if (!S.ph.act) return res(false, 'No activity in the phantom yet.');
    const second = !!(S.done.retTD2 || S.done.topoff);
    const eff = second || S.ph.air > 20 ? 1 : 0.4;   // without an air bubble the first mix is slow
    if (second) { S.ph.mixes2 += eff; if (S.ph.mixes2 >= 4) complete('mix2'); }
    else { S.ph.mixes += eff; if (S.ph.mixes >= 6) complete('mixPh'); }
    tick(0.5);
    const n = second ? S.ph.mixes2 : S.ph.mixes, need = second ? 4 : 6;
    return res(true, (eff < 1 ? 'Little air left, so mixing is slow. ' : '') + 'Inverted and rolled the phantom.' + (n < need ? ' Keep going.' : ' Looks uniform.'));
  }
  function phConc(t) { return actAt(S.ph.act, t) / S.ph.vol; }
  function drawTD2(ml) {
    const g = gate('td2'); if (g) return res(false, g);
    ml = +ml; if (ml !== 50 && ml !== 60) return res(false, 'Use a 50 or 60 mL syringe, full.');
    if (!S.ph.act) return res(false, 'Inject Dose B first.');
    const mf = mixFactor(S.ph.mixes, 6);
    const c = phConc(S.t) * (1 + (1 - mf) * (rng() - 0.3) * 1.2);
    S.syr.TD2 = { act: { A: c * ml, t: S.t }, vol: ml };
    S.ph.act = add(S.ph.act, -c * ml, S.t); S.ph.vol -= ml; S.ph.air += ml; S.ph.td2Out = true;
    tick(1); complete('td2'); log('td2', 'Withdrew ' + ml + ' mL Test Dose 2 from the phantom.');
    return res(true, 'Test Dose 2 drawn. Assay both test doses.');
  }
  function returnTD2() {
    const g = gate('retTD2'); if (g) return res(false, g);
    const sy = S.syr.TD2; if (!sy || sy.gone) return res(false, 'No Test Dose 2 to return.');
    if (!S.rec.TD2) log('retTD2', 'Returned Test Dose 2 before assaying it.', false);
    S.ph.act = add(S.ph.act, actAt(sy.act, S.t), S.t); S.ph.vol += sy.vol; S.ph.air -= sy.vol; sy.gone = true; S.ph.td2Back = true;
    tick(0.5); complete('retTD2'); log('retTD2', 'Returned Test Dose 2 to the phantom.');
    return res(true, 'Test Dose 2 is back in the phantom.');
  }
  function topOff() {
    const g = gate('topoff'); if (g) return res(false, g);
    if (!S.ph.water) return res(false, 'Fill the body first.');
    S.ph.vol += S.ph.air; S.ph.air = 0; S.ph.topped = true; tick(1); complete('topoff');
    log('topoff', 'Topped off the phantom; no air left.');
    return res(true, 'Air space filled with water.');
  }

  /* ---------- Scanner room ---------- */
  const TABLE_END = 0;          // phantom z on pallet, cm from pallet head end (0 = flush with end)
  function placePhantom(orient, zcm) {
    const g = gate('place'); if (g) return res(false, g);
    if (!S.ph.faceplate) return res(false, 'Finish filling first.');
    if (!S.room.placed) { S.room.x = +((rng() - 0.5) * 6).toFixed(1); S.room.h = +(-6 - rng() * 6).toFixed(1); S.room.zTable = +(22 + rng() * 18).toFixed(1); }
    S.room.placed = true; S.room.orient = orient; S.room.z = +zcm; tick(1);
    const overPlate = S.room.plate && S.room.z < 15;
    const ok = orient === 'side' && !overPlate;
    if (ok) complete('place');
    return res(true, orient !== 'side' ? 'The ACR phantom goes on its side.' : overPlate ? 'The phantom sits over the metal plate. Slide it clear.' : 'Phantom on its side at the end of the table.');
  }
  function setShim(on) { S.room.shim = !!on; }
  function tilt() { return S.room.tableSag - (S.room.shim ? (S.room.tableSag > 1 ? 1.4 : 0.6) : 0); }
  function checkLevel() {
    const g = gate('level'); if (g) return res(false, g);
    const t = tilt(); tick(0.5);
    if (Math.abs(t) <= 0.5) { complete('level'); return res(true, 'Bubble level reads ' + t.toFixed(1) + '\u00b0. Level.'); }
    return res(true, 'Bubble level reads ' + t.toFixed(1) + '\u00b0. Shim the low end.');
  }
  /* Laser geometry: isocenter height 0 (table moves), lateral 0. Phantom radius 10.2 cm. */
  const R = 10.2, PH_LEN = 18.6;
  function laserState() {
    const r = S.room;
    const lateral = r.x;                      // cm, phantom axis offset from sagittal laser
    const vertical = r.h;                      // cm, phantom axis offset from coronal laser
    const axial = r.zTable == null ? 99 : r.zTable;   // cm between axial laser and phantom mid-length
    return { lateral, vertical, axial };
  }
  function setLandmark() {
    const g = gate('lasers'); if (g) return res(false, g);
    if (!S.room.lasers) return res(false, 'Turn on the lasers first.');
    const L = laserState();
    S.room.landmark = { lateral: L.lateral, vertical: L.vertical, axial: L.axial };
    tick(0.5);
    const ok = Math.abs(L.lateral) <= 0.5 && Math.abs(L.vertical) <= 0.5 && Math.abs(L.axial) <= 1;
    if (ok) complete('lasers');
    log('lasers', 'Set landmark. Offsets: lateral ' + L.lateral.toFixed(1) + ' cm, vertical ' + L.vertical.toFixed(1) + ' cm, axial ' + L.axial.toFixed(1) + ' cm.', ok);
    return res(true, ok ? 'Landmark set with the phantom centered.' : 'Landmark set, but the phantom is not centered on all three lasers.');
  }
  function enterConsole(f) {
    const g = gate('console'); if (g) return res(false, g);
    S.con = Object.assign({}, f); tick(1.5);
    const issues = [];
    if (f.protocol !== 'wb') issues.push('Use the routine whole-body protocol.');
    if (+f.zoom !== 1) issues.push('Zoom must be 1.');
    if (+f.weight !== 70) issues.push('Enter 70 kg for the phantom.');
    if (S.row && Math.abs(+f.activity - S.row.pt) > 0.01) issues.push('Enter the administered activity from the ACR table row (' + S.row.pt + ' mCi).');
    if (!f.time) issues.push('Enter the assay time.');
    if ((f.nuc || 'F-18') !== NUC().id) issues.push('Set the console nuclide to ' + NUC().id + '.');
    complete('console');
    log('console', 'Entered console data: ' + f.activity + ' mCi at ' + f.time + ', residual ' + f.residual + ' mCi, ' + f.weight + ' kg, zoom ' + f.zoom + ', protocol ' + f.protocol + ', nuclide ' + (f.nuc || 'F-18') + '.', issues.length === 0);
    return res(true, issues.length ? 'Saved, with problems a reviewer would flag: ' + issues.join(' ') : 'Console data saved.');
  }
  function parseHM(hm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hm || ''); if (!m) return null;
    const d = new Date(S.t0); // same day
    return Date.parse('2026-12-21T' + m[1].padStart(2, '0') + ':' + m[2] + ':00-07:00');
  }
  function acquire() {
    const g = gate('scan'); if (g) return res(false, g);
    if (!S.room.placed || !S.ph.faceplate) return res(false, 'Fill the phantom and place it on the table first.');
    if (!S.room.landmark) return res(false, 'Set the landmark first.');
    if (!S.con) return res(false, 'Enter the console data first.');
    if (!S.rec.A) return res(false, 'There is no Dose A assay time to work from.');
    const tScan = S.t;
    const dt = (tScan - S.rec.A.t) / MIN;
    S.scan = { t: tScan, delay: dt };
    tick(12); complete('scan');
    const inWin = dt >= 30 && dt <= 90;
    log('scan', 'Started the scan ' + dt.toFixed(0) + ' min after the Dose A assay.', inWin, !inWin);
    S.result = analyze();
    return res(true, 'Scan complete.');
  }

  /* ---------- Results ---------- */
  function analyze() {
    const t = S.scan.t;
    const f = S.faults;
    // what the scanner believes was injected, decayed to scan time
    const tEnt = parseHM(S.con.time) || S.rec.B.t;
    const scannerT = t + (f.clock ? 6 * MIN : 0);
    const conNuc = S.con.nuc || 'F-18', PN = window.PetNuc;
    const Aent = (+S.con.activity - (+S.con.residual || 0)) * PN.decayWith(conNuc, (scannerT - tEnt) / MIN);
    const suvK = WEIGHT_G / Aent * (NUC().br / PN.NUCS[conNuc].br);   // SUV = conc (mCi/mL) * suvK; wrong console nuclide = wrong branching and decay
    const gaRC = NUC().id === 'Ga-68' ? { c8: 0.74, c12: 0.85, c16: 0.93, c25: 0.98 } : {};
    // true concentrations
    let bg = phConc(t);
    const mixBad = 1 - mixFactor(S.ph.mixes + S.ph.mixes2, 6);
    const plate = S.room.plate && S.room.z < 15 ? 0.94 : 1;
    const tiltDeg = Math.abs(tilt());
    const align = S.room.landmark || { lateral: 9, vertical: 9, axial: 9 };
    const blur = 1 - Math.min(0.25, tiltDeg * 0.04 + Math.max(0, Math.abs(align.axial) - 1) * 0.03);
    const bgMean = bg * suvK * plate * (1 + mixBad * (rng() - 0.5) * 0.5) * (1 + gauss() * 0.01);
    const cyl = {};
    CYL.forEach(c => {
      const st = S.cyl[c.id];
      let v;
      if (st === 'hot') v = actAt(S.cylAct[c.id], t) * suvK * (RC[c.id] || 1) * (gaRC[c.id] || 1) * blur * plate * (1.08 + Math.abs(gauss()) * 0.04);
      else if (st === 'cold') v = bgMean * 0.12;
      else if (st === 'solid') v = bgMean * 0.08;
      else v = bgMean * 0.05;  // air / empty
      cyl[c.id] = v;
    });
    const ratio = cyl.c16 / cyl.c25;
    const pass = {
      bg: bgMean >= 0.90 && bgMean <= 1.10,
      c25: cyl.c25 > 1.87 && cyl.c25 < 2.91,
      ratio: ratio > 0.7
    };
    return { bgMean, cyl, ratio, pass, noise: 0.06 + mixBad * 0.2, artifacts: { air: !S.ph.topped ? S.ph.air : 0, plate: plate < 1, tilt: tiltDeg } };
  }

  function score() {
    const d = S.done, L = S.log;
    const bad = id => L.some(e => e.step === id && !e.ok);
    const cat = (name, w, items) => {
      const got = items.filter(Boolean).length;
      return { name, w, pts: Math.round(w * got / items.length), items: items.length, got };
    };
    const r = S.result || {};
    const tol = k => S.rec[k] && S.row && Math.abs(S.rec[k].val / S.row[k] - 1) <= 0.1;
    const cats = [
      cat('Calculations and planning', 25, [d.row && !bad('row'), d.qc, d.bkg, S.scan && S.scan.delay >= 30 && S.scan.delay <= 90]),
      cat('Dose handling', 20, [tol('A'), tol('B'), !L.some(e => / on (Tc-99m|Ga-68|I-131|F-18)\./.test(e.text) && !e.text.includes(' on ' + NUC().id + '.')), !!(S.rec.resA && S.rec.resB), !bad('drawA') && !bad('drawB')]),
      cat('Filling and mixing', 20, [S.flushA >= 3, S.bag.mixes >= 5, CYL.every(c => c.fixed || S.cyl[c.id] === c.want || (c.want === 'air' && S.cyl[c.id] === 'empty')), S.ph.mixes >= 6, S.ph.td2Back, S.ph.topped, S.ph.teflon]),
      cat('Positioning', 15, [S.room.orient === 'side', !(S.room.plate && S.room.z < 15), Math.abs(tilt()) <= 0.5, !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 1)]),
      cat('Console and protocol', 10, [!bad('console')]),
      cat('Image result', 10, [r.pass && r.pass.bg, r.pass && r.pass.c25, r.pass && r.pass.ratio])
    ];
    const total = cats.reduce((s, c) => s + c.pts, 0);
    const critical = L.filter(e => e.critical).map(e => e.text);
    return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
  }

  /* Debrief: link each problem to the step that caused it */
  function debrief() {
    const out = [];
    const r = S.result; if (!r) return out;
    const pct = (a, b) => ((a / b - 1) * 100);
    if (!r.pass.bg) {
      if (S.faults.clock) out.push(['console', 'Background SUV is off. The scanner clock runs 6 min ahead of the dose calibrator, so the scanner decay-corrects the wrong amount. Sync clocks before phantom work.']);
      if (S.rec.B && S.row && Math.abs(pct(S.rec.B.val, S.row.B)) > 10) out.push(['assayB', 'Dose B was ' + pct(S.rec.B.val, S.row.B).toFixed(0) + '% from target, so background SUV moved with it.']);
      if (S.con && S.row && Math.abs(+S.con.activity - S.row.pt) > 0.01) out.push(['console', 'The activity entered at the console was not the table value (' + S.row.pt + ' mCi). SUV scales directly with it.']);
      if (S.ph.mixes < 6) out.push(['mixPh', 'The phantom was not mixed thoroughly, so the background is not uniform.']);
    }
    if (!r.pass.c25) {
      if (S.rec.A && S.row && Math.abs(pct(S.rec.A.val, S.row.A)) > 10) out.push(['assayA', 'Dose A was ' + pct(S.rec.A.val, S.row.A).toFixed(0) + '% from target, which sets the cylinder concentration.']);
      if (S.cyl.c25 !== 'hot') out.push(['cyl', 'The 25 mm cylinder was not filled from the bag.']);
      if (S.bag.mixes < 5) out.push(['mixBag', 'The bag was not mixed well before filling the cylinders.']);
      if (S.flushA < 3) out.push(['flushA', 'The Dose A syringe was not flushed, so part of Dose A never reached the bag.']);
    }
    if (S.con && (S.con.nuc || 'F-18') !== NUC().id) out.push(['console', 'The console nuclide was ' + (S.con.nuc || 'F-18') + ' but the phantom holds ' + NUC().id + '. The scanner used the wrong half-life and branching fraction, so every SUV is off.']);
    if (NUC().id === 'Ga-68') out.push(['scan', 'Ga-68 run: the longer positron range lowers small-cylinder recovery, and ACR limits are written for F-18. Treat this run as practice.']);
    if (S.faults.clock && r.pass.bg) out.push(['console', 'The scanner clock runs 6 min ahead of the dose calibrator. That shifted every SUV by about 4% here; sync clocks before phantom work.']);
    if (r.artifacts.air) out.push(['topoff', 'An air bubble shows at the top of the phantom: the air space was not topped off.']);
    if (r.artifacts.plate) out.push(['place', 'The phantom sat over the metal plate, which lowered values in the posterior part of the image.']);
    if (r.artifacts.tilt > 0.5) out.push(['level', 'The phantom was ' + r.artifacts.tilt.toFixed(1) + '\u00b0 off level, which blurs the cylinders along the axis.']);
    if (S.ph.td2Out && !S.ph.td2Back) out.push(['retTD2', 'Test Dose 2 was never returned, so 50-60 mL of background activity is missing.']);
    if (S.scan && (S.scan.delay < 30 || S.scan.delay > 90)) out.push(['scan', 'The scan started ' + S.scan.delay.toFixed(0) + ' min after the Dose A assay; ACR allows 60 \u00b1 30 min.']);
    if (S.cal.setting !== NUC().id || S.log.some(e => /on Tc-99m/.test(e.text))) out.push(['assayA', 'At least one assay was made on the wrong nuclide setting. Always check the setting before you measure.']);
    return out;
  }

  function reset(opts) { S = fresh(opts); return S; }
  function setRng(f) { rng = f; }

  root.ACR = {
    id: 'acr', name: 'ACR PET phantom', DOSES: [['A', 'Dose A', 'drawA', 1], ['B', 'Dose B', 'drawB', 1]], ORIENTS: [['side', 'On its side'], ['upright', 'Standing upright']],
    get S() { return S; }, get FWHM_MM() { return FWHM_MM + NUC().extraFwhm; }, get HL_F18() { return NUC().hl; }, NUCS: ['F-18', 'Ga-68'],
    ROWS, CYL, RODS, ROD_D, STEPS, FAULTS, DIAL, V_BG, R, PH_LEN,
    reset, setRng, tick, now, fmtTime, fmtClock, fmtAct, nextStep, gate,
    doQC, doBkg, chooseRow, makeDilution, draw, adjust, items, label, setSetting, place, reading, record,
    injectA, flushA, mixBag, drawTD1, fillCyl, fillWater, checkTeflon, fastenFaceplate, injectB, mixPhantom, drawTD2, returnTD2, topOff,
    placePhantom, setShim, tilt, checkLevel, laserState, setLandmark, enterConsole, acquire, score, debrief,
    stockConc: () => stockConc(S.t), bagConc: () => S.bag.act ? bagConc(S.t) : 0, phConc: () => S.ph.act ? phConc(S.t) : 0
  };
})(window);
