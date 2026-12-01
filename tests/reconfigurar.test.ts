// Pruebas de reconfigurar(): parámetros en vivo de la Entrega Final.
//
// Cambiar un parámetro no aplica torque, así que el momento angular L se conserva y ω se
// despeja con la inercia de la configuración nueva.
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA, DT_REFERENCIA } from '../src/fisica/constantes';
import { maniobraEncendido, reconfigurar, simular } from '../src/fisica/simulador';

describe('reconfigurar: parámetros en vivo', () => {
  const enCrucero = () => {
    const serie = simular(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), DT_REFERENCIA);
    return serie[serie.length - 1]!;
  };

  it('conserva t, θ y L, y despeja ω con la inercia nueva', () => {
    const antes = enCrucero();
    const despues = reconfigurar(antes, { ...CONFIG_REFERENCIA, n: CONFIG_REFERENCIA.n + 2 });
    expect(despues.t).toBe(antes.t);
    expect(despues.theta).toBe(antes.theta);
    expect(despues.L).toBe(antes.L);
    expect(despues.I).toBeGreaterThan(antes.I); // más radios, más inercia
    expect(despues.omega).toBeLessThan(antes.omega); // mismo L con más I: gira más lento
    expect(despues.I * despues.omega).toBeCloseTo(antes.L, 0);
  });

  it('con la misma configuración devuelve el mismo estado', () => {
    const antes = enCrucero();
    expect(reconfigurar(antes, antes.config)).toEqual(antes);
  });

  it('acota el ascensor al nuevo rango [r_hub, R]', () => {
    const antes = enCrucero(); // ascensor en el hub
    const despues = reconfigurar(antes, { ...CONFIG_REFERENCIA, r_hub: CONFIG_REFERENCIA.r_hub + 5 });
    expect(despues.r_a).toBe(CONFIG_REFERENCIA.r_hub + 5);
  });
});
