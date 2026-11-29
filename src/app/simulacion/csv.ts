// Exportación a CSV de la corrida en vivo (la que el docente explora en la consola).
//
// Usa las mismas columnas y el mismo formato que `pnpm headless` (scripts/headless.ts), para que
// ambos archivos se lean igual: una fila por segundo simulado, más el último estado. Sin DOM: la
// descarga vive en App.tsx; aquí solo se arma el texto, así que se prueba con Vitest.
import { g0 } from '../../fisica/constantes';
import type { Estado } from '../../fisica/tipos';

export const COLUMNAS_CSV = [
  't_s',
  'fase',
  'omega_rad_s',
  'omega_rpm',
  'alpha_rad_s2',
  'I_kg_m2',
  'L_kg_m2_s',
  'E_rot_J',
  'r_a_m',
  'v_a_m_s',
  'a_piso_m_s2',
  'a_piso_g',
  'gradiente_pct',
  'peso_t_N',
  'a_cor_m_s2',
  'apto',
  'violaciones',
] as const;

function fila(e: Estado): string {
  const num = (x: number, d = 6) => x.toFixed(d);
  return [
    num(e.t, 2),
    e.fase,
    num(e.omega),
    num((e.omega * 60) / (2 * Math.PI), 4),
    num(e.alpha, 9),
    e.I.toExponential(6),
    e.L.toExponential(6),
    e.E_rot.toExponential(6),
    num(e.r_a, 3),
    num(e.v_a, 3),
    num(e.a_piso, 4),
    num(e.a_piso / g0, 4),
    num(e.gradiente * 100, 4),
    num(e.peso_t, 2),
    num(e.a_cor, 6),
    e.dictamen.apto ? 'si' : 'no',
    e.dictamen.violaciones.map((v) => v.criterio).join(' ') || '-',
  ].join(',');
}

/** CSV de la serie: una fila cada `segundosPorFila` s simulados (como headless) y siempre el último estado. */
export function corridaACsv(serie: readonly Estado[], segundosPorFila = 1): string {
  const filas: Estado[] = [];
  let proxima = -Infinity;
  for (const e of serie) {
    if (e.t >= proxima - 1e-9) {
      filas.push(e);
      proxima = e.t + segundosPorFila;
    }
  }
  const ultimo = serie[serie.length - 1];
  if (ultimo && filas[filas.length - 1] !== ultimo) filas.push(ultimo);
  return [COLUMNAS_CSV.join(','), ...filas.map(fila)].join('\n') + '\n';
}
