import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA, DT_REFERENCIA } from '../../src/fisica/constantes';
import { maniobraAscensor, simular } from '../../src/fisica/simulador';
import { COLUMNAS_CSV, corridaACsv } from '../../src/app/simulacion/csv';

const serie = simular(CONFIG_REFERENCIA, maniobraAscensor(CONFIG_REFERENCIA), DT_REFERENCIA);

describe('exportación CSV de la corrida', () => {
  it('usa las columnas de headless y una fila por segundo, más el último estado', () => {
    const lineas = corridaACsv(serie).trim().split('\n');
    expect(lineas[0]).toBe(COLUMNAS_CSV.join(','));
    for (const l of lineas.slice(1)) expect(l.split(',')).toHaveLength(COLUMNAS_CSV.length);
    const tiempos = lineas.slice(1).map((l) => Number(l.split(',')[0]));
    expect(tiempos[0]).toBe(0);
    expect(tiempos[1]).toBeCloseTo(1, 6);
    expect(tiempos[tiempos.length - 1]).toBeCloseTo(serie[serie.length - 1]!.t, 2);
  });

  it('respeta los saltos de tiempo de una serie raleada (modo estable)', () => {
    const raleada = serie.filter((_, i) => i % 10 === 0); // un estado cada 0,5 s
    const tiempos = corridaACsv(raleada, 1).trim().split('\n').slice(1).map((l) => Number(l.split(',')[0]));
    for (let i = 1; i < tiempos.length - 1; i++) expect(tiempos[i]! - tiempos[i - 1]!).toBeCloseTo(1, 6);
  });

  it('con la serie vacía deja solo el encabezado', () => {
    expect(corridaACsv([])).toBe(COLUMNAS_CSV.join(',') + '\n');
  });
});
