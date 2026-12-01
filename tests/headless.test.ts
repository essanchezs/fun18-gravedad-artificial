// Ejecución headless reproducible y auditable (Entrega Final): los escenarios de
// src/fisica/escenarios.ts, sus verificaciones analíticas y el CSV de src/fisica/salida.ts.
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA as C, DT_REFERENCIA as DT } from '../src/fisica/constantes';
import { ESCENARIOS, verificar } from '../src/fisica/escenarios';
import { COLUMNAS_CSV, serieACsv, trabajoAcumulado } from '../src/fisica/salida';
import { simular } from '../src/fisica/simulador';

const correr = (nombre: string, dt = DT) => simular(ESCENARIOS[nombre]!.config, ESCENARIOS[nombre]!.maniobra, dt);

describe('escenarios headless', () => {
  it.each(Object.keys(ESCENARIOS))('«%s»: todas las verificaciones analíticas pasan', (nombre) => {
    const verificaciones = verificar(ESCENARIOS[nombre]!, correr(nombre));
    expect(verificaciones.length).toBeGreaterThanOrEqual(3);
    for (const v of verificaciones) expect(v.ok, `${v.nombre}: ${v.valor} > ${v.tolerancia}`).toBe(true);
  });

  it('las verificaciones detectan un modelo roto: si se altera L en un estado, falla la conservación', () => {
    const serie = correr('referencia');
    const k = serie.length - 10;
    const roto = serie.map((e, i) => (i === k ? { ...e, L: e.L * (1 + 1e-6) } : e));
    const fallas = verificar(ESCENARIOS.referencia!, roto).filter((v) => !v.ok);
    expect(fallas.map((v) => v.nombre)).toContain('sin torque: L constante (ascensor, camión, tripulante)');
  });

  it('«completo» termina con el ascensor en el hub, el camión detenido y el ω del encendido', () => {
    const serie = correr('completo');
    const final = serie[serie.length - 1]!;
    const tras = correr('encendido');
    expect(final.fase).toBe('final');
    expect(final.r_a).toBe(C.r_hub);
    expect(final.u_c).toBe(0);
    expect(final.phi_c).toBeCloseTo((5 * 180) / C.R, 6); // rodó 180 s a 5 m/s
    expect(final.omega / tras[tras.length - 1]!.omega).toBeCloseTo(1, 9);
    // Sin trabajo neto de los propulsores después del encendido, la energía vuelve a la del encendido.
    expect(final.E_rot / tras[tras.length - 1]!.E_rot).toBeCloseTo(1, 9);
  });
});

describe('CSV reproducible', () => {
  it('la misma corrida da exactamente el mismo texto, byte a byte', () => {
    expect(serieACsv(correr('completo'))).toBe(serieACsv(correr('completo')));
  });

  it('cada fila tiene todas las columnas y el tiempo avanza de a 1 s', () => {
    const lineas = serieACsv(correr('referencia')).trim().split('\n');
    expect(lineas[0]).toBe(COLUMNAS_CSV.join(','));
    for (const l of lineas.slice(1)) expect(l.split(',')).toHaveLength(COLUMNAS_CSV.length);
    const t = lineas.slice(1, 6).map((l) => Number(l.split(',')[0]));
    expect(t).toEqual([0, 1, 2, 3, 4]);
  });

  it('la columna W_tau_J permite auditar la energía: en el encendido W = E_rot', () => {
    const serie = correr('encendido');
    const W = trabajoAcumulado(serie);
    const i = serie.findIndex((e) => e.t >= C.t_enc - DT / 2);
    expect(Math.abs(W[i]! - serie[i]!.E_rot) / serie[i]!.E_rot).toBeLessThan(1e-9);
    // Con la serie raleada (como guarda la consola en modo continuo) el trabajo da lo mismo.
    const raleada = serie.filter((e, k) => k % 10 === 0 || k === i || serie[k - 1]?.tau !== e.tau);
    const Wr = trabajoAcumulado(raleada);
    const j = raleada.indexOf(serie[i]!);
    expect(Math.abs(Wr[j]! - W[i]!) / W[i]!).toBeLessThan(1e-12);
  });

  it('las 17 columnas del Avance 2 siguen primero y en el mismo orden', () => {
    expect(COLUMNAS_CSV.slice(0, 17)).toEqual([
      't_s', 'fase', 'omega_rad_s', 'omega_rpm', 'alpha_rad_s2', 'I_kg_m2', 'L_kg_m2_s', 'E_rot_J', 'r_a_m', 'v_a_m_s',
      'a_piso_m_s2', 'a_piso_g', 'gradiente_pct', 'peso_t_N', 'a_cor_m_s2', 'apto', 'violaciones',
    ]);
  });
});
