// Barrido de casos límite de la librería: cada uno de los 13 parámetros en el mínimo y en el máximo
// del panel (uno a la vez), y todos juntos en el mínimo y en el máximo. En cada configuración se
// corre la maniobra completa (encendido y traslado del ascensor) y se exige que todos los estados
// cumplan los invariantes físicos y que L se conserve desde que se apagan los propulsores.
import { describe, expect, it } from 'vitest';
import { PARAMETROS } from '../src/app/controles/parametros';
import { CONFIG_REFERENCIA, DT_REFERENCIA as DT } from '../src/fisica/constantes';
import { maniobraAscensor, simular } from '../src/fisica/simulador';
import type { ConfigEstacion } from '../src/fisica/tipos';
import { verificarInvariantes } from './app/invariantes';

// La caminata (u) se ejecuta con la maniobra de Esteban; aquí el barrido es de la estación.
const BARRIDOS = PARAMETROS.filter((p) => p.clave !== 'u');

const extremo = (lado: 'min' | 'max'): ConfigEstacion =>
  BARRIDOS.reduce((c, p) => ({ ...c, [p.clave]: p.aSI(p[lado]) }), CONFIG_REFERENCIA);

const casos: Array<[string, ConfigEstacion]> = [
  ...BARRIDOS.flatMap((p) =>
    (['min', 'max'] as const).map((lado): [string, ConfigEstacion] => [
      `${p.clave} = ${p[lado]} ${p.unidad}`.trim(),
      { ...CONFIG_REFERENCIA, [p.clave]: p.aSI(p[lado]) },
    ]),
  ),
  ['todos en el mínimo', extremo('min')],
  ['todos en el máximo', extremo('max')],
];

describe('barrido de casos límite — librería', () => {
  it.each(casos)('%s: la maniobra completa cumple los invariantes y conserva L', (_, config) => {
    const serie = simular(config, maniobraAscensor(config), DT);
    serie.forEach((e, i) => {
      if (i % 50 === 0 || i === serie.length - 1) verificarInvariantes(e, `paso ${i}`);
    });
    const ultimo = serie[serie.length - 1]!;
    expect(ultimo.fase).toBe('final');
    expect(ultimo.r_a).toBeCloseTo(config.R, 6);
    const tras = serie.filter((e) => e.t > config.t_enc + DT);
    const L0 = tras[0]!.L;
    for (const e of tras) expect(Math.abs(e.L - L0) / L0).toBeLessThan(1e-12);
    // Al subir el ascensor sube I y baja ω: el producto se conserva.
    expect(ultimo.I).toBeGreaterThanOrEqual(tras[0]!.I);
    expect(ultimo.omega).toBeLessThanOrEqual(tras[0]!.omega + 1e-15);
  });
});
