/* Station views for the Hoffman and NEMA scenarios. ui.js passes in a kit of shared helpers. */
(function () {
  'use strict';
  const reg = window.PetScenUI = window.PetScenUI || {};

  function shared(K) {
    const { A, esc, hm } = K;
    const calc = () => '<div class="box" style="margin-top:14px"><h3>Decay calculator (' + window.PetNuc.id + ', T\u00bd ' + window.PetNuc.cur.hl.toFixed(2) + ' min)</h3><div class="formrow">' +
      '<label class="field">Activity (mCi)<input id="dcA" type="number" step="0.001"></label>' +
      '<label class="field">From (HH:MM)<input id="dcF" value="' + hm(A.S.t) + '"></label>' +
      '<label class="field">To (HH:MM)<input id="dcT" value="' + hm(A.S.slot) + '"></label>' +
      '<button class="btn" data-a="calc">Calculate</button><span id="dcOut" class="note"></span></div>' +
      '<p class="note">Activity needed now = activity wanted at scan time \u00f7 decay factor. Volume to draw = activity \u00f7 concentration now.</p></div>';
    const pill = ok => '<span class="pill ' + (ok ? 'pass' : 'repair') + '">' + (ok ? 'Pass' : 'Check') + '</span>';
    function scoreBox() {
      const sc = A.score(), db = A.debrief();
      let h = '<div class="grid2" style="margin-top:14px"><div class="box"><h3>Score</h3><div class="score">' + sc.total + '/100 ' + pill(sc.pass) + '</div><div class="bars">' +
        sc.cats.map(c => '<div class="bar"><span>' + esc(c.name) + '</span><span class="b"><i style="width:' + (100 * c.pts / c.w) + '%"></i></span><span class="num">' + c.pts + '/' + c.w + '</span></div>').join('') + '</div>' +
        (sc.critical.length ? '<p class="note" style="color:var(--fail)">Critical: ' + sc.critical.map(esc).join(' ') + '</p>' : '') + '</div>';
      const tabOf = { Plan: 'plan', 'Hot lab': 'hot', Calibrator: 'cal', Fill: 'fill', Scanner: 'scan', Results: 'res' };
      h += '<div class="box"><h3>Debrief</h3>' + (db.length ? '<ul class="note">' + db.map(d => {
        const st = A.STEPS.find(x => x[0] === d[0]);
        return '<li>' + esc(d[1]) + (st ? ' <button class="link" data-go="' + tabOf[st[1]] + '">Step: ' + esc(st[2]) + '</button>' : '') + '</li>';
      }).join('') + '</ul>' : '<p class="note">Clean run. Every check passed and no steps were missed.</p>') +
        '<div class="row" style="margin-top:8px"><button class="btn" data-a="export">Download run log (CSV)</button><button class="btn primary" data-a="again">New run</button></div></div></div>';
      return h;
    }
    const row = (k, v) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>';
    const recv = k => A.S.rec[k] ? A.fmtAct(A.S.rec[k].val) + ' @ ' + hm(A.S.rec[k].t) : '\u2014';
    function logHTML() {
      const L = A.S.log.slice().reverse();
      document.getElementById('log').innerHTML = L.length ? L.map(e => '<div><span class="tm">' + hm(e.t) + '</span><span class="' + (e.ok ? '' : 'bad') + '">' + esc(e.text) + '</span></div>').join('') : '<span class="note">Nothing yet.</span>';
    }
    function btn(a, text, step, extra) {
      const s = A.S, n = A.nextStep();
      return '<button class="btn ' + (s.done[step] ? 'donebtn' : '') + (n && n[0] === step && s.mode === 'guided' ? ' next' : '') + '" data-a="' + a + '"' + (extra || '') + '>' + (s.done[step] ? '\u2713 ' : '') + esc(text) + '</button>';
    }
    /* image helpers */
    function blurNoise(img, N, px, fwhm, noise, scale) {
      const sig = fwhm / 2.355 / px, rad = Math.ceil(sig * 3), ker = []; let ks = 0;
      for (let t = -rad; t <= rad; t++) { const w = Math.exp(-t * t / (2 * sig * sig)); ker.push(w); ks += w; }
      const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let a = 0; for (let t = -rad; t <= rad; t++) a += ker[t + rad] * img[j * N + Math.min(N - 1, Math.max(0, i + t))]; tmp[j * N + i] = a / ks; }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let a = 0; for (let t = -rad; t <= rad; t++) a += ker[t + rad] * tmp[Math.min(N - 1, Math.max(0, j + t)) * N + i]; out[j * N + i] = a / ks; }
      const g = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
      for (let p = 0; p < N * N; p++) if (out[p] > 0.02 * scale) out[p] = Math.max(0, out[p] * (1 + g() * noise));
      return out;
    }
    function paint(cv, out, N, scale) {
      const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N);
      for (let p = 0; p < N * N; p++) { const c = Math.max(0, Math.min(255, Math.round(out[p] / scale * 255))); im.data[p * 4] = c; im.data[p * 4 + 1] = c; im.data[p * 4 + 2] = c; im.data[p * 4 + 3] = 255; }
      const off = document.createElement('canvas'); off.width = N; off.height = N; off.getContext('2d').putImageData(im, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(off, 0, 0, cv.width, cv.height);
      return ctx;
    }
    return { calc, pill, scoreBox, row, recv, logHTML, btn, blurNoise, paint };
  }
  window.PetScenShared = shared;

  /* ================= Hoffman ================= */
  reg.hoffman = function (K) {
    const { A, esc, hm, hintFor, act, num } = K;
    const U = shared(K);
    const H = () => window.HOFFMAN;
    function plan() {
      const s = A.S;
      let h = hintFor('plan');
      const need = 0.6 / Math.pow(0.5, (s.slot - s.t) / 60e3 / A.HL_F18);
      h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">Prepare the Hoffman 3D brain phantom (about 1.2 L, one fillable chamber; the plates give a 4:1 gray-to-white pattern). The scanner is booked at <b>' + hm(s.slot) + '</b>. Aim for about <b>0.6 mCi of F-18 in the phantom at scan start</b>.</p>' +
        '<p class="note">Site rules: distilled water, no wetting agent. Bubbles come out by agitation only.</p>' +
        '<p class="note">' + window.PetNuc.cur.stock + ': <b>' + s.stock.label + ' mCi/mL</b> in ' + window.PetNuc.cur.vol.toFixed(1) + ' mL, calibrated ' + hm(s.t0) + '.</p>' +
        '<div class="row"><button class="btn" data-a="qc">Check dose calibrator QC</button><button class="btn" data-go="cal">Set background at the calibrator</button></div></div>' +
        '<div class="box"><h3>Activity planning</h3><table class="sheet">' + U.row('Wanted at ' + hm(s.slot), '0.600 mCi') + U.row('Time until scan', ((s.slot - s.t) / 60e3).toFixed(0) + ' min') +
        (s.mode === 'guided' ? U.row('Needed if assayed now', need.toFixed(3) + ' mCi') : '') + '</table><p class="note">Draw a little more than you need if you will assay a few minutes later; the dose calibrator checks you against the decay-corrected target at the moment you record.</p></div></div>';
      return h + U.calc();
    }
    function brainSVG() {
      const s = A.S, P = s.ph;
      const fill = P.act ? '#ffb347' : P.water ? '#6fb6e0' : '#1b2730';
      let svg = '<svg viewBox="0 0 400 280" width="100%" style="max-width:480px" aria-label="Hoffman phantom, side view"><g transform="translate(200,140)">' +
        '<rect x="-150" y="-110" width="300" height="220" rx="16" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/>' +
        '<rect x="-146" y="-106" width="292" height="212" rx="13" fill="' + fill + '" opacity="' + (P.act ? 0.3 : 0.35) + '"/>';
      const air = P.water ? Math.min(60, P.air * 0.8) : 0;
      if (air > 0.5) svg += '<rect x="-146" y="-106" width="292" height="' + air + '" fill="#0b1116"/>';
      for (let i = 0; i < 17; i++) {
        const u = -1 + 2 * (i + 0.5) / 17, w = Math.sqrt(Math.max(0, 1 - u * u * 1.02));
        if (w < 0.15) continue;
        svg += '<rect x="' + (-125 * w) + '" y="' + (-95 + i * 11.5) + '" width="' + (250 * w) + '" height="6" rx="3" fill="#d8c9b8" opacity=".75"/>';
      }
      for (let i = 0; i < P.trapped; i++) { const x = ((i * 53) % 220) - 110, y = -80 + ((i * 37) % 160); svg += '<circle cx="' + x + '" cy="' + y + '" r="3.2" fill="#fff" opacity=".9"/>'; }
      for (let i = 0; i < P.port; i++) svg += '<circle cx="' + (-6 + (i % 4) * 4) + '" cy="' + (-100 + Math.floor(i / 4) * 4) + '" r="2.6" fill="#fff"/>';
      svg += '<rect x="-12" y="-122" width="24" height="12" rx="3" fill="#7d8a94"/><text x="0" y="-127" text-anchor="middle" fill="#93a4b2" font-size="10">fill port</text>';
      svg += '<text x="0" y="128" text-anchor="middle" fill="#cfe3ef" font-size="12">Hoffman 3D brain phantom' + (P.final ? ' (sealed)' : '') + '</text></g></svg>';
      return svg;
    }
    function fill() {
      const s = A.S, P = s.ph;
      let h = hintFor('fill');
      h += '<div class="stage"><div id="fillfig">' + brainSVG() +
        '<p class="note">' + (P.water ? 'Air space about ' + Math.max(0, Math.round(P.air)) + ' mL. ' : '') + (P.inspected || s.mode === 'guided' ? 'Bubbles you can see: ' + (P.trapped + P.port) + ' (' + P.trapped + ' trapped in the plates, ' + P.port + ' at the port).' : 'Inspect to count bubbles.') + '</p></div><div class="actions">' +
        '<b>Water</b><div class="row"><select id="hWaterType" aria-label="Water"><option value="distilled">Distilled water</option><option value="tap">Tap water</option></select><label class="note"><input type="checkbox" id="hStood" checked> Filled yesterday, left standing</label></div>' +
        U.btn('hWater', 'Fill the phantom with water', 'water') +
        '<div class="row">' + U.btn('hRemove', 'Remove water', 'remove') + '<input id="hRemoveMl" type="number" style="width:80px" placeholder="50"> mL</div>' +
        '<b style="margin-top:6px">Activity</b><div class="row"><select id="hTech" aria-label="Needle technique" style="max-width:320px"><option value="spinal">Spinal needle, tip in open water below the port</option><option value="short">Short needle at the port</option><option value="stab">Spinal needle pushed down onto the plates</option></select></div>' +
        U.btn('hInject', 'Inject the brain dose', 'inject') +
        '<b style="margin-top:6px">Top off and mix</b>' +
        U.btn('hTop10', 'Top off to about 10 mL of air', 'top10') +
        U.btn('hMix', 'Invert and roll (' + (P.air > 5 ? P.mixes10 : P.mixes1).toFixed(1).replace('.0', '') + ')', P.air > 5 ? 'top10' : 'top1') +
        U.btn('hTop1', 'Top off to about 1 mL of air', 'top1') +
        '<b style="margin-top:6px">Agitate to free bubbles</b><div class="row">' +
        '<button class="btn" data-a="hAg" data-k="tilt">Tilt and rotate</button><button class="btn" data-a="hAg" data-k="tap">Tap the sides</button><button class="btn" data-a="hAg" data-k="roll">Roll on pads 30\u201360 s</button></div>' +
        U.btn('hFinal', 'Top off the last mL and seal the port', 'final') +
        U.btn('hInspect', 'Inspect for bubbles', 'inspect') +
        (P.final ? '<button class="btn" data-a="hReopen">Open the port again</button>' : '') +
        '<p class="note">Assay the residual in the syringe at the dose calibrator after injecting.</p></div></div>';
      return h;
    }
    function sheet() {
      const s = A.S;
      let h = '<table class="sheet">' + U.row('Scan booked', hm(s.slot)) + U.row('Wanted at scan', '0.600 mCi') + U.row('Brain dose assay', U.recv('D')) + U.row('Residual', U.recv('resD'));
      if (s.ph.act && s.mode === 'guided') h += U.row('In phantom now', A.fmtAct(H().phAct()));
      if (s.ph.water) h += U.row('Water', s.ph.water + (s.ph.stood ? ', stood' : ', fresh'));
      h += '</table>';
      document.getElementById('sheet').innerHTML = h; U.logHTML();
    }
    function consoleHTML() {
      const s = A.S, c = s.con || {};
      const d = (s.t - s.slot) / 60e3;
      return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
        '<label class="field">Protocol<select id="cProt"><option value="brain">Brain</option><option value="wb">Whole body FDG</option><option value="cardiac">Cardiac</option></select></label>' +
        '<label class="field">Frames<select id="cFr"><option value="4x5">4 \u00d7 5 min</option><option value="1x20">1 \u00d7 20 min</option><option value="1x10">1 \u00d7 10 min</option></select></label>' +
        '<label class="field">Activity (' + window.PetUnits.cu + ')<input id="cA" type="number" step="0.001" value="' + window.PetUnits.showAct(c.activity || '') + '"></label>' +
        '<label class="field">Assay time (HH:MM)<input id="cT" value="' + (c.time || '') + '"></label>' +
        '<label class="field">Residual (' + window.PetUnits.cu + ')<input id="cR" type="number" step="0.0001" value="' + (c.residual != null ? window.PetUnits.showAct(c.residual) : '') + '"></label>' +
        '<button class="btn" data-a="console">Save</button></div>' +
        '<div class="row"><button class="btn primary" data-a="acquire">Scout, CT and PET: acquire</button><span class="note">Scan booked ' + hm(s.slot) + ' (' + (d >= 0 ? d.toFixed(0) + ' min ago' : (-d).toFixed(0) + ' min from now') + ').</span></div></div>';
    }
    const consoleRead = () => ({ protocol: num('cProt'), frames: num('cFr'), activity: window.PetUnits.inAct(num('cA')), time: num('cT'), residual: window.PetUnits.inAct(num('cR')) });
    function res() {
      const s = A.S, r = s.result;
      if (!r) return '<p class="empty">No scan yet. Acquire in the scanner room to see images and your score.</p>';
      return '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated axial brain slice"></canvas><p class="note" style="max-width:320px">Simulated axial slice, linear gray. Gray matter is about 4\u00d7 white matter in the phantom; partial volume lowers what you measure.</p></div><div>' +
        '<table class="tbl"><tr><th>Check</th><th>Value</th><th></th></tr>' +
        '<tr><td>Activity at scan start</td><td class="num">' + A.fmtAct(r.A) + '</td><td>' + U.pill(r.pass.counts) + '</td></tr>' +
        '<tr><td>Gray/white ratio (measured)</td><td class="num">' + r.gw.toFixed(2) + '</td><td>' + U.pill(r.pass.gw) + '</td></tr>' +
        '<tr><td>Trapped bubbles</td><td class="num">' + r.bubbles + '</td><td>' + U.pill(r.pass.bubbles) + '</td></tr>' +
        '<tr><td>Uniformity (mixing)</td><td class="num">' + (r.mixBad < 0.25 ? 'even' : 'uneven') + '</td><td>' + U.pill(r.pass.uniform) + '</td></tr>' +
        '<tr><td>Image noise</td><td class="num">' + (r.noise * 100).toFixed(0) + '%</td><td></td></tr>' +
        '</table><p class="note">Started ' + Math.abs(s.scan.delay).toFixed(0) + ' min ' + (s.scan.delay >= 0 ? 'after' : 'before') + ' the booked time. The ratio limit (2.6) is a simulator threshold, not a published one.</p></div></div>' + U.scoreBox();
    }
    function drawImage() {
      const cv = document.getElementById('img'); if (!cv) return;
      const s = A.S, r = s.result, N = 160, px = 1.6, img = new Float32Array(N * N);
      const rot = r.orient === 'rotated';
      const bub = []; for (let i = 0; i < r.bubbles; i++) { const a = i * 2.39, rr = 58 + (i * 7) % 18; bub.push([Math.cos(a) * rr, Math.sin(a) * rr * 1.15]); }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        let x = (i - N / 2) * px, y = (j - N / 2) * px;
        if (rot) { const t = x; x = y; y = -t; }
        const th = Math.atan2(y, x), rn = Math.hypot(x / 66, y / 82);
        const edge = 1 + 0.012 * Math.sin(9 * th) + (y < -60 ? -0.04 : 0);               // smooth outer contour, narrower frontal pole
        let v = 0;
        if (rn < edge) {
          const wm = edge * (0.74 + 0.07 * Math.sin(16 * th + 0.6 * Math.sin(5 * th)));  // white matter border with gyral fingers
          v = rn > wm ? 4 : 1;                                                           // cortical ribbon about 4:1
          const ph = (16 * th + 0.6 * Math.sin(5 * th)) / (2 * Math.PI);
          if (rn > wm * 1.04 && Math.abs(ph - Math.round(ph) - 0.5 + 0.5) < 0.035 && rn < edge * 0.97) v = 1;  // sulci between gyri
          if (Math.abs(x) < 2.2 && Math.abs(y) > 34) v = 1;                               // interhemispheric fissure
          if (Math.hypot((Math.abs(x) - 7) / 6, (y + 4) / 20) < 1) v = 0.15;               // lateral ventricles
          if (Math.hypot((Math.abs(x) - 22) / 9, (y + 2) / 14) < 1) v = 4;                // caudate/putamen
          if (Math.hypot((Math.abs(x) - 9) / 7, (y - 22) / 9) < 1) v = 4;                 // thalami
          if (bub.some(b => Math.hypot(x - b[0], y - b[1]) < 3.5)) v = 0;
          if (r.hotspot && Math.hypot(x, y + 70) < 4) v = 12;
          v *= 1 + r.mixBad * 0.6 * (y / 100);
        }
        img[j * N + i] = v * (r.A / 0.6);
      }
      const out = U.blurNoise(img, N, px, 6.5 + r.tilt * 1.5 + Math.max(0, r.off - 1) * 0.8, r.noise, 4);
      const ctx = U.paint(cv, out, N, 4.4 * Math.max(0.4, r.A / 0.6));
      ctx.fillStyle = '#93a4b2'; ctx.font = '11px IBM Plex Sans, sans-serif'; ctx.fillText(rot ? 'Rotated 90\u00b0: wrong orientation' : 'Anterior', rot ? 8 : 140, 14);
    }
    function onAction(a, t) {
      const h = H();
      const map = {
        hWater: () => h.fillWater(num('hWaterType'), document.getElementById('hStood').checked),
        hRemove: () => h.removeWater(num('hRemoveMl')),
        hInject: () => h.injectDose(num('hTech')),
        hTop10: () => h.topTo(10), hTop1: () => h.topTo(1),
        hMix: () => { K.shake('#fillfig'); return h.mix(); },
        hAg: () => { K.shake('#fillfig'); return h.agitate(t.dataset.k); },
        hFinal: () => h.finalTop(), hInspect: () => h.inspect(), hReopen: () => h.reopen()
      };
      if (!map[a]) return false;
      act(map[a]()); return true;
    }
    return { plan, fill, sheet, res, drawImage, consoleHTML, consoleRead, onAction };
  };

  /* ================= NEMA ================= */
  reg.nema = function (K) {
    const { A, esc, hm, hintFor, act, num } = K;
    const U = shared(K);
    const N_ = () => window.NEMA;
    let pick = null;
    function plan() {
      const s = A.S, n = N_();
      const f = Math.pow(0.5, (s.slot - s.t) / 60e3 / A.HL_F18);
      let h = hintFor('plan');
      h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">NEMA NU 2-2024 image quality test with the IEC body phantom. Scan planned for <b>' + hm(s.slot) + '</b>. Background <b>5.3 kBq/mL</b> (0.143 \u00b5Ci/mL) at scan start; spheres at 4:1 (8:1 optional). This site does not use the scatter phantom or line source.</p>' +
        '<p class="note">Make the sphere solution in a 100 mL container. Nominal background volume is 9.4 L; weigh the filled phantom for the real value.</p>' +
        '<p class="note">' + window.PetNuc.cur.stock + ': <b>' + s.stock.label + ' mCi/mL</b> in ' + window.PetNuc.cur.vol.toFixed(1) + ' mL, calibrated ' + hm(s.t0) + '.</p>' +
        '<div class="row"><button class="btn" data-a="qc">Check dose calibrator QC</button><button class="btn" data-go="cal">Set background at the calibrator</button></div></div>' +
        '<div class="box"><h3>Plan the activities</h3><div class="formrow"><label class="field">Sphere : background<select id="nRatio"><option value="4">4 : 1</option><option value="8">8 : 1</option></select></label><button class="btn primary" data-a="nPlan">Set plan</button></div>' +
        '<table class="sheet">' + U.row('Background at scan', (n.BG_MCI_ML * 1000).toFixed(4) + ' \u00b5Ci/mL') +
        (s.mode === 'guided' ? U.row('Sphere activity if assayed now', A.fmtAct((s.ratio || 4) * n.BG_MCI_ML * n.SOL_ML / f)) + U.row('Background activity if assayed now', A.fmtAct(n.BG_MCI_ML * (s.ph.vMeasured || n.V_NOM) / f) + (s.ph.vMeasured ? ' (weighed volume)' : ' (nominal 9.4 L)')) : '') +
        '</table><p class="note">Both solutions are referenced to the same scan time, so the ratio holds however long the prep takes.</p></div></div>';
      return h + U.calc();
    }
    function phantomSVG() {
      const s = A.S, n = N_(), P = s.ph, k = 0.9;
      const fill = P.act ? '#ffb347' : P.water ? '#6fb6e0' : '#1b2730';
      const hw = 145 * k, hh = 110 * k;
      const d = 'M' + (-hw + 22) + ',' + hh + ' L' + (hw - 22) + ',' + hh + ' Q' + hw + ',' + hh + ' ' + hw + ',' + (hh - 22) + ' L' + hw + ',0 A' + hw + ',' + hh + ' 0 0 0 ' + (-hw) + ',0 L' + (-hw) + ',' + (hh - 22) + ' Q' + (-hw) + ',' + hh + ' ' + (-hw + 22) + ',' + hh + ' Z';
      let svg = '<svg viewBox="0 0 520 290" width="100%" style="max-width:560px" aria-label="IEC body phantom, sphere plane"><g transform="translate(320,140)">' +
        '<path d="' + d + '" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/><path d="' + d + '" fill="' + fill + '" opacity="' + (P.act ? 0.3 : P.water ? 0.35 : 0) + '" transform="scale(.97)"/>' +
        '<circle r="' + 25 * k + '" fill="' + (P.lung === 'beads' ? '#e8e8e8' : P.lung ? '#6fb6e0' : '#0b1116') + '" stroke="#cfd8de"/><text y="4" text-anchor="middle" font-size="9.5" fill="#1b2730">lung</text>';
      n.SPH.forEach(sp => {
        const st = s.sph[sp.id];
        const c = st.st === 'hot' ? '#ffb347' : st.st === 'cold' ? '#6fb6e0' : '#0b1116';
        const r = sp.d / 2 * k * 1.15;
        svg += '<g data-sph="' + sp.id + '" style="cursor:pointer"><circle cx="' + sp.x * k * 1.15 + '" cy="' + sp.y * k * 1.15 + '" r="' + r + '" fill="' + c + '" stroke="' + (pick === sp.id ? '#ffc531' : '#cfd8de') + '" stroke-width="' + (pick === sp.id ? 3 : 1.2) + '"/>' +
          (st.air ? '<circle cx="' + sp.x * k * 1.15 + '" cy="' + (sp.y * k * 1.15 - r * 0.55) + '" r="' + Math.max(1.8, r * 0.35) + '" fill="#fff"/>' : '') +
          '<text x="' + sp.x * k * 1.15 + '" y="' + (sp.y * k * 1.15 + r + 11) + '" text-anchor="middle" fill="#cfe3ef" font-size="10">' + sp.d + '</text></g>';
      });
      svg += '<text y="' + (hh + 22) + '" text-anchor="middle" fill="#cfe3ef" font-size="12">Sphere plane' + (P.mounted ? ' (lid closed)' : ' (lid open)') + '</text></g>';
      // sphere solution container
      const sol = s.sol, f = Math.min(1, sol.vol / 120);
      svg += '<g transform="translate(40,60)"><rect x="0" y="0" width="70" height="150" rx="10" fill="#1b2730" stroke="#9fb3c3"/><rect x="4" y="' + (146 - 140 * f) + '" width="62" height="' + (140 * f) + '" rx="8" fill="' + (sol.act ? '#ffb347' : '#6fb6e0') + '" opacity=".5"/><text x="35" y="170" text-anchor="middle" fill="#cfe3ef" font-size="11">Sphere solution</text><text x="35" y="185" text-anchor="middle" fill="#93a4b2" font-size="10">' + Math.round(sol.vol) + ' mL</text></g>';
      return svg + '</svg>';
    }
    function fill() {
      const s = A.S, P = s.ph;
      let h = hintFor('fill');
      h += '<div class="stage"><div id="fillfig">' + phantomSVG() +
        (pick ? '<div class="box" style="margin-top:8px"><b>' + pick.slice(1) + ' mm sphere</b><div class="cylmenu"><button class="btn" data-sphf="slow">Fill slowly, bottom up</button><button class="btn" data-sphf="fast">Fill quickly</button><button class="btn" data-sphf="cold">Cold water</button><button class="btn" data-sphf="x">Cancel</button></div></div>' : '<p class="note">Click a sphere to fill it from the sphere solution with a syringe and long needle. Which spheres are hot in NU 2-2024: verify against the standard (all hot here).</p>') +
        '</div><div class="actions">' +
        '<b>Sphere solution</b>' + U.btn('nAddS', 'Add the sphere activity to the 100 mL container', 'mixS') + U.btn('nMixS', 'Cap and invert the container (' + s.sol.mixes + ')', 'mixS') +
        '<b style="margin-top:6px">Inserts</b><div class="row"><label class="note"><input type="checkbox" id="nSeal"> Every stem O-ring checked and sealed</label></div>' + U.btn('nSeal', 'Seal the sphere stems', 'seal') +
        '<div class="row"><select id="nLung" aria-label="Lung insert fill" style="max-width:320px"><option value="beads">Low-density beads and water, no activity</option><option value="water">Water only</option><option value="air">Leave it empty</option></select></div>' + U.btn('nLung', 'Fill the lung insert', 'lung') +
        U.btn('nMount', 'Mount spheres and insert on the lid; close the phantom', 'mount') +
        '<b style="margin-top:6px">Background</b>' + U.btn('nWater', 'Fill the body with water, leave some air', 'water') + U.btn('nWeigh', 'Weigh the phantom', 'weigh') +
        U.btn('nInjB', 'Inject the background activity and flush', 'injB') + U.btn('nMixB', 'Invert and roll (' + P.mixes.toFixed(1).replace('.0', '') + ')', 'mixB') +
        U.btn('nTop', 'Top off, remove all air, check for leaks', 'topoff') +
        '<p class="note">Assay both residuals at the dose calibrator.</p></div></div>';
      return h;
    }
    function sheet() {
      const s = A.S, n = N_();
      let h = '<table class="sheet">' + U.row('Scan planned', hm(s.slot)) + U.row('Ratio', s.ratio ? s.ratio + ' : 1' : '\u2014') + U.row('Background target', '5.30 kBq/mL') +
        U.row('Background volume', s.ph.vMeasured ? s.ph.vMeasured + ' mL (weighed)' : n.V_NOM + ' mL (nominal)') +
        U.row('Sphere assay', U.recv('S')) + U.row('Background assay', U.recv('B')) + U.row('Residual S', U.recv('resS')) + U.row('Residual B', U.recv('resB'));
      if (s.ph.act && s.mode === 'guided') h += U.row('Background now', n.bgConcKBq().toFixed(2) + ' kBq/mL');
      document.getElementById('sheet').innerHTML = h + '</table>'; U.logHTML();
    }
    function consoleHTML() {
      const s = A.S, c = s.con || {}, d = (s.t - s.slot) / 60e3;
      return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
        '<label class="field">Protocol<select id="cProt" style="width:auto"><option value="nema">NEMA image quality</option><option value="wb">Whole body FDG</option></select></label>' +
        '<label class="field">Time per bed (min)<input id="cBed" type="number" step="0.5" value="' + (c.bed || '') + '"></label>' +
        '<label class="field">Nuclide<select id="cNuc">' + ['F-18', 'Ga-68'].map(n => '<option' + ((c.nuc || 'F-18') === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
        '<label class="field">Background activity (' + window.PetUnits.cu + ')<input id="cA" type="number" step="0.001" value="' + window.PetUnits.showAct(c.activity || '') + '"></label>' +
        '<label class="field">Assay time (HH:MM)<input id="cT" value="' + (c.time || '') + '"></label>' +
        '<button class="btn" data-a="console">Save</button></div><p class="note">Time per bed follows your protocol or the NU 2 timing; the simulator does not score it.</p>' +
        '<div class="row"><button class="btn primary" data-a="acquire">Scout, CT and PET: acquire</button><span class="note">Planned ' + hm(s.slot) + ' (' + (d >= 0 ? d.toFixed(0) + ' min ago' : (-d).toFixed(0) + ' min from now') + ').</span></div></div>';
    }
    const consoleRead = () => ({ nuc: num('cNuc'), protocol: num('cProt'), bed: num('cBed'), activity: window.PetUnits.inAct(num('cA')), time: num('cT') });
    function res() {
      const s = A.S, r = s.result, n = N_();
      if (!r) return '<p class="empty">No scan yet. Acquire in the scanner room to see images and your score.</p>';
      return '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated slice through the sphere plane"></canvas><p class="note" style="max-width:320px">Simulated slice through the sphere centers, linear gray.</p></div><div>' +
        '<table class="tbl"><tr><th>Sphere</th><th>Contrast Q<sub>H</sub></th><th>Background variability N</th></tr>' +
        n.SPH.map(sp => '<tr><td>' + sp.d + ' mm</td><td class="num">' + (isNaN(r.q[sp.id]) ? '\u2014' : r.q[sp.id].toFixed(1) + '%') + '</td><td class="num">' + r.bv[sp.id].toFixed(1) + '%</td></tr>').join('') + '</table>' +
        '<table class="tbl" style="margin-top:10px"><tr><th>Check</th><th>Value</th><th></th></tr>' +
        '<tr><td>Background at scan start</td><td class="num">' + r.cbKBq.toFixed(2) + ' kBq/mL</td><td>' + U.pill(r.pass.bg) + '</td></tr>' +
        '<tr><td>Background reported by the scanner</td><td class="num">' + r.cbRep.toFixed(2) + ' kBq/mL</td><td>' + U.pill(Math.abs(r.cbRep / r.cbKBq - 1) < 0.02) + '</td></tr>' +
        '<tr><td>Actual sphere : background</td><td class="num">' + r.aMean.toFixed(2) + ' : 1</td><td>' + U.pill(r.pass.ratio) + '</td></tr>' +
        '<tr><td>Lung residual error</td><td class="num">' + r.lung.toFixed(1) + '%</td><td>' + U.pill(r.pass.lung) + '</td></tr>' +
        '<tr><td>Air in spheres</td><td class="num">' + (r.sphBubbles.length ? r.sphBubbles.join(', ') + ' mm' : 'none') + '</td><td>' + U.pill(r.pass.bubbles) + '</td></tr>' +
        '</table><p class="note">NEMA has no pass/fail: compare contrast and variability with the vendor specification and your acceptance baseline. Values here are simulated.</p></div></div>' + U.scoreBox();
    }
    function drawImage() {
      const cv = document.getElementById('img'); if (!cv) return;
      const s = A.S, r = s.result, n = N_(), N = 180, px = 1.8, img = new Float32Array(N * N);
      const cb = 1, hw = 145, hh = 110;
      const inD = (x, y) => y > -hh ? (y >= 0 ? (x * x) / (hw * hw) + (y * y) / (hh * hh) < 1 : Math.abs(x) < hw && y > -hh) : false;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i - N / 2) * px, y = -((j - N / 2) * px);
        let v = 0;
        if (inD(x, y)) {
          v = cb;
          if (Math.hypot(x, y) < 25) v = cb * r.lung / 100;
          n.SPH.forEach(sp => {
            const st = s.sph[sp.id];
            const dx = x - sp.x, dy = y + sp.y;
            if (dx * dx + dy * dy < sp.d * sp.d / 4) {
              if (st.st === 'hot') v = (r.aTrue[sp.id] || 0) * cb * ((st.air && dy > sp.d / 2 * (1 - 2 * st.air)) ? 0 : 1);
              else v = 0.02;
            }
          });
        }
        img[j * N + i] = v;
      }
      const lm = s.room.landmark || { axial: 0 };
      const out = U.blurNoise(img, N, px, 6.2 + r.tilt * 1.5 + Math.max(0, Math.abs(lm.axial) - 0.5) * 2, 0.07, 1);
      U.paint(cv, out, N, Math.max(2, (s.ratio || 4) * 0.9));
    }
    function onAction(a, t) {
      const m = N_();
      const map = {
        nPlan: () => m.setRatio(num('nRatio')), nAddS: () => m.addToSolution(), nMixS: () => { K.shake('#fillfig'); return m.mixSolution(); },
        nSeal: () => m.sealStems(document.getElementById('nSeal').checked), nLung: () => m.fillLung(num('nLung')), nMount: () => m.mount(),
        nWater: () => m.fillWater(), nWeigh: () => m.weigh(), nInjB: () => m.injectB(), nMixB: () => { K.shake('#fillfig'); return m.mixB(); }, nTop: () => m.topOff()
      };
      if (!map[a]) return false;
      act(map[a]()); return true;
    }
    document.addEventListener('click', e => {
      if (!window.SCEN || window.SCEN.id !== 'nema') return;
      const g = e.target.closest('[data-sph]'); if (g) { pick = g.dataset.sph; K.render(); return; }
      const b = e.target.closest('[data-sphf]'); if (b) { const how = b.dataset.sphf; if (how === 'x') { pick = null; K.render(); return; } const r = N_().fillSphere(pick, how); pick = null; act(r); }
    });
    return { plan, fill, sheet, res, drawImage, consoleHTML, consoleRead, onAction };
  };
})();
