import test from 'node:test';
import assert from 'node:assert/strict';
import { qibla, afstandKm, misvisning, retningFraVinkler, vinkel, verdenshjoerne } from '../retning.js';

const taet = (a, b, tol, navn) => assert.ok(Math.abs(vinkel(a - b)) <= tol, `${navn}: ${a} ≠ ${b}`);

test('qibla og afstand', () => {
  taet(qibla(55.66, 12.60), 138, 0.7, 'København S'); // samme tal som appen på fotografierne
  assert.ok(Math.abs(afstandKm(55.66, 12.60) - 4421) < 10);
  taet(qibla(51.507, -0.128), 119, 0.5, 'London');
  taet(qibla(40.713, -74.006), 58.5, 0.5, 'New York');
  taet(qibla(-6.2, 106.816), 295.1, 0.5, 'Jakarta');
  taet(qibla(24.47, 39.61), 176, 1, 'Medina');
});

test('misvisning følger World Magnetic Model 2025', () => {
  const d = new Date(2026, 11, 29);
  // Facit er regnet med npm-pakken geomagnetism 0.2.0
  for (const [lat, lon, facit] of [[55.66, 12.6, 5.314], [-41.3, 174.8, 23.318], [49.3, -123.1, 15.342],
    [21.42, 39.83, 3.499], [-33.9, 18.4, -26.819]]) taet(misvisning(lat, lon, d), facit, 0.05, `${lat},${lon}`);
});

test('telefonens retning', () => {
  taet(retningFraVinkler(0, 0, 0), 0, 0.01, 'fladt mod nord');
  taet(retningFraVinkler(270, 0, 0), 90, 0.01, 'fladt mod øst');
  for (const beta of [0, 30, 60, 80, 90, 110]) taet(retningFraVinkler(222, beta, 0), 138, 0.01, `beta ${beta}`);
  taet(retningFraVinkler(222, 20, 25), 138, 0.01, 'let vippet til siden');
  taet(retningFraVinkler(222, 0, 0, 90), 228, 0.01, 'på tværs');
});

test('ord for retning', () => {
  assert.equal(verdenshjoerne(138), 'جنوب شرقی');
  assert.equal(verdenshjoerne(359), 'شمال');
});
