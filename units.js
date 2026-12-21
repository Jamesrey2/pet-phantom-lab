/* Activity units shared by all scenarios. Activities are kept in mCi internally;
   the dose calibrator can display Ci units (uCi/mCi) or SI units (Bq/kBq/MBq/GBq), auto-ranging. */
(function () {
  let si = false;
  try { si = localStorage.getItem('petlab.units') === 'si'; } catch (e) {}
  const parts = mCi => {
    if (!si) return mCi >= 1 ? [mCi.toFixed(3), 'mCi'] : [(mCi * 1000).toFixed(1), '\u00b5Ci'];
    const bq = mCi * 3.7e7;
    const [v, u] = bq >= 1e9 ? [bq / 1e9, 'GBq'] : bq >= 1e6 ? [bq / 1e6, 'MBq'] : bq >= 1e3 ? [bq / 1e3, 'kBq'] : [bq, 'Bq'];
    return [v >= 100 ? v.toFixed(1) : v >= 10 ? v.toFixed(2) : v.toFixed(3), u];
  };
  window.PetUnits = {
    get si() { return si; },
    set(mode) { si = mode === 'si'; try { localStorage.setItem('petlab.units', si ? 'si' : 'ci'); } catch (e) {} },
    parts,
    fmt: mCi => parts(mCi).join(' '),
    // console entry: shown and typed in mCi (Ci mode) or MBq (SI mode); stored in mCi
    get cu() { return si ? 'MBq' : 'mCi'; },
    inAct: str => { if (!si || str === '' || str == null) return str; const v = parseFloat(str); return isNaN(v) ? str : String(+(v / 37).toPrecision(6)); },
    showAct: mCi => { if (mCi === '' || mCi == null) return ''; if (!si) return mCi; const v = parseFloat(mCi); return isNaN(v) ? mCi : +(v * 37).toPrecision(6); }
  };
})();

/* Nuclide for the run. F-18 by default; ACR, NEMA and cross-calibration can also run with Ga-68.
   br = positron branching fraction, extraFwhm = added blur (mm) from positron range in this simulator. */
(function () {
  const NUCS = {
    'F-18': { id: 'F-18', hl: 109.771, br: 0.9673, extraFwhm: 0, stock: 'F-18 stock vial', unit: 'stock vial', conc: [25, 65], vol: 1.0 },
    'Ga-68': { id: 'Ga-68', hl: 67.71, br: 0.8891, extraFwhm: 1.2, stock: 'Ga-68 eluate vial', unit: 'eluate vial', conc: [10, 18], vol: 2.0 }
  };
  let cur = NUCS['F-18'];
  window.PetNuc = {
    NUCS,
    get cur() { return cur; },
    get id() { return cur.id; },
    set(id) { cur = NUCS[id] || NUCS['F-18']; },
    decayWith: (id, dtMin) => Math.pow(0.5, dtMin / (NUCS[id] || cur).hl),
    /* what the scanner gets wrong when the console nuclide differs from the real one:
       branching correction and decay correction from assay time to scan time */
    consoleFactor(conId, dtMin) {
      const c = NUCS[conId] || cur;
      if (c === cur) return 1;
      return (cur.br / c.br) * (Math.pow(0.5, dtMin / cur.hl) / Math.pow(0.5, dtMin / c.hl));
    }
  };
})();
