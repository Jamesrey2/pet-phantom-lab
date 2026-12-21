# PET phantom lab

A browser training simulator for PET technologists: prepare, fill and scan PET phantoms, from the hot lab to the gantry lasers. No install, no build step: open `index.html`. Builds on the dose calibrator lab (same look, sound and CRC-25R style console).

## Scenarios
Pick the phantom in the header: ACR PET phantom, Hoffman 3D brain, or NEMA IEC body (NU 2-2024). All three share the hot lab, dose calibrator, clock, scanner room, modes and scoring.

### ACR PET phantom
- Plan: site dose, ACR dose table (round up between rows), QC check, decay calculator.
- Hot lab: very concentrated F-18 stock that must be diluted, tuberculin-syringe draws for Dose A and Dose B, push-back to adjust.
- Dose calibrator: nuclide settings, background, live reading, record with time; Dose A and B checked against +/-10%.
- Fill station: 1000 mL water bag, flushing, mixing, Test Dose 1, cylinder filling on one ring (8/12/16/25 mm hot, 2nd 25 mm cold water, 3rd 25 mm air, Teflon bone fixed; center is background), resolution rod insert view (not filled separately), body fill, faceplate, Dose B, mixing, Test Dose 2 and the TD1/TD2 ratio check (about 2.45), return, top-off, mix again, residuals.
- Scanner room (Three.js): generic PET/CT gantry, table, gantry lasers projected on the phantom with tape marks, metal plate, bubble level and shim card, table height/in-out and lateral slide, landmark, acquisition console.
- Results: simulated slices (cylinders, uniform, resolution rods), ACR SUV checks (background 0.90-1.10, 25 mm max >1.87 and <2.91, 16/25 ratio >0.7), score by category, debrief that links each problem to its step, CSV run log.
- Modes: Guided (steps in order, hints, numeric laser offsets), Practice (any order), Assessment (no hints, random faults). Instructor panel injects faults.

### Hoffman 3D brain
- Plan for about 0.6 mCi F-18 at scan start; one brain dose assayed with its residual.
- Fill station: distilled water (no wetting agent), let it stand, remove about 50 mL, inject through the fill port with a spinal needle, top off to within 10 mL and mix, top off to within 1 mL and mix, agitate (tilt, tap, roll) until no bubbles are trapped in the plates, final top-off, inspect.
- Scanner room: head holder, frontal cortex toward the gantry, level, lasers. Results: simulated axial slice, gray/white ratio, bubbles, uniformity.

### NEMA IEC body (NU 2-2024)
- Background 5.3 kBq/mL at scan start, spheres 4:1 (8:1 optional). No scatter phantom or line source.
- Sphere solution (100 mL), all six spheres filled slowly bottom up, stems sealed, lung insert with low-density beads, body water fill, weigh for the true volume, background activity, mix with the air bubble, top off and leak check.
- Scanner room: lying flat, lasers on the sphere plane. Results: contrast Q_H and background variability N per sphere, lung residual, actual ratio.

## Units
The dose calibrator has a Ci / Bq UNITS key. Ci mode shows µCi and mCi; Bq mode auto-ranges Bq, kBq, MBq and GBq (1 mCi = 37 MBq). The choice is remembered, and the worksheet, log and console activity fields follow it (MBq in Bq mode). Plans and the ACR dose table stay in mCi, as the ACR publishes them.

## Read this before sharing it
- Training tool, not for clinical use. The scanner is generic and not affiliated with any vendor.
- ACR steps, dose table and pass limits follow the ACR Accreditation Support page "Phantom Testing: PET" (revised Nov 2026). Recovery coefficients, noise, artifact sizes and tolerances are simulation values.
- Background volume (5.8 L) is derived from the ACR table (Dose B / patient dose x 70 kg), not measured.
- Which activity, time and residual to enter at the console is marked "verify" for your site.
- Hoffman: the 0.6 mCi target, bubble behavior, gray/white contrast and the 2.6 ratio limit are simulator values. NEMA: the phantom outline is simplified; recovery, variability and lung residual are simulated. Your vendor specification and physicist govern acceptance.

## Files
`acr.js`, `hoffman.js`, `nema.js` scenario logic (no DOM), `units.js` activity units, `core.js` shared hot lab, calibrator and scanner logic, `ui.js` stations, `ui-scen.js` Hoffman and NEMA views, `scanner.js` 3D room, `pet.css` + `styles.css` (from the dose calibrator lab), `sound.js` (from the dose calibrator lab), `vendor/three.min.js` (three.js r159, MIT).
