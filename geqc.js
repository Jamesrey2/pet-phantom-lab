/* Daily PET QC with a sealed Ge-68 cylinder. Check the source, mount it in the QC holder, center it,
   run the vendor-style daily QC and decide what to do with the result. Parameter names, baselines and
   limits are generic simulator values; follow your vendor's daily QC manual. */
(function (root) {
  'use strict';
  const C = root.PetCore;
  const HL_GE_D = 270.95;                          // Ge-68 half-life, days
  const R = 10.0, LEN = 27.0;                      // cm, generic daily QC cylinder
  const MIN_MCI = 0.5;                             // simulator minimum for a normal daily QC
  const BLOCKS = 48;                               // detector modules around the ring (generic)

  const STEPS = [
    ['source', 'Plan', 'Check the source label, decay it to today and confirm it is in date'],
    ['place', 'Scanner', 'Mount the cylinder in the daily QC holder at the end of the pallet'],
    ['lasers', 'Scanner', 'Center it with the lasers and set the landmark'],
    ['console', 'Scanner', 'Pick the daily QC protocol and enter the source data'],
    ['scan', 'Scanner', 'Run the daily QC acquisition'],
    ['review', 'Results', 'Review every parameter and decide whether to release the scanner']
  ];
  const FAULTS = {
    deadBlock: 'One detector module has failed',
    gain: 'Energy gains have drifted (photopeak low)',
    oldSource: 'The Ge-68 source is past its replacement date',
    offCenter: 'The holder was not seated, so the source sits 2 cm off center'
  };
  const VERDICTS = {
    pass: 'All in limits: release the scanner for patients',
    repeat: 'Reposition the source and repeat the daily QC',
    recal: 'Run the vendor gain/energy calibration, then repeat',
    source: 'Low source activity: extend the acquisition, flag the source for replacement',
    service: 'Do not scan patients: call service'
  };

  const api = C.make({
    id: 'geqc', name: 'Daily QC (Ge-68)', SHEET: 'Daily QC record', STEPS, FAULTS, DOSES: [], TABS: ['plan', 'scan', 'res'],
    FOOT: 'Daily QC with a sealed Ge-68 cylinder. Parameter names, baselines and limits here are generic simulator values, not any vendor\u2019s. Follow your scanner\u2019s daily QC manual and its action limits.',
    init(st, h) {
      const days = st.faults.oldSource ? 640 + Math.round(h.rng() * 60) : 150 + Math.round(h.rng() * 200);
      st.src = { calA: +(1.8 + h.rng() * 0.6).toFixed(2), calDate: st.t0 - days * 86400e3, days, serial: 'GE68-' + (4000 + Math.floor(h.rng() * 5000)) };
      st.src.today = st.src.calA * Math.pow(0.5, days / HL_GE_D);
      st.src.useBy = st.src.calDate + 547 * 86400e3;   // about 18 months
      st.srcEntry = null; st.verdict = null;
      st.room.tableSag = 0;
      return st;
    },
    placementCheck(S, orient) {
      if (orient === 'holder') return { ok: true, msg: 'Mounted in the daily QC holder.' };
      return { ok: false, msg: 'Laid loose on the pallet: it can roll and will not be reproducible day to day.' };
    },
    consoleCheck(S, f) {
      const out = [];
      if (f.protocol !== 'dqc') out.push('Pick the daily QC protocol.');
      if (Math.abs(+f.activity / S.src.today - 1) > 0.03) out.push('Enter the source activity decayed to today.');
      return out;
    },
    scanWindow() { return { delay: 0, ok: true, msg: 'Ran the daily QC acquisition.' }; },
    scanMinutes: 8,
    analyze(S) {
      const f = S.faults, lm = S.room.landmark || { lateral: 3, vertical: 3, axial: 3 };
      const off = Math.hypot(lm.lateral, lm.vertical) + (f.offCenter ? 2 : 0) + (S.room.orient === 'holder' ? 0 : 1.5);
      const actF = S.src.today / 1.4;                       // relative to the baseline activity
      const counts = actF * (1 + api.gauss() * 0.01);
      const dead = f.deadBlock ? Math.floor(api.rand() * BLOCKS) : -1;
      const blocks = Array.from({ length: BLOCKS }, (_, i) => i === dead ? 0.02 : (1 + api.gauss() * 0.015) * (1 - Math.min(0.25, off * 0.06 * Math.cos(2 * Math.PI * i / BLOCKS))));
      const peak = f.gain ? 488 + api.gauss() * 2 : 511 + api.gauss() * 1.2;
      const eres = (f.gain ? 13.6 : 11.2) + api.gauss() * 0.2;
      const timing = (f.gain ? 418 : 382) + api.gauss() * 4;
      const coinc = (dead >= 0 ? 0.955 : 1) * counts;
      const maxDev = Math.max(...blocks.map(b => Math.abs(b - 1)));
      const P = [
        { k: 'Coincidence rate vs expected', v: (coinc / actF * 100).toFixed(1) + '%', ok: Math.abs(coinc / actF - 1) <= 0.03 },
        { k: 'Module singles: worst deviation', v: (maxDev * 100).toFixed(0) + '%', ok: maxDev <= 0.10 },
        { k: 'Photopeak position', v: peak.toFixed(0) + ' keV', ok: Math.abs(peak - 511) <= 8 },
        { k: 'Energy resolution', v: eres.toFixed(1) + '%', ok: eres <= 12.5 },
        { k: 'Coincidence timing resolution', v: timing.toFixed(0) + ' ps', ok: timing <= 400 },
        { k: 'Source activity today', v: api.fmtAct(S.src.today), ok: S.src.today >= MIN_MCI }
      ];
      return { blocks, dead, off, peak, eres, timing, coinc, P, overall: P.every(p => p.ok), noise: 0.06 / Math.sqrt(Math.max(0.1, actF)) };
    },
    score(S) {
      const d = S.done, L = S.log;
      const bad = id => L.some(e => e.step === id && !e.ok);
      const cat = (name, w, items) => ({ name, w, pts: Math.round(w * items.filter(Boolean).length / items.length) });
      const cats = [
        cat('Source check', 25, [d.source && !bad('source')]),
        cat('Positioning', 25, [S.room.orient === 'holder', !!(S.room.landmark && Math.abs(S.room.landmark.lateral) <= 0.5 && Math.abs(S.room.landmark.vertical) <= 0.5 && Math.abs(S.room.landmark.axial) <= 1)]),
        cat('Protocol', 15, [!bad('console')]),
        cat('Decision', 35, [S.verdict && S.verdict === correctVerdict(S)])
      ];
      const total = cats.reduce((s, c) => s + c.pts, 0), critical = L.filter(e => e.critical).map(e => e.text);
      return { cats, total, critical, pass: total >= 80 && critical.length === 0 };
    },
    debrief(S) {
      const r = S.result, out = []; if (!r) return out;
      if (r.dead >= 0) out.push(['review', 'Module ' + (r.dead + 1) + ' reads almost nothing: a dark diagonal band in the sinogram. A dead module means no patient scans until service fixes it.']);
      if (S.faults.gain) out.push(['review', 'The photopeak sat at ' + r.peak.toFixed(0) + ' keV with worse energy and timing resolution: the gains have drifted. Run the vendor calibration, then repeat the daily QC.']);
      if (S.src.today < MIN_MCI) out.push(['source', 'The source is down to ' + api.fmtAct(S.src.today) + ', past its replacement date. Counts are low and results noisy; flag it for replacement.']);
      if (r.off > 1 && r.dead < 0) out.push(['lasers', 'The source was about ' + r.off.toFixed(1) + ' cm off center, which skews the module singles. Reseat it and repeat before blaming the scanner.']);
      if (S.room.orient !== 'holder') out.push(['place', 'Use the daily QC holder so the source sits in the same place every day.']);
      if (S.verdict && S.verdict !== correctVerdict(S)) out.push(['review', 'You chose "' + VERDICTS[S.verdict] + '". The better call was "' + VERDICTS[correctVerdict(S)] + '".']);
      return out;
    }
  });

  function correctVerdict(S) {
    const r = S.result; if (!r) return null;
    if (r.dead >= 0) return 'service';
    if (r.off > 1) return 'repeat';
    if (S.faults.gain) return 'recal';
    if (S.src.today < MIN_MCI) return 'source';
    return 'pass';
  }
  const res = api.res, gate = api.gate, log = api.log, complete = api.complete, tick = api.tick;

  function checkSource(entry) {
    const s = api.S, g = gate('source'); if (g) return res(false, g);
    const v = +window.PetUnits.inAct(entry);
    if (!(v > 0)) return res(false, 'Enter the activity you calculated for today.');
    s.srcEntry = v; tick(2);
    const ok = Math.abs(v / s.src.today - 1) <= 0.03;
    const inDate = s.t0 <= s.src.useBy;
    complete('source');
    log('source', 'Source ' + s.src.serial + ': calculated ' + api.fmtAct(v) + ' today (actual ' + api.fmtAct(s.src.today) + ')' + (inDate ? '.' : '; past its replacement date.'), ok);
    return res(true, ok ? 'Correct: ' + api.fmtAct(s.src.today) + ' today.' + (inDate ? '' : ' The source is past its replacement date.') : 'Not quite: it is ' + api.fmtAct(s.src.today) + ' today. Ge-68 half-life is 270.95 days.');
  }
  function decide(v) {
    const s = api.S; if (!s.result) return res(false, 'Run the daily QC first.');
    if (!VERDICTS[v]) return res(false, 'Pick a decision.');
    s.verdict = v; tick(1); complete('review');
    log('review', 'Decision: ' + VERDICTS[v] + '.', v === correctVerdict(s));
    return res(true, 'Recorded your decision.');
  }

  Object.assign(api, {
    R, PH_LEN: LEN, HL_GE_D, MIN_MCI, BLOCKS, VERDICTS, correctVerdict: () => correctVerdict(api.S),
    GEOM: { R: R + 0.5, L: LEN, color: 0x55606a, sealed: true, qcHolder: true },
    ORIENTS: [['holder', 'In the daily QC holder at the end of the pallet'], ['table', 'Lying loose on the pallet']],
    checkSource, decide
  });
  root.GEQC = api;
})(window);
