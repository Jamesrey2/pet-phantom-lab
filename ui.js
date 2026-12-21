/* PET phantom lab UI: stations, worksheet, log, results. Logic lives in acr.js. */
(function () {
  'use strict';
  window.SCEN = window.ACR;
  const MODS = { acr: window.ACR, hoffman: window.HOFFMAN, nema: window.NEMA, xcal: window.XCAL, geqc: window.GEQC, align: window.ALIGN };
  const A = new Proxy({}, { get: (_, k) => window.SCEN[k] });
  const SND = window.LabSound || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const snd = k => { try { SND[k] && SND[k](); } catch (e) {} };

  const TABS = [
    ['plan', 'Plan'], ['hot', 'Hot lab'], ['cal', 'Dose calibrator'], ['fill', 'Fill station'], ['scan', 'Scanner room'], ['res', 'Results']
  ];
  const STEP_TAB = { Plan: 'plan', 'Hot lab': 'hot', Calibrator: 'cal', Fill: 'fill', Scanner: 'scan', Results: 'res' };
  let tab = 'plan', flash = null, faultsNext = {}, cylPick = null, scannerMounted = false, fillView = 'face', slice = 'cyl';

  /* ---------- helpers ---------- */
  function S() { return A.S; }
  function act(r, sound) {
    if (!r) return;
    flash = { ok: r.ok, msg: r.msg };
    snd(r.ok ? (sound || 'tap') : 'fail');
    render();
  }
  function hintFor(stationTab) {
    const s = S(); if (s.mode === 'assessment') return '';
    const n = A.nextStep(); if (!n) return '';
    const t = STEP_TAB[n[1]];
    if (s.mode === 'practice') return '';
    return '<div class="hint">Next: ' + esc(n[2]) + (t !== stationTab ? ' <button class="link" data-go="' + t + '">Go to ' + esc(TABS.find(x => x[0] === t)[1]) + '</button>' : '') + '</div>';
  }
  const mm = v => (+v).toFixed(2);
  const hm = t => A.fmtTime(t);

  /* ---------- header ---------- */
  function header() {
    $('#clock').textContent = A.fmtClock(S().t);
    const nucs = A.NUCS || ['F-18'];
    $('#nucWrap').style.display = nucs.length < 2 ? 'none' : ''; $('#nuc').value = window.PetNuc.id;
    $('#skips').innerHTML = [1, 5, 15].map(m => '<button data-wait="' + m + '" title="Let the lab clock run ' + m + ' min">+' + m + ' min</button>').join('');
    document.querySelectorAll('#modeSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === S().mode)));
  }

  /* ---------- steps ---------- */
  function steps() {
    const s = S(), n = A.nextStep();
    const bad = id => s.log.some(e => e.step === id && !e.ok);
    $('.steps').classList.toggle('hidden', s.mode === 'assessment');
    $('#steps').innerHTML = A.STEPS.map(st => {
      const done = !!s.done[st[0]], isNext = n && n[0] === st[0] && s.mode !== 'assessment';
      const cls = [done ? 'done' : '', bad(st[0]) ? 'bad' : '', isNext ? 'next' : ''].join(' ');
      const ico = bad(st[0]) ? '!' : done ? '\u2713' : '\u25cb';
      return '<li class="' + cls + '"><span class="ico">' + ico + '</span><span><span class="k">' + esc(st[1]) + '</span><span class="t">' + esc(st[2]) + '</span></span></li>';
    }).join('');
  }

  /* ---------- worksheet ---------- */
  function sheet() {
    const s = S(), r = s.row, rc = s.rec;
    const row = (k, v) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>';
    const v = k => rc[k] ? A.fmtAct(rc[k].val) + ' @ ' + hm(rc[k].t) : '\u2014';
    let h = '<table class="sheet">';
    h += row('Site usual FDG dose', s.siteDose + ' mCi');
    h += row('ACR row', r ? r.pt + ' mCi' : '\u2014');
    h += row('Dose A target', r ? r.A.toFixed(2) + ' mCi' : '\u2014');
    h += row('Dose B target', r ? r.B.toFixed(2) + ' mCi' : '\u2014');
    h += row('Dose A assay', v('A'));
    h += row('Dose B assay', v('B'));
    if (rc.A) {
      h += row('Scan target', hm(rc.A.t + 3600e3) + ' (' + hm(rc.A.t + 1800e3) + '\u2013' + hm(rc.A.t + 5400e3) + ')');
      const since = (s.t - rc.A.t) / 60e3;
      h += row('Since Dose A', since.toFixed(0) + ' min');
    }
    h += row('Test Dose 1', v('TD1'));
    h += row('Test Dose 2', v('TD2'));
    if (rc.TD1 && rc.TD2) h += row('TD1 / TD2', (rc.TD1.val / rc.TD2.val).toFixed(2));
    h += row('Residual A', v('resA'));
    h += row('Residual B', v('resB'));
    h += '</table>';
    $('#sheet').innerHTML = h;
    const L = s.log.slice().reverse();
    $('#log').innerHTML = L.length ? L.map(e => '<div><span class="tm">' + hm(e.t) + '</span><span class="' + (e.ok ? '' : 'bad') + '">' + esc(e.text) + '</span></div>').join('') : '<span class="note">Nothing yet.</span>';
  }

  /* ---------- stations ---------- */
  function plan() {
    const s = S();
    const right = A.ROWS.find(x => x.pt >= s.siteDose);
    let h = hintFor('plan');
    h += '<div class="grid2"><div class="box"><h3>Today\u2019s job</h3><p class="note">Prepare the ACR PET phantom for accreditation testing. Your site\u2019s usual adult whole-body FDG dose is <b>' + s.siteDose + ' mCi</b>.</p>' +
      '<p class="note">' + window.PetNuc.cur.stock + ': <b>' + s.stock.label + ' mCi/mL</b> in ' + window.PetNuc.cur.vol.toFixed(1) + ' mL, calibrated ' + hm(s.t0) + '. Scan 1 hour after you assay Dose A (\u00b1 30 min).</p>' +
      '<div class="row"><button class="btn" data-a="qc">Check dose calibrator QC</button><button class="btn" data-go="cal">Set background at the calibrator</button></div></div>';
    h += '<div class="box"><h3>ACR dose table (mCi)</h3><p class="note">Pick the row for your usual dose. If it falls between rows, use the higher row.</p><table class="tbl acrtbl"><tr><th>Patient dose</th><th>Dose A (cylinders)</th><th>Dose B (background)</th></tr>' +
      A.ROWS.map(r => '<tr data-row="' + r.pt + '" class="' + (s.row && s.row.pt === r.pt ? 'sel' : '') + '"><td>' + r.pt + '</td><td>' + r.A.toFixed(2) + '</td><td>' + r.B.toFixed(2) + '</td></tr>').join('') + '</table>' +
      (s.mode === 'guided' && !s.row ? '<p class="note">Hint: ' + s.siteDose + ' mCi falls ' + (right.pt === s.siteDose ? 'exactly on' : 'below') + ' the ' + right.pt + ' mCi row.</p>' : '') + '</div></div>';
    h += '<div class="box" style="margin-top:14px"><h3>Decay calculator (' + window.PetNuc.id + ', T\u00bd ' + window.PetNuc.cur.hl.toFixed(2) + ' min)</h3><div class="formrow">' +
      '<label class="field">Activity (mCi)<input id="dcA" type="number" step="0.01" value="' + s.stock.label + '"></label>' +
      '<label class="field">From (HH:MM)<input id="dcF" value="' + hm(s.t0) + '"></label>' +
      '<label class="field">To (HH:MM)<input id="dcT" value="' + hm(s.t) + '"></label>' +
      '<button class="btn" data-a="calc">Calculate</button><span id="dcOut" class="note"></span></div>' +
      '<p class="note">Volume to draw = activity needed \u00f7 concentration now. A tuberculin syringe holds 1 mL; volumes under about 0.05 mL are hard to draw accurately, so dilute the stock first if you need to.</p></div>';
    return h;
  }

  function hot() {
    const s = S();
    const cNow = A.stockConc();
    const show = s.mode === 'guided';
    let h = hintFor('hot');
    h += '<div class="vial">' + vialSVG(window.PetNuc.cur.stock, s.stock.vol, 1, '#ffb347') +
      '<figure><b>' + window.PetNuc.cur.stock + '</b>Label ' + s.stock.label + ' mCi/mL at ' + hm(s.t0) + '<br>' + s.stock.vol.toFixed(2) + ' mL left' + (show ? '<br>Now about ' + cNow.toFixed(1) + ' mCi/mL by label' : '') + '</figure>';
    if (s.dil) {
      const est = s.dil.act ? null : null; void est;
      h += vialSVG('Dilution', s.dil.vol, 10, '#ffd38a') + '<figure><b>Dilution vial</b>' + s.dil.vol.toFixed(2) + ' mL' + (show ? '<br>About ' + (s.dil.act.A * Math.pow(0.5, (s.t - s.dil.act.t) / 60e3 / A.HL_F18) / s.dil.vol).toFixed(3) + ' mCi/mL' : '<br>Assay it to know its concentration') + '</figure>';
    }
    const DOS = A.DOSES || [['A', 'Dose A', 'drawA', 1], ['B', 'Dose B', 'drawB', 1]];
    DOS.forEach(d => { const sy = s.syr[d[0]]; if (sy && !sy.gone) h += syringeSVG(d[1], sy.vol, d[3] || 1) + '<figure><b>' + esc(d[1]) + '</b>' + sy.vol + ' mL in a ' + (d[3] || 1) + ' mL syringe</figure>'; });
    h += '</div>';
    h += '<div class="grid2" style="margin-top:12px"><div class="box"><h3>Dilute the stock</h3><div class="formrow">' +
      '<label class="field">Stock (mL)<input id="dlS" type="number" step="0.01" min="0" placeholder="0.10"></label>' +
      '<label class="field">Water (mL)<input id="dlW" type="number" step="0.1" min="0" placeholder="9.9"></label>' +
      '<button class="btn" data-a="dilute">Make dilution vial</button></div><p class="note">The stock can be very concentrated. A dilution lets you draw each dose as a measurable volume.</p></div>';
    const opts = DOS.map(d => '<option value="' + d[0] + '">' + esc(d[1]) + ' (' + (d[3] || 1) + ' mL syringe)</option>').join('');
    h += '<div class="box"><h3>Draw a dose</h3><div class="formrow">' +
      '<label class="field">Dose<select id="drW" style="width:auto">' + opts + '</select></label>' +
      '<label class="field">From<select id="drF"><option value="stock">Stock vial</option>' + (s.dil ? '<option value="dil" selected>Dilution vial</option>' : '') + '</select></label>' +
      '<label class="field">Volume (mL)<input id="drV" type="number" step="0.01" min="0"></label>' +
      '<button class="btn primary" data-a="draw">Draw</button></div>' +
      '<div class="formrow"><label class="field">Push back (mL)<input id="pbV" type="number" step="0.01" min="0"></label><label class="field">Syringe<select id="pbW" style="width:auto">' + DOS.map(d => '<option value="' + d[0] + '">' + esc(d[1]) + '</option>').join('') + '</select></label><button class="btn" data-a="pushback">Push back into vial</button></div>' +
      '<p class="note">After drawing, assay each syringe in the dose calibrator. Each dose must be within 10% of its target.</p></div></div>';
    return h;
  }

  function vialSVG(name, vol, cap, color) {
    const f = Math.max(0, Math.min(1, vol / cap));
    return '<svg width="54" height="92" viewBox="0 0 54 92" aria-label="' + esc(name) + '"><rect x="9" y="4" width="36" height="12" rx="3" fill="#7d8a94"/><rect x="5" y="16" width="44" height="72" rx="7" fill="#1b2730" stroke="#8fa3b3"/><rect x="8" y="' + (85 - 66 * f) + '" width="38" height="' + (66 * f) + '" rx="5" fill="' + color + '" opacity=".75"/></svg>';
  }
  function syringeSVG(name, vol, cap) {
    const f = Math.max(0, Math.min(1, vol / cap));
    return '<svg width="120" height="40" viewBox="0 0 120 40" aria-label="' + esc(name) + '"><rect x="10" y="12" width="80" height="16" rx="3" fill="#1b2730" stroke="#8fa3b3"/><rect x="11" y="13" width="' + (78 * f) + '" height="14" fill="#ffb347" opacity=".7"/><rect x="90" y="17" width="24" height="6" fill="#8fa3b3"/><rect x="2" y="18" width="8" height="4" fill="#cfd8de"/></svg>';
  }

  function cal() {
    const s = S();
    let h = hintFor('cal');
    const keys = ['F-18', 'Tc-99m', 'Ga-68', 'I-131'];
    h += '<div class="calwrap"><div class="dev d25"><div class="brand">CRC-25R style <small>dose calibrator</small></div>' +
      '<div class="lcd"><div class="lcd-title">' + esc(s.cal.setting) + '  CAL# ' + A.DIAL[s.cal.setting] + '</div>' +
      '<div class="lcd-row dim"><span>' + (s.cal.item ? esc(A.label(s.cal.item)) : 'Chamber empty') + '</span></div>' +
      '<div class="lcd-big"><span id="lcdVal">' + readout()[0] + '</span><span class="u" id="lcdU">' + readout()[1] + '</span></div>' +
      '<div class="lcd-row dim"><span>' + A.fmtClock(s.t) + '</span><span>' + (s.cal.bkgDone ? 'BKG set' : 'BKG not set') + '</span></div>' +
      '<div class="lcd-msg">' + (s.cal.qcDone ? '' : 'Daily constancy due') + '</div></div>' +
      '<div class="keys">' + keys.map(k => '<button class="key nuc" data-set="' + k + '">' + k + '</button>').join('') +
      '<button class="key fn" data-units="' + (window.PetUnits.si ? 'ci' : 'si') + '" title="Switch display units">' + (window.PetUnits.si ? 'Ci UNITS' : 'Bq UNITS') + '</button><button class="key fn" data-a="bkg">BKG</button><button class="key fn" data-a="qc">CHECK</button><button class="key fn" data-cham="">EMPTY</button><button class="key fn" data-go="hot">HOT LAB</button>' +
      '<button class="key enter" data-a="record">ENTER: record reading</button></div></div>';
    h += '<div><h3 class="sec">Put in the chamber</h3><div class="chamberlist">' +
      A.items().map(it => '<button class="btn" data-cham="' + it.key + '" aria-pressed="' + (s.cal.item === it.key) + '">' + esc(it.label) + '</button>').join('') + '</div>' +
      '<h3 class="sec">Recorded assays</h3><table class="tbl"><tr><th>Item</th><th>Reading</th><th>Time</th><th>Setting</th></tr>' +
      (Object.keys(s.rec).length ? Object.keys(s.rec).map(k => '<tr><td>' + esc(A.label(k)) + '</td><td class="num">' + A.fmtAct(s.rec[k].val) + '</td><td class="num">' + hm(s.rec[k].t) + '</td><td>' + esc(s.rec[k].setting) + '</td></tr>').join('') : '<tr><td colspan="4" class="empty">None yet.</td></tr>') +
      '</table>' + (A.id === 'acr' ? '<p class="note">The ACR page notes you may take the 50/60 mL test-dose syringes out of their plastic holder for the reading; only their ratio matters.</p>' : '') + '</div></div>';
    return h;
  }
  function readout() {
    return window.PetUnits.parts(A.reading());
  }

  function fill() {
    const s = S();
    let h = hintFor('fill');
    const B = s.bag, P = s.ph;
    const btn = (a, text, step, extra) => '<button class="btn ' + (s.done[step] ? 'donebtn' : '') + (A.nextStep() && A.nextStep()[0] === step && s.mode === 'guided' ? ' next' : '') + '" data-a="' + a + '"' + (extra || '') + '>' + (s.done[step] ? '\u2713 ' : '') + esc(text) + '</button>';
    const seg = '<div class="seg" role="group" aria-label="Phantom view" style="margin-bottom:8px"><button data-fv="face" aria-pressed="' + (fillView === 'face') + '">Faceplate (cylinders)</button><button data-fv="rods" aria-pressed="' + (fillView === 'rods') + '">Resolution rods</button></div>';
    const left = fillView === 'rods'
      ? rodSVG() + '<p class="note">The resolution rod insert sits at the far end of the phantom. It fills with the same background solution as the body, so there is nothing to fill or adjust: it is shown so you can review it. The rods are solid acrylic and image as cold spots.</p>'
      : fillSVG() + (cylPick ? '<div class="box" style="margin-top:8px"><b>' + esc(A.CYL.find(c => c.id === cylPick).label) + '</b><div class="cylmenu">' +
        '<button class="btn" data-cyl="hot">Fill from bag (hot)</button><button class="btn" data-cyl="cold">Fill with cold water</button><button class="btn" data-cyl="air">Leave empty (air)</button><button class="btn" data-cyl="x">Cancel</button></div></div>' : '<p class="note">Click a cylinder on the faceplate to fill it from the 40 mL syringe. The center of the phantom is background.</p>');
    h += '<div class="stage"><div>' + seg + left +
      '</div><div class="actions">' +
      '<b>Bag (Dose A)</b>' +
      btn('injA', 'Inject Dose A into the 1000 mL water bag', 'injA') +
      btn('flushA', 'Flush the syringe with bag water (' + s.flushA + ')', 'flushA') +
      btn('mixBag', 'Knead and invert the bag (' + B.mixes + ')', 'mixBag') +
      '<div class="row">' + btn('td1', 'Withdraw Test Dose 1', 'td1') + '<select id="tdSize" aria-label="Syringe size"><option>60</option><option>50</option></select> mL</div>' +
      '<b style="margin-top:6px">Phantom body (Dose B)</b>' +
      btn('water', 'Fill the body with water', 'water') +
      '<label class="row note"><input type="checkbox" id="teflon" ' + (P.teflon ? 'checked' : '') + '> Teflon cylinder on the faceplate is secure</label>' +
      btn('faceplate', 'Fasten the faceplate', 'teflon') +
      btn('injB', 'Inject Dose B and flush the syringe', 'injB') +
      btn('mix', 'Invert and roll the phantom (' + (s.done.retTD2 || s.done.topoff ? P.mixes2 : P.mixes).toFixed(1).replace('.0', '') + ')', s.done.mixPh ? 'mix2' : 'mixPh') +
      '<div class="row">' + btn('td2', 'Withdraw Test Dose 2', 'td2') + '<select id="tdSize2" aria-label="Syringe size"><option>60</option><option>50</option></select> mL</div>' +
      btn('retTD2', 'Return Test Dose 2 to the phantom', 'retTD2') +
      btn('topoff', 'Fill the remaining air space with water', 'topoff') +
      '<p class="note">Assay the test doses and the empty Dose A and Dose B syringes at the dose calibrator.</p>' +
      '</div></div>';
    return h;
  }

  function rodSVG() {
    const s = S(), P = s.ph, k = 1.1;
    let svg = '<svg viewBox="0 0 520 290" width="100%" style="max-width:560px" aria-label="Resolution rod section"><g transform="translate(260,140)">' +
      '<circle r="' + (102 * k) + '" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/><circle r="' + (98 * k) + '" fill="' + (P.act ? '#ffb347' : P.water ? '#6fb6e0' : '#1b2730') + '" opacity="' + (P.act ? 0.3 : 0.35) + '"/>';
    for (let i = 0; i < 6; i++) { const a = (-90 + i * 60) * Math.PI / 180; svg += '<line x1="0" y1="0" x2="' + (Math.cos(a) * 92 * k).toFixed(1) + '" y2="' + (Math.sin(a) * 92 * k).toFixed(1) + '" stroke="#3b4a55" stroke-dasharray="3 3"/>'; }
    A.RODS.forEach(r => { svg += '<circle cx="' + (r.x * k).toFixed(1) + '" cy="' + (r.y * k).toFixed(1) + '" r="' + (r.d / 2 * k).toFixed(1) + '" fill="#d9e2e8" opacity=".9"/>'; });
    A.ROD_D.forEach((d, i) => { const a = (-60 + i * 60) * Math.PI / 180; svg += '<text x="' + (Math.cos(a) * 118 * k).toFixed(1) + '" y="' + (Math.sin(a) * 118 * k + 4).toFixed(1) + '" text-anchor="middle" fill="#cfe3ef" font-size="11">' + d + ' mm</text>'; });
    svg += '</g></svg>';
    return svg;
  }

  function fillSVG() {
    const s = S(), B = s.bag, P = s.ph;
    const bagF = Math.min(1, B.vol / 1000), bagHot = !!B.act;
    let svg = '<svg viewBox="0 0 520 290" width="100%" style="max-width:560px" aria-label="Fill station">';
    // bag
    svg += '<g transform="translate(20,20)"><rect x="40" y="0" width="20" height="10" fill="#8fa3b3"/><path d="M10 10 h80 q10 0 10 10 v160 q0 20 -20 20 h-60 q-20 0 -20 -20 v-160 q0 -10 10 -10z" fill="#1b2730" stroke="#9fb3c3"/>' +
      '<rect x="4" y="' + (198 - 180 * bagF) + '" width="92" height="' + (180 * bagF) + '" rx="10" fill="' + (bagHot ? '#ffb347' : '#6fb6e0') + '" opacity="' + (bagHot ? 0.35 + Math.min(0.4, B.mixes * 0.08) : 0.4) + '"/>' +
      '<text x="50" y="222" text-anchor="middle" fill="#cfe3ef" font-size="12">1000 mL water bag</text><text x="50" y="238" text-anchor="middle" fill="#93a4b2" font-size="11">' + Math.round(B.vol) + ' mL' + (bagHot ? ', hot' : '') + '</text></g>';
    // faceplate
    svg += '<g transform="translate(270,132)"><circle r="102" fill="#16242e" stroke="#9fb3c3" stroke-width="2"/>' +
      '<circle r="98" fill="' + (P.act ? '#ffb347' : P.water ? '#6fb6e0' : '#1b2730') + '" opacity="' + (P.act ? 0.25 : 0.35) + '"/>';
    A.CYL.forEach(c => {
      const st = s.cyl[c.id];
      const fillc = c.fixed ? '#eeeeee' : st === 'hot' ? '#ffb347' : st === 'cold' ? '#6fb6e0' : '#0b1116';
      const r = c.d * 0.9;
      svg += '<g data-cylid="' + c.id + '" style="cursor:' + (c.fixed ? 'default' : 'pointer') + '"><circle cx="' + c.x * 1.4 + '" cy="' + c.y * 1.4 + '" r="' + r + '" fill="' + fillc + '" stroke="' + (cylPick === c.id ? '#ffc531' : '#cfd8de') + '" stroke-width="' + (cylPick === c.id ? 3 : 1.2) + '"/>' +
        '<text x="' + c.x * 1.4 + '" y="' + (c.y * 1.4 + r + 12) + '" text-anchor="middle" fill="#cfe3ef" font-size="10.5">' + esc(c.label.replace(' (3rd, by fill cap)', ' 3rd').replace(' (2nd)', ' 2nd')) + '</text></g>';
    });
    svg += '<circle cx="-118" cy="-60" r="9" fill="#7d8a94"/><text x="-118" y="-74" text-anchor="middle" fill="#93a4b2" font-size="10">fill cap</text>';
    svg += '<text x="0" y="134" text-anchor="middle" fill="#cfe3ef" font-size="12">ACR phantom faceplate' + (P.faceplate ? ' (fastened)' : '') + '</text>';
    if (P.water) svg += '<text x="0" y="150" text-anchor="middle" fill="#9fd8ff" font-size="11">' + (P.air > 0 ? 'air space ' + Math.round(P.air) + ' mL' : 'no air left') + '</text>';
    svg += '</g>';
    svg += '</svg>';
    return '<div id="fillfig">' + svg + '</div>';
  }

  function scan() {
    const s = S(), rm = s.room;
    let h = hintFor('scan');
    h += '<div class="room" id="room"><canvas></canvas><div class="hud"></div><div class="views">' +
      ['room', 'front', 'side', 'top', 'close'].map(v => '<button class="btn" data-view="' + v + '">' + v[0].toUpperCase() + v.slice(1) + '</button>').join('') + '</div></div>';
    h += '<div class="ctl">' +
      '<div class="box"><h3>Place the phantom</h3><label class="field">Orientation<select id="orient" style="width:auto">' + (A.ORIENTS || [['side', 'On its side'], ['upright', 'Standing upright']]).map(o => '<option value="' + o[0] + '"' + (rm.orient === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>' +
      '<label class="field">Gap from head end of pallet: <b id="zLbl">' + (rm.z || 0) + ' cm</b><input id="zPos" type="range" min="0" max="60" step="1" value="' + (rm.z || 0) + '"></label>' +
      '<button class="btn primary" data-a="place">' + (rm.placed ? 'Move phantom' : 'Place on table') + '</button></div>' +
      '<div class="box"><h3>Level</h3><label class="row note"><input type="checkbox" id="shim" ' + (rm.shim ? 'checked' : '') + '> Folded 3x5 card under the low end</label><button class="btn" data-a="level">Check bubble level</button></div>' +
      '<div class="box"><h3>Lasers and table</h3><label class="row note"><input type="checkbox" id="lasers" ' + (rm.lasers ? 'checked' : '') + '> Gantry lasers on</label>' +
      '<div class="pad"><span class="note">Height</span><button class="btn" data-mv="h,1">+1 cm</button><button class="btn" data-mv="h,0.2">+2 mm</button><button class="btn" data-mv="h,-0.2">\u22122 mm</button><button class="btn" data-mv="h,-1">\u22121 cm</button></div>' +
      '<div class="pad"><span class="note">In/out</span><button class="btn" data-mv="z,-5">In 5 cm</button><button class="btn" data-mv="z,-1">In 1 cm</button><button class="btn" data-mv="z,-0.2">In 2 mm</button><button class="btn" data-mv="z,0.2">Out 2 mm</button><button class="btn" data-mv="z,1">Out 1 cm</button><button class="btn" data-mv="z,5">Out 5 cm</button></div>' +
      '<div class="pad"><span class="note">Slide phantom</span><button class="btn" data-mv="x,-0.5">Left 5 mm</button><button class="btn" data-mv="x,-0.2">Left 2 mm</button><button class="btn" data-mv="x,0.2">Right 2 mm</button><button class="btn" data-mv="x,0.5">Right 5 mm</button></div>' +
      '<button class="btn primary" data-a="landmark">Set landmark (zero table)</button></div></div>';
    h += SUI().consoleHTML();
    return h;
  }

  function acrConsole() {
    const s = S();
    const c = s.con || {};
    const since = s.rec.A ? ((s.t - s.rec.A.t) / 60e3) : null;
    return '<div class="console"><h3>Acquisition console</h3><div class="formrow">' +
      '<label class="field">Protocol<select id="cProt"><option value="wb">Whole body FDG (routine)</option><option value="brain">Brain</option><option value="cardiac">Cardiac</option></select></label>' +
      '<label class="field">Nuclide<select id="cNuc">' + ['F-18', 'Ga-68'].map(n => '<option' + ((c.nuc || 'F-18') === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
      '<label class="field">Zoom<input id="cZoom" type="number" step="0.1" value="' + (c.zoom || 1) + '"></label>' +
      '<label class="field">Weight (kg)<input id="cW" type="number" value="' + (c.weight || '') + '"></label>' +
      '<label class="field">Administered activity (' + window.PetUnits.cu + ')<input id="cA" type="number" step="0.01" value="' + window.PetUnits.showAct(c.activity || '') + '"></label>' +
      '<label class="field">Assay time (HH:MM)<input id="cT" value="' + (c.time || '') + '"></label>' +
      '<label class="field">Residual (' + window.PetUnits.cu + ')<input id="cR" type="number" step="0.001" value="' + (c.residual != null ? window.PetUnits.showAct(c.residual) : '') + '"></label>' +
      '<button class="btn" data-a="console">Save</button></div>' +
      '<p class="note">ACR asks for the administered activity from the dose table, the assay time, the residual, and 70 kg (verify which time and residual your site enters).</p>' +
      '<div class="row"><button class="btn primary" data-a="acquire">Scout, CT and PET: acquire</button><span class="note">' + (since != null ? since.toFixed(0) + ' min since the Dose A assay (target 60, window 30\u201390).' : 'No Dose A assay recorded yet.') + '</span></div></div>';
  }

  function results() {
    const s = S(), r = s.result;
    if (!r) return '<p class="empty">No scan yet. Acquire in the scanner room to see images and your score.</p>';
    const sc = A.score(), db = A.debrief();
    const pill = ok => '<span class="pill ' + (ok ? 'pass' : 'repair') + '">' + (ok ? 'Pass' : 'Fail') + '</span>';
    const sl = [['cyl', 'Cylinders'], ['uni', 'Uniform'], ['rods', 'Resolution rods']];
    let h = '<div class="seg" role="group" aria-label="Slice" style="margin-bottom:8px">' + sl.map(x => '<button data-slice="' + x[0] + '" aria-pressed="' + (slice === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="imgwrap"><div><canvas id="img" width="320" height="320" aria-label="Simulated transaxial slice"></canvas><p class="note" id="imgNote" style="max-width:320px"></p></div><div>' +
      '<table class="tbl"><tr><th>ACR check</th><th>Value</th><th>Limit</th><th></th></tr>' +
      '<tr><td>Background SUV mean</td><td class="num">' + r.bgMean.toFixed(2) + '</td><td>0.90\u20131.10</td><td>' + pill(r.pass.bg) + '</td></tr>' +
      '<tr><td>25 mm cylinder SUV max</td><td class="num">' + r.cyl.c25.toFixed(2) + '</td><td>&gt;1.87, &lt;2.91</td><td>' + pill(r.pass.c25) + '</td></tr>' +
      '<tr><td>16 mm / 25 mm max ratio</td><td class="num">' + r.ratio.toFixed(2) + '</td><td>&gt;0.7</td><td>' + pill(r.pass.ratio) + '</td></tr>' +
      '<tr><td>16 mm SUV max</td><td class="num">' + r.cyl.c16.toFixed(2) + '</td><td></td><td></td></tr>' +
      '<tr><td>12 mm SUV max</td><td class="num">' + r.cyl.c12.toFixed(2) + '</td><td></td><td></td></tr>' +
      '<tr><td>8 mm SUV max</td><td class="num">' + r.cyl.c8.toFixed(2) + '</td><td></td><td></td></tr>' +
      '</table><p class="note">Scan started ' + s.scan.delay.toFixed(0) + ' min after the Dose A assay.</p></div></div>';
    h += '<div class="grid2" style="margin-top:14px"><div class="box"><h3>Score</h3><div class="score">' + sc.total + '/100 ' + pill(sc.pass) + '</div><div class="bars">' +
      sc.cats.map(c => '<div class="bar"><span>' + esc(c.name) + '</span><span class="b"><i style="width:' + (100 * c.pts / c.w) + '%"></i></span><span class="num">' + c.pts + '/' + c.w + '</span></div>').join('') + '</div>' +
      (sc.critical.length ? '<p class="note" style="color:var(--fail)">Critical: ' + sc.critical.map(esc).join(' ') + '</p>' : '') + '</div>';
    h += '<div class="box"><h3>Debrief</h3>' + (db.length ? '<ul class="note">' + db.map(d => {
      const st = A.STEPS.find(x => x[0] === d[0]);
      return '<li>' + esc(d[1]) + (st ? ' <button class="link" data-go="' + STEP_TAB[st[1]] + '">Step: ' + esc(st[2]) + '</button>' : '') + '</li>';
    }).join('') + '</ul>' : '<p class="note">Clean run. Every check passed and no steps were missed.</p>') +
      '<div class="row" style="margin-top:8px"><button class="btn" data-a="export">Download run log (CSV)</button><button class="btn primary" data-a="again">New run</button></div></div></div>';
    return h;
  }

  function drawImage() {
    const cv = $('#img'); if (!cv) return;
    const s = S(), r = s.result, ctx = cv.getContext('2d');
    const N = 160, px = 1.6;            // mm per pixel; 160 px covers 256 mm
    const img = new Float32Array(N * N);
    const g = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
    const Rmm = 102, airTop = r.artifacts.air ? Math.min(25, 4 + r.artifacts.air / 10) : 0;
    const lm = s.room.landmark || { axial: 0 };
    const fwhm = A.FWHM_MM + r.artifacts.tilt * 1.5 + Math.max(0, Math.abs(lm.axial) - 1) * 0.5;
    const RCS = { c8: 0.38, c12: 0.62, c16: 0.84, c25: 1 };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i - N / 2) * px, y = (j - N / 2) * px;
      let v = 0;
      if (x * x + y * y < Rmm * Rmm) {
        v = r.bgMean;
        if (airTop && y < -Rmm + airTop) v = 0;
        if (slice === 'cyl') A.CYL.forEach(c => {
          const dx = x - c.x, dy = y - c.y;
          if (dx * dx + dy * dy < (c.d / 2) * (c.d / 2)) {
            const st = s.cyl[c.id];
            v = st === 'hot' ? r.cyl[c.id] / (RCS[c.id] || 1) / 1.1 : st === 'solid' ? r.bgMean * 0.05 : st === 'cold' ? 0.02 : 0;
          }
        });
        if (slice === 'rods') for (const rd of A.RODS) { const dx = x - rd.x, dy = y - rd.y; if (dx * dx + dy * dy < rd.d * rd.d / 4) { v = r.bgMean * 0.03; break; } }
        if (r.artifacts.plate && y > 40) v *= 0.9;
      }
      img[j * N + i] = v;
    }
    // Gaussian blur at the simulated reconstructed resolution, then noise
    const sig = fwhm / 2.355 / px, rad = Math.ceil(sig * 3), ker = [];
    let ks = 0; for (let t = -rad; t <= rad; t++) { const w = Math.exp(-t * t / (2 * sig * sig)); ker.push(w); ks += w; }
    const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let a = 0; for (let t = -rad; t <= rad; t++) a += ker[t + rad] * img[j * N + Math.min(N - 1, Math.max(0, i + t))]; tmp[j * N + i] = a / ks; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let a = 0; for (let t = -rad; t <= rad; t++) a += ker[t + rad] * tmp[Math.min(N - 1, Math.max(0, j + t)) * N + i]; out[j * N + i] = a / ks; }
    const im = ctx.createImageData(N, N);
    let sum = 0, sum2 = 0, n = 0;
    for (let p = 0; p < N * N; p++) {
      let v = out[p]; if (v > 0.02) v = Math.max(0, v * (1 + g() * r.noise));
      const x = (p % N - N / 2) * px, y = (Math.floor(p / N) - N / 2) * px;
      if (x * x + y * y < 60 * 60) { sum += v; sum2 += v * v; n++; }
      const c = Math.max(0, Math.min(255, Math.round(v / (slice === 'cyl' ? 3 : 1.6) * 255)));
      im.data[p * 4] = c; im.data[p * 4 + 1] = c; im.data[p * 4 + 2] = c; im.data[p * 4 + 3] = 255;
    }
    const off = document.createElement('canvas'); off.width = N; off.height = N; off.getContext('2d').putImageData(im, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(off, 0, 0, cv.width, cv.height);
    const sc = cv.width / (N * px), cx = cv.width / 2, cy = cv.height / 2;
    ctx.strokeStyle = '#4cc9e0'; ctx.lineWidth = 1; ctx.font = '11px IBM Plex Sans, sans-serif'; ctx.fillStyle = '#9fe6f5';
    const note = $('#imgNote');
    if (slice === 'cyl') {
      ctx.beginPath(); ctx.arc(cx, cy, 30 * sc, 0, Math.PI * 2); ctx.stroke(); ctx.fillText('bkg ' + r.bgMean.toFixed(2), cx - 22, cy + 4);
      A.CYL.forEach(c => { if (s.cyl[c.id] === 'hot') { ctx.beginPath(); ctx.arc(cx + c.x * sc, cy + c.y * sc, (c.d / 2 + 3) * sc, 0, Math.PI * 2); ctx.stroke(); ctx.fillText(r.cyl[c.id].toFixed(2), cx + c.x * sc + (c.d / 2 + 5) * sc, cy + c.y * sc + 4); } });
      note.textContent = 'Slice through the faceplate cylinders. SUV 0\u20133, linear gray. The center ROI is background.';
    } else if (slice === 'uni') {
      const m = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - m * m));
      ctx.beginPath(); ctx.arc(cx, cy, 60 * sc, 0, Math.PI * 2); ctx.stroke();
      note.textContent = 'Uniform section, 12 cm ROI: mean ' + m.toFixed(2) + ', SD ' + sd.toFixed(2) + ' (' + (100 * sd / m).toFixed(1) + '%). Check for rings, streaks and non-uniformity.';
    } else {
      A.ROD_D.forEach((d, i) => { const a = (-60 + i * 60) * Math.PI / 180; ctx.fillText(d + ' mm', cx + Math.cos(a) * 112 * sc - 14, cy + Math.sin(a) * 112 * sc + 4); });
      const seen = A.ROD_D.filter(d => d >= 0.85 * fwhm);
      note.textContent = 'Resolution rods (not filled separately; they sit in the background solution). Simulated resolution ' + fwhm.toFixed(1) + ' mm FWHM: the ' + (seen.length ? seen[0] + ' mm' : '12.7 mm') + ' sector is the smallest you should be able to separate. ACR reviewers grade this section by eye.';
    }
  }

  /* ---------- scenario registry ---------- */
  const ACR_UI = {
    plan, fill, res: results, sheet, drawImage, consoleHTML: acrConsole,
    consoleRead: () => ({ nuc: num('cNuc'), protocol: num('cProt'), zoom: num('cZoom'), weight: num('cW'), activity: window.PetUnits.inAct(num('cA')), time: num('cT'), residual: window.PetUnits.inAct(num('cR')) })
  };
  const KIT = { A, S, esc, hm, hintFor, act: (r, snd2) => act(r, snd2), num: id => num(id), shake: sel => shake(sel), vialSVG, syringeSVG, render: () => render(), go: t => { tab = t; render(); }, snd };
  const UIS = { acr: ACR_UI };
  Object.keys(window.PetScenUI || {}).forEach(k => { UIS[k] = window.PetScenUI[k](KIT); });
  function SUI() { return UIS[A.id || 'acr'] || ACR_UI; }
  function switchScenario(id) {
    window.SCEN = MODS[id];
    if (!(A.NUCS || ['F-18']).includes(window.PetNuc.id)) window.PetNuc.set('F-18'); const mode = S() ? S().mode : 'guided';
    A.reset({ mode }); tab = 'plan'; flash = { ok: true, msg: 'Switched to the ' + (A.name || 'ACR PET phantom') + ' scenario.' }; cylPick = null;
    render();
  }

  /* ---------- render ---------- */
  function render() {
    header(); steps(); SUI().sheet();
    $('.steps h2').textContent = A.name ? A.name + ' procedure' : 'ACR procedure';
    const ft = document.querySelector('.foot'); if (ft) { if (!ft.dataset.acr) ft.dataset.acr = ft.textContent.trim(); ft.textContent = A.FOOT || ft.dataset.acr; }
    const tabsNow = TABS.filter(t => !A.TABS || A.TABS.includes(t[0]));
    if (!tabsNow.some(t => t[0] === tab)) tab = 'plan';
    $('#sheetTitle').textContent = A.SHEET || 'Phantom dilution worksheet';
    $('#tabs').innerHTML = tabsNow.map(t => '<button class="tab" role="tab" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</button>').join('');
    const f = $('#flash');
    if (flash && flash.msg) { f.hidden = false; f.className = 'flash ' + (flash.ok ? 'ok' : 'no'); f.textContent = flash.msg; } else f.hidden = true;
    if (tab !== 'scan' && scannerMounted) { window.PetScanner.unmount(); scannerMounted = false; }
    if (tab === 'scan' && scannerMounted) {
      // keep the canvas; refresh the controls only
      const room = $('#room');
      const tmp = document.createElement('div'); tmp.innerHTML = scan();
      const newRoom = tmp.querySelector('#room'); newRoom.replaceWith(room);
      $('#panel').replaceChildren(...tmp.childNodes);
      window.PetScanner.update();
      return;
    }
    $('#panel').innerHTML = ({ plan: SUI().plan, hot, cal, fill: SUI().fill, scan, res: SUI().res })[tab]();
    if (tab === 'scan') { window.PetScanner.mount($('#room')); scannerMounted = true; }
    if (tab === 'res') SUI().drawImage();
  }

  /* ---------- events ---------- */
  function num(id) { const e = document.getElementById(id); return e ? e.value : ''; }
  document.addEventListener('click', e => {
    const t = e.target.closest('button, [data-row], [data-cylid]'); if (!t) return;
    const d = t.dataset;
    if (d.units) { window.PetUnits.set(d.units); snd('tap'); render(); return; }
    if (d.tab) { tab = d.tab; flash = null; cylPick = null; snd('tap'); render(); return; }
    if (d.go) { tab = d.go; flash = null; render(); return; }
    if (d.wait) { A.tick(+d.wait); snd('key'); render(); return; }
    if (d.row) { act(A.chooseRow(+d.row)); return; }
    if (d.set) { A.setSetting(d.set); snd('key'); render(); return; }
    if (d.cham != null && t.matches('button')) { A.place(d.cham || null); snd(d.cham ? 'drop' : 'remove'); render(); return; }
    if (d.cylid) { const c = A.CYL.find(x => x.id === d.cylid); if (!c.fixed) { cylPick = d.cylid; render(); } return; }
    if (d.cyl) { if (d.cyl !== 'x') { const r = A.fillCyl(cylPick, d.cyl); cylPick = null; act(r); } else { cylPick = null; render(); } return; }
    if (d.view) { window.PetScanner.view(d.view); return; }
    if (d.fv) { fillView = d.fv; cylPick = null; render(); return; }
    if (d.slice) { slice = d.slice; render(); return; }
    if (d.mv) {
      const s = S(); if (!s.room.placed) { act({ ok: false, msg: 'Place the phantom on the table first.' }); return; }
      const [k, v] = d.mv.split(','), rm = s.room;
      if (k === 'h') rm.h = +Math.max(-45, Math.min(24, rm.h + +v)).toFixed(1);
      if (k === 'z') rm.zTable = +Math.max(-40, Math.min(80, rm.zTable + +v)).toFixed(1);
      if (k === 'x') rm.x = +Math.max(-15, Math.min(15, rm.x + +v)).toFixed(1);
      rm.landmark = null; snd('key'); flash = null; render(); return;
    }
    const a = d.a; if (!a) return;
    const s = S();
    switch (a) {
      case 'qc': act(A.doQC(), 'pass'); break;
      case 'bkg': act(A.doBkg(), 'settle'); break;
      case 'calc': {
        const tf = parseTime(num('dcF')), tt = parseTime(num('dcT'));
        const out = (tf && tt) ? (+num('dcA') * Math.pow(0.5, (tt - tf) / 60e3 / A.HL_F18)) : null;
        $('#dcOut').textContent = out == null ? 'Enter times as HH:MM.' : '= ' + out.toFixed(4) + ' mCi';
        break;
      }
      case 'dilute': act(A.makeDilution(num('dlS'), num('dlW'))); break;
      case 'draw': act(A.draw(num('drW'), num('drF'), num('drV'))); break;
      case 'pushback': act(A.adjust(num('pbW'), num('pbV'))); break;
      case 'record': act(A.record(), 'settle'); break;
      case 'injA': act(A.injectA()); break;
      case 'flushA': act(A.flushA()); break;
      case 'mixBag': act(A.mixBag()); shake('#fillfig'); break;
      case 'td1': act(A.drawTD1(num('tdSize'))); break;
      case 'water': act(A.fillWater()); break;
      case 'faceplate': A.checkTeflon(document.getElementById('teflon').checked); act(A.fastenFaceplate()); break;
      case 'injB': act(A.injectB()); break;
      case 'mix': act(A.mixPhantom()); shake('#fillfig'); break;
      case 'td2': act(A.drawTD2(num('tdSize2'))); break;
      case 'retTD2': act(A.returnTD2()); break;
      case 'topoff': act(A.topOff()); break;
      case 'place': act(A.placePhantom(num('orient'), num('zPos')), 'drop'); break;
      case 'level': A.setShim(document.getElementById('shim').checked); act(A.checkLevel()); break;
      case 'landmark': act(A.setLandmark(), 'settle'); break;
      case 'console': act(A.enterConsole(SUI().consoleRead())); break;
      case 'acquire': {
        const r = A.acquire();
        if (r.ok) { tab = 'res'; snd(A.score().pass ? 'pass' : 'fail'); flash = { ok: true, msg: 'Scan done. Reconstructed with your clinical settings.' }; render(); } else act(r);
        break;
      }
      case 'export': exportCSV(); break;
      case 'again': A.reset({ mode: s.mode }); tab = 'plan'; flash = null; render(); break;
      default: if (SUI().onAction && SUI().onAction(a, t)) break;
    }
  });
  document.addEventListener('change', e => {
    const id = e.target.id, s = S();
    if (id === 'lasers') { s.room.lasers = e.target.checked; snd('chirp'); render(); }
    if (id === 'shim') { A.setShim(e.target.checked); s.room.landmark = null; render(); }
    if (id === 'cProt' && s.con) {}
  });
  document.addEventListener('input', e => { if (e.target.id === 'zPos') $('#zLbl').textContent = e.target.value + ' cm'; });
  function shake(sel) { const el = $(sel); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
  function parseTime(v) { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m ? Date.parse('2026-12-21T' + m[1].padStart(2, '0') + ':' + m[2] + ':00-07:00') : null; }
  function exportCSV() {
    const s = S(), sc = A.score();
    const rows = [['time', 'step', 'ok', 'critical', 'text']].concat(s.log.map(e => [A.fmtClock(e.t), e.step, e.ok, e.critical, e.text]));
    rows.push([], ['score', sc.total], ['pass', sc.pass]);
    if (s.result && s.result.bgMean != null) rows.push(['background SUV', s.result.bgMean.toFixed(3)], ['25 mm SUVmax', s.result.cyl.c25.toFixed(3)], ['16/25 ratio', s.result.ratio.toFixed(3)]);
    const csv = rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'acr-phantom-run.csv'; a.click();
  }

  /* header controls */
  $('#scenario').addEventListener('change', e => switchScenario(e.target.value));
  $('#nuc').addEventListener('change', e => {
    window.PetNuc.set(e.target.value); const mode = S().mode;
    A.reset({ mode }); tab = 'plan'; flash = { ok: true, msg: 'New run with ' + window.PetNuc.id + '. Half-life ' + window.PetNuc.cur.hl.toFixed(2) + ' min; the dose calibrator setting and console nuclide must match.' }; render();
  });
  $('#modeSeg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode === S().mode) return;
    A.reset({ mode: b.dataset.mode }); tab = 'plan'; flash = { ok: true, msg: 'New ' + b.dataset.mode + ' run started.' }; render();
  });
  $('#resetBtn').addEventListener('click', () => { A.reset({ mode: S().mode, faults: S().mode === 'assessment' ? undefined : S().faults }); tab = 'plan'; flash = null; render(); });
  $('#soundBtn').addEventListener('click', e => { if (!SND.setMuted) return; SND.setMuted(!SND.muted); e.target.textContent = SND.muted ? 'Sound off' : 'Sound on'; e.target.setAttribute('aria-pressed', String(!SND.muted)); });
  if (SND.muted) { $('#soundBtn').textContent = 'Sound off'; $('#soundBtn').setAttribute('aria-pressed', 'false'); }
  const dlg = $('#instr');
  $('#instrBtn').addEventListener('click', () => {
    $('#faultList').innerHTML = Object.keys(A.FAULTS).map(k => '<label><input type="checkbox" data-fault="' + k + '"' + (S().faults[k] ? ' checked' : '') + '> ' + esc(A.FAULTS[k]) + '</label>').join('') +
      '<label>Mode <select id="instrMode"><option value="guided">Guided</option><option value="practice">Practice</option><option value="assessment">Assessment</option></select></label>';
    $('#instrMode').value = S().mode;
    dlg.showModal();
  });
  $('#instrClose').addEventListener('click', () => dlg.close());
  $('#instrStart').addEventListener('click', () => {
    const f = {}; document.querySelectorAll('[data-fault]').forEach(c => { if (c.checked) f[c.dataset.fault] = true; });
    const mode = $('#instrMode').value;
    A.reset({ mode, faults: (mode === 'assessment' && !Object.keys(f).length) ? undefined : f });
    dlg.close(); tab = 'plan'; flash = { ok: true, msg: 'New ' + mode + ' run started' + (Object.keys(f).length ? ' with ' + Object.keys(f).length + ' fault(s).' : '.') }; render();
  });

  /* live dose calibrator display */
  setInterval(() => {
    if (tab !== 'cal') return;
    const v = $('#lcdVal'), u = $('#lcdU'); if (!v) return;
    const r = readout(); v.textContent = r[0]; u.textContent = r[1];
  }, 700);

  render();
  window.PetUI = { render, go: t => { tab = t; render(); } };
})();
