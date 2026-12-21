/* Station views for the QC scenarios: cross-calibration, daily Ge-68 QC and PET/CT alignment. */
(function () {
  'use strict';
  const reg = window.PetScenUI = window.PetScenUI || {};
  const nucSel = c => '<label class="field">Nuclide<select id="cNuc">' + ['F-18', 'Ga-68'].map(n => '<option' + ((c.nuc || 'F-18') === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>';
  const PU = () => window.PetUnits;

  function decisionBox(K, A) {
    const s = A.S, esc = K.esc;
    if (!s.result) return '';
    return '<div class="box" style="margin-top:14px"><h3>Your decision</h3><p class="note">Read every value above, then decide what happens next. This is scored.</p>' +
      '<div class="formrow"><label class="field">Decision<select id="verdict" style="max-width:560px">' + Object.keys(A.VERDICTS).map(k => '<option value="' + k + '"' + (s.verdict === k ? ' selected' : '') + '>' + esc(A.VERDICTS[k]) + '</option>').join('') + '</select></label>' +
      '<button class="btn primary" data-a="qDecide">' + (s.verdict ? 'Change decision' : 'Record decision') + '</button></div>' +
      (s.verdict ? '<p class="note">Recorded: <b>' + esc(A.VERDICTS[s.verdict]) + '</b></p>' : '') + '</div>';
  }

  /* ================= Cross-calibration ================= */
  reg.xcal = function (K) {
    const { A, esc, hm, hintFor, act, num } = K;
    const U = window.PetScenShared(K);
    const X = () => window.XCAL;
    function plan() {
      const s = A.S, x = X();
      const need = x.TARGET_SCAN / Math.pow(0.5, (s.slot - s.t) / 60e3 / A.HL_F18);
      let h = hintFor('plan');
      h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">Cross-calibrate the scanner against the dose calibrator with a uniform cylinder (about ' + (x.V_NOM / 1000).toFixed(1) + ' L). Scan planned for <b>' + hm(s.slot) + '</b>. Aim for about <b>' + x.TARGET_SCAN.toFixed(1) + ' mCi in the cylinder at scan start</b>, a patient-like concentration.</p>' +
        '<p class="note">The scanner\u2019s concentration in a large central ROI, divided by the concentration expected from your assay and the weighed volume, should be 1.00 (SUV mean 1.0). This lab uses \u00b15% as the limit.</p>' +
        '<p class="note">' + window.PetNuc.cur.stock + ': <b>' + s.stock.label + ' mCi/mL</b> in ' + window.PetNuc.cur.vol.toFixed(1) + ' mL, calibrated ' + hm(s.t0) + '.</p>' +
        '<div class="row"><button class="btn" data-a="qc">Check dose calibrator QC</button><button class="btn" data-go="cal">Set background at the calibrator</button></div></div>' +
        '<div class="box"><h3>Activity planning</h3><table class="sheet">' + U.row('Wanted at ' + hm(s.slot), A.fmtAct(x.TARGET_SCAN)) + U.row('Time until scan', ((s.slot - s.t) / 60e3).toFixed(0) + ' min') +
        (s.mode === 'guided' ? U.row('Needed if assayed now', A.fmtAct(need)) : '') + '</table><p class="note">SUV = concentration \u00d7 weight \u00f7 decay-corrected activity. Enter the net water mass as the weight: for water, grams equal millilitres, so a perfect calibration gives SUV 1.00.</p></div></div>';
      return h + U.calc();
    }
    function cylSVG() {
      const s = A.S, P = s.ph;
      const fill = P.act ? '#ffb347' : P.water ? '#6fb6e0' : '#1b2730';
      const air = P.water ? Math.min(30, P.air * 0.25) : 0;
      return '<svg viewBox="0 0 400 230" width="100%" style="max-width:460px" aria-label="Uniform cylinder, side view"><g transform="translate(200,110)">' +
        '<rect x="-160" y="-80" width="320" height="160" rx="12" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/>' +
        '<rect x="-156" y="-76" width="312" height="152" rx="9" fill="' + fill + '" opacity="' + (P.act ? 0.35 + 0.1 * Math.min(1, P.mixes / 5) : 0.35) + '"/>' +
        (air > 0.5 ? '<rect x="-156" y="-76" width="312" height="' + air + '" fill="#0b1116"/>' : '') +
        '<rect x="168" y="-14" width="14" height="28" rx="3" fill="#7d8a94"/><rect x="-182" y="-14" width="14" height="28" rx="3" fill="#7d8a94"/>' +
        '<text x="0" y="104" text-anchor="middle" fill="#cfe3ef" font-size="12">Uniform cylinder' + (P.topped ? ' (topped off)' : P.water ? ', air ' + Math.round(P.air) + ' mL' : ', empty') + '</text></g></svg>';
    }
    function fill() {
      const s = A.S, P = s.ph;
      let h = hintFor('fill');
      h += '<div class="stage"><div id="fillfig">' + cylSVG() +
        '<p class="note">Scale: ' + (P.gross ? P.gross + ' g gross, ' + P.net + ' g net' : P.tare ? 'empty ' + P.tare + ' g' : 'not weighed yet') + '.</p></div><div class="actions">' +
        '<b>Volume by weight</b>' + U.btn('xWeighE', 'Weigh the empty, dry cylinder', 'weighE') +
        U.btn('xWater', 'Fill with water, leave about 100 mL air', 'water') +
        '<b style="margin-top:6px">Activity</b><label class="note"><input type="checkbox" id="xFlush" checked> Inject below the surface and flush the syringe 3 times</label>' +
        U.btn('xInject', 'Inject the calibration dose', 'inject') +
        U.btn('xMix', 'Invert and roll (' + P.mixes.toFixed(1).replace('.0', '') + ')', 'mix') +
        U.btn('xTop', 'Top off, remove all air, check for leaks', 'topoff') +
        U.btn('xWeighF', 'Weigh the full cylinder', 'weighF') +
        '<p class="note">Assay the residual in the syringe at the dose calibrator after injecting.</p></div></div>';
      return h;
    }
    function sheet() {
      const s = A.S, P = s.ph;
      let h = '<table class="sheet">' + U.row('Scan planned', hm(s.slot)) + U.row('Wanted at scan', A.fmtAct(X().TARGET_SCAN)) + U.row('Dose assay', U.recv('X')) + U.row('Residual', U.recv('resX')) +
        U.row('Empty weight', P.tare ? P.tare + ' g' : '\u2014') + U.row('Full weight', P.gross ? P.gross + ' g' : '\u2014') + U.row('Net water', P.net ? P.net + ' g (' + (P.net / 1000).toFixed(3) + ' kg)' : '\u2014');
      if (P.act && s.mode === 'guided') h += U.row('In cylinder now', A.fmtAct(X().phAct()));
      document.getElementById('sheet').innerHTML = h + '</table>'; U.logHTML();
    }
    function consoleHTML() {
      const s = A.S, c = s.con || {}, d = (s.t - s.slot) / 60e3;
      return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
        '<label class="field">Protocol<select id="cProt"><option value="wb">Whole body (routine clinical)</option><option value="brain">Brain</option><option value="research">Research, 2 mm recon</option></select></label>' + nucSel(c) +
        '<label class="field">Weight (kg)<input id="cW" type="number" step="0.001" value="' + (c.weight || '') + '"></label>' +
        '<label class="field">Activity (' + PU().cu + ')<input id="cA" type="number" step="0.001" value="' + PU().showAct(c.activity || '') + '"></label>' +
        '<label class="field">Assay time (HH:MM)<input id="cT" value="' + (c.time || '') + '"></label>' +
        '<label class="field">Residual (' + PU().cu + ')<input id="cR" type="number" step="0.0001" value="' + (c.residual != null ? PU().showAct(c.residual) : '') + '"></label>' +
        '<button class="btn" data-a="console">Save</button></div>' +
        '<div class="row"><button class="btn primary" data-a="acquire">Scout, CT and PET: acquire</button><span class="note">Planned ' + hm(s.slot) + ' (' + (d >= 0 ? d.toFixed(0) + ' min ago' : (-d).toFixed(0) + ' min from now') + ').</span></div></div>';
    }
    const consoleRead = () => ({ nuc: num('cNuc'), protocol: num('cProt'), weight: num('cW'), activity: PU().inAct(num('cA')), time: num('cT'), residual: PU().inAct(num('cR')) });
    function res() {
      const s = A.S, r = s.result;
      if (!r) return '<p class="empty">No scan yet. Acquire in the scanner room to see the image and your score.</p>';
      const ok = r.pass.ratio;
      return '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated axial slice of the uniform cylinder"></canvas><p class="note" style="max-width:320px">Simulated central slice with the large ROI (about 70% of the diameter).</p></div><div>' +
        '<table class="tbl"><tr><th>Value</th><th>Result</th><th></th></tr>' +
        '<tr><td>ROI mean (scanner)</td><td class="num">' + r.cMeas.toFixed(2) + ' kBq/mL</td><td></td></tr>' +
        '<tr><td>ROI standard deviation</td><td class="num">' + r.sd.toFixed(1) + '%</td><td>' + U.pill(r.pass.uniform) + '</td></tr>' +
        '<tr><td>Expected from your assay and weight</td><td class="num">' + r.cExp.toFixed(2) + ' kBq/mL</td><td></td></tr>' +
        '<tr><td>Ratio (SUV mean)</td><td class="num">' + r.ratio.toFixed(3) + '</td><td>' + U.pill(ok) + '</td></tr>' +
        '</table><p class="note">Limit used here: 0.95 to 1.05 (simulator value; use your physicist\u2019s limit). A ratio off by more than that means either the preparation and data entry are wrong, or the scanner calibration has drifted. Your decision should say which.</p></div></div>' +
        decisionBox(K, A) + (s.verdict ? U.scoreBox() : '');
    }
    function drawImage() {
      const cv = document.getElementById('img'); if (!cv) return;
      const s = A.S, r = s.result, N = 160, px = 1.6, img = new Float32Array(N * N), Rm = X().R * 10;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i - N / 2) * px, y = -(j - N / 2) * px; let v = 0;
        if (x * x + y * y < Rm * Rm) { v = 1 + r.mixBad * 0.4 * (x / Rm); if (r.air && y > Rm * 0.86) v = 0; }
        img[j * N + i] = v;
      }
      const out = U.blurNoise(img, N, px, 6.5 + r.tilt, r.sd / 100, 1);
      const ctx = U.paint(cv, out, N, 1.6);
      ctx.strokeStyle = '#ffc531'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(160, 160, Rm * 0.7 / px * 2, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = '#ffc531'; ctx.font = '11px IBM Plex Sans, sans-serif'; ctx.fillText('ROI', 160 - 10, 160 - Rm * 0.7 / px * 2 - 4);
    }
    function onAction(a) {
      const x = X();
      const map = {
        xWeighE: () => x.weighEmpty(), xWater: () => x.fillWater(), xInject: () => x.injectDose(document.getElementById('xFlush').checked),
        xMix: () => { K.shake('#fillfig'); return x.mix(); }, xTop: () => x.topOff(), xWeighF: () => x.weighFull(),
        qDecide: () => x.decide(num('verdict'))
      };
      if (!map[a]) return false;
      act(map[a]()); return true;
    }
    return { plan, fill, sheet, res, drawImage, consoleHTML, consoleRead, onAction };
  };

  /* ================= Daily QC, Ge-68 ================= */
  reg.geqc = function (K) {
    const { A, esc, hm, hintFor, act, num } = K;
    const U = window.PetScenShared(K);
    const G = () => window.GEQC;
    const day = t => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Phoenix', year: 'numeric', month: 'short', day: 'numeric' }).format(t);
    function plan() {
      const s = A.S, src = s.src, g = G();
      let h = hintFor('plan');
      h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">Run the daily PET QC before the first patient. The sealed Ge-68 cylinder is stored in its shielded cart by the scanner. No hot lab or dose calibrator work today.</p>' +
        '<p class="note">Check the source, mount it in the daily QC holder at the end of the pallet, center it with the lasers, run the daily QC protocol, then review every parameter and decide whether the scanner can be released.</p></div>' +
        '<div class="box"><h3>Source label</h3><table class="sheet">' + U.row('Source', 'Ge-68 cylinder, ' + src.serial) + U.row('Calibrated activity', A.fmtAct(src.calA)) + U.row('Calibration date', day(src.calDate)) + U.row('Replace by', day(src.useBy)) + U.row('Today', day(s.t0)) + '</table>' +
        '<div class="formrow"><label class="field">Activity today (' + PU().cu + ')<input id="gSrc" type="number" step="0.001" value="' + (s.srcEntry != null ? PU().showAct(s.srcEntry) : '') + '"></label><button class="btn primary" data-a="gSource">Check</button></div>' +
        '<p class="note">Ge-68 half-life is ' + g.HL_GE_D + ' days. Activity today = calibrated activity \u00d7 0.5^(days \u00f7 ' + g.HL_GE_D + ').' + (s.mode === 'guided' ? ' It has been ' + src.days + ' days.' : '') + '</p></div></div>';
      return h;
    }
    function sheet() {
      const s = A.S;
      const h = '<table class="sheet">' + U.row('Source', s.src.serial) + U.row('Calibrated', A.fmtAct(s.src.calA) + ', ' + day(s.src.calDate)) + U.row('Your value today', s.srcEntry != null ? A.fmtAct(s.srcEntry) : '\u2014') + U.row('Decision', s.verdict ? esc(G().VERDICTS[s.verdict]) : '\u2014') + '</table>';
      document.getElementById('sheet').innerHTML = h; U.logHTML();
    }
    function consoleHTML() {
      const c = A.S.con || {};
      return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
        '<label class="field">Protocol<select id="cProt"><option value="dqc">Daily QC</option><option value="wb">Whole body FDG</option><option value="norm">Full normalization (service)</option></select></label>' +
        '<label class="field">Source activity today (' + PU().cu + ')<input id="cA" type="number" step="0.001" value="' + PU().showAct(c.activity || '') + '"></label>' +
        '<button class="btn" data-a="console">Save</button></div>' +
        '<div class="row"><button class="btn primary" data-a="acquire">Run daily QC</button><span class="note">The acquisition takes a few minutes; the scanner then compares every parameter with its baseline.</span></div></div>';
    }
    const consoleRead = () => ({ protocol: num('cProt'), activity: PU().inAct(num('cA')) });
    function res() {
      const s = A.S, r = s.result;
      if (!r) return '<p class="empty">No daily QC yet. Run it from the scanner room.</p>';
      return '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated sinogram"></canvas><p class="note" style="max-width:320px">Simulated sinogram (angle down, radial position across). A dead module shows as a dark curved band.</p>' +
        modulesSVG(r) + '</div><div>' +
        '<table class="tbl"><tr><th>Parameter</th><th>Value</th><th></th></tr>' + r.P.map(p => '<tr><td>' + esc(p.k) + '</td><td class="num">' + esc(p.v) + '</td><td>' + U.pill(p.ok) + '</td></tr>').join('') +
        '<tr><td><b>Overall</b></td><td></td><td>' + U.pill(r.overall) + '</td></tr></table>' +
        '<p class="note">Limits here are simulator values. Your vendor\u2019s daily QC report lists its own parameters and action limits.</p></div></div>' +
        decisionBox(K, A) + (s.verdict ? U.scoreBox() : '');
    }
    function modulesSVG(r) {
      const n = r.blocks.length, w = 300 / n;
      return '<svg viewBox="0 0 320 70" width="320" aria-label="Singles per detector module"><text x="0" y="10" fill="#93a4b2" font-size="10">Singles per module (baseline = line)</text><line x1="10" x2="310" y1="40" y2="40" stroke="#5c6b77" stroke-dasharray="3 3"/>' +
        r.blocks.map((b, i) => { const hgt = Math.max(1, b * 30); return '<rect x="' + (10 + i * w).toFixed(1) + '" y="' + (70 - hgt).toFixed(1) + '" width="' + (w - 1).toFixed(1) + '" height="' + hgt.toFixed(1) + '" fill="' + (Math.abs(b - 1) > 0.1 ? '#ff6b6b' : '#4fc3f7') + '"/>'; }).join('') + '</svg>';
    }
    function drawImage() {
      const cv = document.getElementById('img'); if (!cv) return;
      const s = A.S, r = s.result, NR = 160, NA = 160, img = new Float32Array(NR * NA), Rc = G().R, Rring = 41;
      const ox = s.room.landmark ? s.room.landmark.lateral + (s.faults.offCenter ? 2 : 0) : 2, oy = s.room.landmark ? s.room.landmark.vertical : 1;
      for (let a = 0; a < NA; a++) {
        const th = Math.PI * a / NA, sh = ox * Math.cos(th) + oy * Math.sin(th);
        for (let i = 0; i < NR; i++) {
          const sr = (i - NR / 2) * 0.35 - sh;
          let v = Math.abs(sr) < Rc ? 2 * Math.sqrt(Rc * Rc - sr * sr) / (2 * Rc) : 0;
          if (r.dead >= 0) {
            const phi = 2 * Math.PI * r.dead / r.blocks.length, s0 = (i - NR / 2) * 0.35;
            const sd1 = Rring * Math.sin(th - phi), sd2 = Rring * Math.sin(th - phi - Math.PI);
            if (Math.abs(s0 - sd1) < 1.1 || Math.abs(s0 - sd2) < 1.1) v *= 0.05;
          }
          img[a * NR + i] = v;
        }
      }
      const out = U.blurNoise(img, NR, 1, 1.2, r.noise, 1);
      U.paint(cv, out, NR, 1.15);
    }
    function onAction(a) {
      const g = G();
      const map = { gSource: () => g.checkSource(num('gSrc')), qDecide: () => g.decide(num('verdict')) };
      if (!map[a]) return false;
      act(map[a]()); return true;
    }
    return { plan, fill: () => '', sheet, res, drawImage, consoleHTML, consoleRead, onAction };
  };

  /* ================= PET/CT alignment ================= */
  reg.align = function (K) {
    const { A, esc, hm, hintFor, act, num } = K;
    const U = window.PetScenShared(K);
    const L = () => window.ALIGN;
    let pick = null;
    function plan() {
      const s = A.S, l = L();
      let h = hintFor('plan');
      h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">Check that PET and CT line up. An acrylic cylinder holds six small marker wells spread across the field. Fill them with F-18 mixed into iodinated CT contrast so each marker shows on both PET and CT, then compare the centroids.</p>' +
        '<p class="note">Draw about <b>' + A.fmtAct(l.TARGET) + '</b>, add it to 2 mL of contrast, fill each well with 0.1 mL. Scan planned for ' + hm(s.slot) + '. Limit used here: every marker within ' + l.LIMIT_MM + ' mm (simulator value; use your vendor\u2019s).</p>' +
        '<p class="note">' + window.PetNuc.cur.stock + ': <b>' + s.stock.label + ' mCi/mL</b> in ' + window.PetNuc.cur.vol.toFixed(1) + ' mL, calibrated ' + hm(s.t0) + '.</p>' +
        '<div class="row"><button class="btn" data-a="qc">Check dose calibrator QC</button><button class="btn" data-go="cal">Set background at the calibrator</button></div></div>' +
        '<div class="box"><h3>Why it matters</h3><p class="note">PET uses the CT for attenuation correction and for fusion. If the two are shifted, lesions sit in the wrong place on the fused image and attenuation correction is wrong at edges, such as the diaphragm.</p></div></div>';
      return h + U.calc();
    }
    function phantomSVG() {
      const s = A.S, l = L(), k = 1.0;
      let svg = '<svg viewBox="0 0 300 260" width="100%" style="max-width:340px" aria-label="Alignment phantom, end view"><g transform="translate(150,125)">' +
        '<circle r="106" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/><circle r="100" fill="#cfe3ef" opacity=".12"/>';
      l.MK.forEach(m => {
        const w = s.wells[m.id], c = w.act ? (w.air ? '#ffd38a' : '#ffb347') : '#223038';
        svg += '<g data-wl="' + m.id + '" style="cursor:pointer"><circle cx="' + m.x * k + '" cy="' + (-m.y * k) + '" r="11" fill="' + c + '" stroke="' + (pick === m.id ? '#ffc531' : '#cfd8de') + '" stroke-width="' + (pick === m.id ? 3 : 1.2) + '"/>' +
          (w.air ? '<circle cx="' + m.x * k + '" cy="' + (-m.y * k - 5) + '" r="3" fill="#fff"/>' : '') +
          '<text x="' + m.x * k + '" y="' + (-m.y * k + 4) + '" text-anchor="middle" font-size="10" fill="#0b1116">' + m.id.slice(1) + '</text><text x="' + m.x * k + '" y="' + (-m.y * k + 24) + '" text-anchor="middle" font-size="9" fill="#93a4b2">z ' + (m.z / 10) + '</text></g>';
      });
      svg += '<text x="0" y="128" text-anchor="middle" fill="#cfe3ef" font-size="12">End view, wells at three axial positions (cm)</text></g></svg>';
      return svg;
    }
    function fill() {
      const s = A.S, v = s.vial;
      let h = hintFor('fill');
      h += '<div class="stage"><div id="fillfig">' + phantomSVG() +
        (pick ? '<div class="box" style="margin-top:8px"><b>Well ' + pick.slice(1) + '</b><div class="row"><button class="btn" data-a="alFill" data-how="slow">0.1 mL slowly, tap out the bubble</button><button class="btn" data-a="alFill" data-how="fast">0.1 mL quickly</button><button class="btn" data-a="alPick" data-w="">Cancel</button></div></div>' : '<p class="note">Click a well to fill it.</p>') +
        '</div><div class="actions"><b>Marker vial</b>' +
        '<div class="row"><select id="alKind" aria-label="Marker vial liquid"><option value="contrast">2 mL iodinated CT contrast</option><option value="water">2 mL water</option></select></div>' +
        U.btn('alVial', 'Add the marker activity to the vial', 'vial') +
        U.btn('alMix', 'Swirl and invert (' + v.mixes + ')', 'vial') +
        '<p class="note">' + (v.act ? 'Vial: ' + v.vol.toFixed(2) + ' mL' + (s.mode === 'guided' ? ', ' + A.fmtAct(A.actAt(v.act, s.t)) : '') + '.' : 'Vial empty.') + '</p>' +
        '<b style="margin-top:6px">Finish</b><label class="note"><input type="checkbox" id="alWipe" checked> Wipe the surface</label><label class="note"><input type="checkbox" id="alSurvey" checked> Survey with the meter</label>' +
        U.btn('alCap', 'Cap the wells', 'cap') + '</div></div>';
      return h;
    }
    function sheet() {
      const s = A.S, n = L().MK.filter(m => s.wells[m.id].act).length;
      const h = '<table class="sheet">' + U.row('Scan planned', hm(s.slot)) + U.row('Marker assay', U.recv('M')) + U.row('Vial liquid', s.vial.contrast || '\u2014') + U.row('Wells filled', n + ' of 6') + U.row('Capped', s.ph.capped ? 'yes' : 'no') + '</table>';
      document.getElementById('sheet').innerHTML = h; U.logHTML();
    }
    function consoleHTML() {
      return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
        '<label class="field">Protocol<select id="cProt"><option value="align">PET/CT alignment QC</option><option value="wb">Whole body FDG</option><option value="brain">Brain</option></select></label>' +
        '<button class="btn" data-a="console">Save</button></div>' +
        '<div class="row"><button class="btn primary" data-a="acquire">CT, then PET: acquire</button></div></div>';
    }
    const consoleRead = () => ({ protocol: num('cProt') });
    function res() {
      const s = A.S, r = s.result, l = L();
      if (!r) return '<p class="empty">No scan yet. Acquire in the scanner room.</p>';
      const f = v => (v >= 0 ? '+' : '') + v.toFixed(1);
      return '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated fused coronal view"></canvas><p class="note" style="max-width:320px">Simulated coronal view: CT in gray, PET markers in color. A shift shows as color sitting beside the CT well.</p></div><div>' +
        '<table class="tbl"><tr><th>Marker</th><th>dx</th><th>dy</th><th>dz</th><th>|d| mm</th></tr>' +
        r.mk.map(m => '<tr><td>' + m.id.slice(1) + '</td>' + (m.seen ? '<td class="num">' + f(m.d.x) + '</td><td class="num">' + f(m.d.y) + '</td><td class="num">' + f(m.d.z) + '</td><td class="num">' + m.mag.toFixed(1) + ' ' + U.pill(m.mag <= l.LIMIT_MM) + '</td>' : '<td colspan="4" class="empty">not seen</td>') + '</tr>').join('') +
        '</table><p class="note">PET centroid minus CT centroid. Largest: <b>' + (isNaN(r.maxMag) ? '\u2014' : r.maxMag.toFixed(1) + ' mm') + '</b>. Look at the pattern: random scatter points to the markers or setup; the same shift everywhere points to the system.</p></div></div>' +
        decisionBox(K, A) + (s.verdict ? U.scoreBox() : '');
    }
    function drawImage() {
      const cv = document.getElementById('img'); if (!cv) return;
      const s = A.S, r = s.result, l = L(), ctx = cv.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 320, 320);
      const sc = 1.25, cx = 160, cy = 160;                    // coronal: x across, z down the image
      ctx.fillStyle = '#3a3f44'; ctx.fillRect(cx - 100 * sc, cy - 100 * sc, 200 * sc, 200 * sc);
      ctx.fillStyle = '#6a7076'; ctx.fillRect(cx - 96 * sc, cy - 96 * sc, 192 * sc, 192 * sc);
      l.MK.forEach((m, i) => {
        const res0 = r.mk[i];
        const X0 = cx + (m.x + m.y * 0.4) * sc * 0.8, Y0 = cy + m.z * sc * 0.6;   // slight oblique so wells at the same x and z stay apart
        ctx.fillStyle = s.vial.contrast === 'contrast' ? '#f2f2f2' : '#8b9096'; ctx.beginPath(); ctx.arc(X0, Y0, 6, 0, 2 * Math.PI); ctx.fill();
        if (res0.seen) {
          const X1 = X0 + res0.d.x * sc * 2.2, Y1 = Y0 + res0.d.z * sc * 2.2;   // shifts drawn 2.2x for visibility
          const g = ctx.createRadialGradient(X1, Y1, 0, X1, Y1, 10); g.addColorStop(0, 'rgba(255,220,80,.95)'); g.addColorStop(0.5, 'rgba(255,90,40,.6)'); g.addColorStop(1, 'rgba(255,40,40,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X1, Y1, 10, 0, 2 * Math.PI); ctx.fill();
        }
      });
      if (r.contam) { const g = ctx.createRadialGradient(cx + 60, cy - 110, 0, cx + 60, cy - 110, 8); g.addColorStop(0, 'rgba(255,220,80,.9)'); g.addColorStop(1, 'rgba(255,40,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + 60, cy - 110, 8, 0, 2 * Math.PI); ctx.fill(); }
      ctx.fillStyle = '#93a4b2'; ctx.font = '11px IBM Plex Sans, sans-serif'; ctx.fillText('Shifts drawn 2.2\u00d7 for visibility', 8, 312);
    }
    function onAction(a, t) {
      const l = L();
      const map = {
        alVial: () => l.makeVial(num('alKind')), alMix: () => { K.shake('#fillfig'); return l.mixVial(); },
        alCap: () => l.capWells(document.getElementById('alWipe').checked, document.getElementById('alSurvey').checked),
        alFill: () => { const r = l.fillWell(pick, t.dataset.how); pick = null; return r; },
        alPick: () => { pick = t.dataset.w || null; return null; },
        qDecide: () => l.decide(num('verdict'))
      };
      if (!map[a]) return false;
      const r = map[a](); if (r) act(r); else K.render(); return true;
    }
    document.addEventListener('click', e => {
      if (!window.SCEN || window.SCEN.id !== 'align') return;
      const g = e.target.closest('[data-wl]'); if (g) { pick = g.dataset.wl; K.render(); }
    });
    return { plan, fill, sheet, res, drawImage, consoleHTML, consoleRead, onAction };
  };
})();
