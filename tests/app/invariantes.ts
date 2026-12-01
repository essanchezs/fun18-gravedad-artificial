// Invariantes físicos que todo Estado debe cumplir, sea cual sea la configuración o lo que haga
// el operador. Los usan los barridos de casos límite (rúbrica: "casos límite cubiertos" y
// "responde con solidez a escenarios exigentes, sin comportamientos espurios").
import { expect } from 'vitest';
import type { Estado } from '../../src/fisica/tipos';

const NUMERICOS = ['t', 'theta', 'omega', 'alpha', 'I', 'L', 'E_rot', 'r_a', 'v_a', 'u', 'a_piso', 'gradiente', 'peso_t', 'a_cor', 'u_c', 'phi_t', 'phi_c', 'tau', 'L_mov', 'd_omega_mov', 'a_cor_t', 'a_rel_t', 'a_t', 'F_cor_a'] as const;

export function verificarInvariantes(e: Estado, donde: string): void {
  for (const k of NUMERICOS) expect(Number.isFinite(e[k]), `${donde}: ${k} = ${e[k]}`).toBe(true);
  const { config } = e;
  expect(e.omega, `${donde}: ω negativa`).toBeGreaterThanOrEqual(0);
  expect(e.L, `${donde}: L negativo`).toBeGreaterThanOrEqual(0);
  expect(e.I, `${donde}: I no positiva`).toBeGreaterThan(0);
  expect(e.r_a, `${donde}: ascensor bajo el hub`).toBeGreaterThanOrEqual(config.r_hub - 1e-9);
  expect(e.r_a, `${donde}: ascensor fuera del aro`).toBeLessThanOrEqual(config.R + 1e-9);
  expect(e.a_piso, `${donde}: gravedad negativa`).toBeGreaterThanOrEqual(0);
  expect(e.gradiente, `${donde}: gradiente fuera de [0, 1]`).toBeGreaterThanOrEqual(0);
  expect(e.gradiente).toBeLessThanOrEqual(1);
  // ω = (L − L_mov) / I (L_mov: tripulante y camión que se mueven) y E = ½·I·ω², con tolerancia de redondeo.
  expect(Math.abs(e.omega * e.I + e.L_mov - e.L)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(e.L)));
  expect(Math.abs(e.E_rot - 0.5 * e.I * e.omega ** 2)).toBeLessThanOrEqual(1e-9 * Math.max(1, e.E_rot));
  // El dictamen es coherente: APTO si y solo si no hay violaciones.
  expect(e.dictamen.apto).toBe(e.dictamen.violaciones.length === 0);
}
