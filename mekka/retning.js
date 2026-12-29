// Al regning: retning og afstand til Kaabaen, magnetisk misvisning og telefonens retning.
// Ingen DOM her, så det kan testes med `node --test`.
import { EPOKE, N, G, H, DG, DH } from './wmm.js';

const RAD = Math.PI / 180;
export const KAABA = { lat: 21.422487, lon: 39.826206 };

export const norm360 = d => ((d % 360) + 360) % 360;
/** Korteste vej mellem to retninger: -180..180. Positiv = til højre. */
export const vinkel = d => norm360(d + 180) - 180;

/** Retning til Kaabaen ad storcirklen, i grader fra geografisk nord. */
export function qibla(lat, lon) {
  const a = lat * RAD, b = KAABA.lat * RAD, l = (KAABA.lon - lon) * RAD;
  return norm360(Math.atan2(Math.sin(l) * Math.cos(b),
    Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(l)) / RAD);
}

export function afstandKm(lat1, lon1, lat2 = KAABA.lat, lon2 = KAABA.lon) {
  const s = Math.sin((lat2 - lat1) * RAD / 2), t = Math.sin((lon2 - lon1) * RAD / 2);
  const h = s * s + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * t * t;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Magnetisk misvisning: hvor mange grader magnetisk nord ligger øst for geografisk nord.
 * Ca. 5° i København, men over 20° fx i New Zealand og Sydafrika.
 */
export function misvisning(lat, lon, dato = new Date()) {
  const aar = dato.getFullYear() + dato.getMonth() / 12;
  const dt = Math.max(0, Math.min(7, aar - EPOKE)); // regn ikke længere frem, end modellen kan bære
  const A = 6378.137, E2 = 0.00669437999014, RE = 6371.2;
  const phi = Math.max(-89.99, Math.min(89.99, lat)) * RAD, lam = lon * RAD;
  const rc = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const p = rc * Math.cos(phi), z = rc * (1 - E2) * Math.sin(phi);
  const r = Math.hypot(p, z), c = z / r, s = p / r; // cos/sin af polafstanden
  const P = [1], D = [0];
  let x = 0, y = 0, ned = 0;
  for (let n = 1; n <= N; n++) {
    const kraft = (RE / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      const i = n * (n + 1) / 2 + m, i1 = i - n, i2 = i1 - n + 1;
      if (m === n) {
        const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
        P[i] = k * s * P[i1 - 1];
        D[i] = k * (s * D[i1 - 1] + c * P[i1 - 1]);
      } else {
        const k = Math.sqrt(n * n - m * m), q = Math.sqrt((n - 1) ** 2 - m * m);
        P[i] = ((2 * n - 1) * c * P[i1] - (q ? q * P[i2] : 0)) / k;
        D[i] = ((2 * n - 1) * (c * D[i1] - s * P[i1]) - (q ? q * D[i2] : 0)) / k;
      }
      const g = G[i] + dt * DG[i], h = H[i] + dt * DH[i];
      const co = Math.cos(m * lam), si = Math.sin(m * lam);
      x += kraft * (g * co + h * si) * D[i];
      y += kraft * (g * si - h * co) * m * P[i] / s;
      ned -= kraft * (n + 1) * (g * co + h * si) * P[i];
    }
  }
  const psi = Math.asin(c) - phi;
  return Math.atan2(y, x * Math.cos(psi) - ned * Math.sin(psi)) / RAD;
}

/**
 * Telefonens retning ud fra alpha/beta/gamma (Android).
 * Følger skærmens øverste kant, når telefonen ligger ned, og glider over i kameraets
 * retning, når den holdes lodret, så tallet ikke vender 180° undervejs.
 */
export function retningFraVinkler(alpha, beta, gamma, skaerm = 0) {
  const ca = Math.cos(alpha * RAD), sa = Math.sin(alpha * RAD);
  const cb = Math.cos(beta * RAD), sb = Math.sin(beta * RAD);
  const cg = Math.cos(gamma * RAD), sg = Math.sin(gamma * RAD);
  const co = Math.cos(skaerm * RAD), si = Math.sin(skaerm * RAD);
  const op = [ // skærmens "op" i øst, nord, op
    si * (ca * cg - sa * sb * sg) - co * cb * sa,
    si * (cg * sa + ca * sb * sg) + co * ca * cb,
    -si * cb * sg + co * sb];
  const bag = [-(ca * sg + cg * sa * sb), -(sa * sg - ca * cg * sb)];
  const t = Math.max(0, Math.min(1, (op[2] - 0.7) / 0.25)), v = t * t * (3 - 2 * t);
  return norm360(Math.atan2(op[0] * (1 - v) + bag[0] * v, op[1] * (1 - v) + bag[1] * v) / RAD);
}

const HJOERNER = ['شمال', 'شمال شرقی', 'شرق', 'جنوب شرقی', 'جنوب', 'جنوب غربی', 'غرب', 'شمال غربی'];
export const verdenshjoerne = d => HJOERNER[Math.round(norm360(d) / 45) % 8];
