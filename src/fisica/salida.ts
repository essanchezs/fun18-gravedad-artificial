// Artefacto de salida auditable: la serie de estados como CSV (Entrega Final).
//
// Vive en la librería porque la consigna pide que la ejecución headless de la librería produzca el
// CSV: `pnpm headless` (scripts/headless.ts) y el botón «Exportar CSV» de la consola usan esta misma
// función, así que los dos archivos tienen las mismas columnas y el mismo formato. Es texto puro, sin
// Node ni DOM, y determinista: la misma serie da siempre los mismos bytes.
import { g0 } from './constantes';
import type { Estado } from './tipos';

/**
 * Columnas del CSV, en SI salvo las marcadas (rpm, g, %). Las 17 primeras son las del Avance 2;
 * las siguientes se agregaron en la Entrega Final, al final para no correr las anteriores.
 */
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
  // Entrega Final
  'tau_N_m',
  'W_tau_J',
  'u_m_s',
  'u_c_m_s',
  'phi_c_rad',
  'L_mov_kg_m2_s',
  'd_omega_mov_rad_s',
  'a_cor_t_m_s2',
  'a_rel_t_m_s2',
  'a_t_m_s2',
  'F_cor_a_N',
] as const;

/**
 * Trabajo acumulado de los propulsores, W = Σ τ·Δθ [J], para cada estado de la serie.
 * Permite auditar el balance de energía: en el encendido W tiene que coincidir con E_rot.
 * Cada estado guarda el τ del paso que lo produjo; en una serie raleada el τ es constante entre
 * dos estados guardados (cada cambio de fase se guarda), así que la suma sigue siendo exacta.
 */
export function trabajoAcumulado(serie: readonly Estado[]): number[] {
  const W: number[] = [];
  let acumulado = 0;
  serie.forEach((e, i) => {
    if (i > 0) acumulado += e.tau * (e.theta - serie[i - 1]!.theta);
    W.push(acumulado);
  });
  return W;
}

/**
 * Trabajo acumulado del mecanismo que traslada el ascensor sobre el aro [J], para cada estado
 * de la serie (Entrega Final: balance energético del ascensor).
 *
 * Durante el traslado no hay torque externo (τ = 0), así que trabajoAcumulado() no reporta nada:
 * toda la energía la mueve el ascensor. Como L = I·ω se conserva, subir masa aumenta I y, por
 * E_rot = L²/(2I), la energía rotacional baja sola. Derivando E_rot respecto a r_a a L constante,
 * con I(r_a) = I₀ + m_a·r_a² (I₀ es todo lo demás, fijo mientras solo se mueve el ascensor):
 *
 *   dE_rot/dr_a = −L²/(2I²) · dI/dr_a = −(L/I)²·m_a·r_a = −ω²·m_a·r_a
 *
 * Es una identidad exacta, no una aproximación: integrarla y compararla contra ΔE_rot es el
 * balance de energía que pide la consigna — confirma que no se pierde ni aparece energía de la nada.
 * Se integra con la regla del trapecio, igual que θ en paso(), así el error es el mismo O(dt²).
 */
export function trabajoAscensor(serie: readonly Estado[]): number[] {
  const W: number[] = [];
  let acumulado = 0;
  serie.forEach((e, i) => {
    if (i > 0) {
      const prev = serie[i - 1]!;
      const m = (prev.config.m_a + e.config.m_a) / 2; // por si cambia en vivo a mitad del traslado
      const fPrev = prev.omega * prev.omega * prev.r_a;
      const fAhora = e.omega * e.omega * e.r_a;
      acumulado += -0.5 * m * (fPrev + fAhora) * (e.r_a - prev.r_a);
    }
    W.push(acumulado);
  });
  return W;
}

function fila(e: Estado, W: number): string {
  const num = (x: number, d = 6) => x.toFixed(d);
  const exp = (x: number) => x.toExponential(6);
  return [
    num(e.t, 2),
    e.fase,
    num(e.omega),
    num((e.omega * 60) / (2 * Math.PI), 4),
    num(e.alpha, 9),
    exp(e.I),
    exp(e.L),
    exp(e.E_rot),
    num(e.r_a, 3),
    num(e.v_a, 3),
    num(e.a_piso, 4),
    num(e.a_piso / g0, 4),
    num(e.gradiente * 100, 4),
    num(e.peso_t, 2),
    num(e.a_cor, 6),
    e.dictamen.apto ? 'si' : 'no',
    e.dictamen.violaciones.map((v) => v.criterio).join(' ') || '-',
    exp(e.tau),
    exp(W),
    num(e.u, 3),
    num(e.u_c, 3),
    num(e.phi_c, 6),
    exp(e.L_mov),
    exp(e.d_omega_mov),
    num(e.a_cor_t, 6),
    num(e.a_rel_t, 6),
    num(e.a_t, 4),
    num(e.F_cor_a, 2),
  ].join(',');
}

/**
 * CSV de la serie: una fila cada `segundosPorFila` s simulados y siempre el último estado.
 * El trabajo W se acumula con todos los estados, no solo con las filas que se escriben.
 */
export function serieACsv(serie: readonly Estado[], segundosPorFila = 1): string {
  const W = trabajoAcumulado(serie);
  const indices: number[] = [];
  let proxima = -Infinity;
  serie.forEach((e, i) => {
    if (e.t >= proxima - 1e-9) {
      indices.push(i);
      proxima = e.t + segundosPorFila;
    }
  });
  const ultimo = serie.length - 1;
  if (ultimo >= 0 && indices[indices.length - 1] !== ultimo) indices.push(ultimo);
  return [COLUMNAS_CSV.join(','), ...indices.map((i) => fila(serie[i]!, W[i]!))].join('\n') + '\n';
}
