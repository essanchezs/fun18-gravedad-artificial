import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA } from '../../src/fisica/constantes';
import { inerciaTotal } from '../../src/fisica/inercia';
import type { ConfigEstacion } from '../../src/fisica/tipos';
import { PARAMETROS, ajustarASI, conParametro, decimalesDe } from '../../src/app/controles/parametros';

const def = (clave: keyof ConfigEstacion) => PARAMETROS.find((p) => p.clave === clave)!;

describe('panel de parámetros (Tabla 5 del Avance 1)', () => {
  it('cubre exactamente los 14 parámetros de ConfigEstacion (13 de la Tabla 5 y el camión), sin repetir', () => {
    const claves = PARAMETROS.map((p) => p.clave).sort();
    expect(claves).toEqual(Object.keys(CONFIG_REFERENCIA).sort());
    expect(new Set(claves).size).toBe(14);
  });

  it('cada valor de referencia está dentro de su rango y cae exacto en el paso (ida y vuelta SI → mostrado → SI)', () => {
    for (const p of PARAMETROS) {
      const mostrado = p.aMostrado(CONFIG_REFERENCIA[p.clave]);
      expect(mostrado, `${p.clave} mínimo`).toBeGreaterThanOrEqual(p.min);
      expect(mostrado, `${p.clave} máximo`).toBeLessThanOrEqual(p.max);
      expect(ajustarASI(p, mostrado), p.clave).toBeCloseTo(CONFIG_REFERENCIA[p.clave], 9);
    }
  });

  it('la altitud se muestra en km, las masas grandes en kg con notación científica y todo se guarda en SI', () => {
    expect(def('h').aMostrado(400e3)).toBe(400);
    expect(ajustarASI(def('h'), 550)).toBe(550e3);
    for (const clave of ['M_aro', 'M_hub', 'm_radio', 'm_a', 'm_c'] as const) {
      expect(def(clave).unidad, clave).toBe('kg');
      expect(def(clave).cientifico, clave).toBe(true);
      expect(def(clave).aMostrado(3.0e5), clave).toBe(3.0e5);
    }
    expect(ajustarASI(def('M_aro'), 4.5e5)).toBe(4.5e5);
    expect(ajustarASI(def('m_a'), 4e4)).toBe(4e4);
    expect(ajustarASI(def('m_a'), 40_400)).toBe(4e4); // se ajusta al paso de 1×10³ kg
    // el tripulante sigue en kg normales: 80 kg no necesita potencia de diez
    expect(def('m_t').unidad).toBe('kg');
    expect(def('m_t').cientifico).toBeUndefined();
  });

  it('cada etiqueta del panel cambia la variable que dice y solo su parte de I (revisión del Avance 2)', () => {
    const porNombre = (texto: string) => PARAMETROS.find((p) => p.nombre.startsWith(texto))!;
    // Lo que el docente pidió revisar: que «Radio del aro» y «Radio del hub» no estén cruzados por detrás.
    expect(porNombre('Radio del aro').clave).toBe('R');
    expect(porNombre('Radio del hub').clave).toBe('r_hub');
    expect(porNombre('Masa del aro').clave).toBe('M_aro');
    expect(porNombre('Masa del hub').clave).toBe('M_hub');
    expect(porNombre('N.º de radios').clave).toBe('n');
    expect(porNombre('Masa por radio').clave).toBe('m_radio');

    const r_a = CONFIG_REFERENCIA.r_hub; // ascensor en el hub
    const antes = inerciaTotal(CONFIG_REFERENCIA, r_a);
    const cambia = (nombre: string, valorMostrado: number) => {
      const d = porNombre(nombre);
      return inerciaTotal(conParametro(CONFIG_REFERENCIA, d.clave, ajustarASI(d, valorMostrado)), r_a);
    };
    // Masa del aro: cambia solo el aro (aro + camión = M_aro·R²).
    const masaAro = cambia('Masa del aro', 4e5);
    expect(masaAro.aro + masaAro.camion).toBeGreaterThan(antes.aro + antes.camion);
    expect(masaAro.hub).toBe(antes.hub);
    expect(masaAro.radios).toBe(antes.radios);
    // Masa del hub: cambia solo el hub.
    const masaHub = cambia('Masa del hub', 1.2e5);
    expect(masaHub.hub).toBeGreaterThan(antes.hub);
    expect(masaHub.aro).toBe(antes.aro);
    expect(masaHub.radios).toBe(antes.radios);
    // N.º de radios: cambia solo los radios, en proporción a n.
    const seis = cambia('N.º de radios', 6);
    expect(seis.radios / antes.radios).toBeCloseTo(6 / CONFIG_REFERENCIA.n, 12);
    expect(seis.aro).toBe(antes.aro);
    expect(seis.hub).toBe(antes.hub);
    expect(seis.total).toBeGreaterThan(antes.total);
    // Radio del aro: el aro crece con R² y el hub no cambia.
    const radioAro = cambia('Radio del aro', 300);
    expect((radioAro.aro + radioAro.camion) / (antes.aro + antes.camion)).toBeCloseTo((300 / CONFIG_REFERENCIA.R) ** 2, 12);
    expect(radioAro.hub).toBe(antes.hub);
    // Radio del hub: el hub cambia y el aro no.
    const radioHub = cambia('Radio del hub', 20);
    expect(radioHub.hub).not.toBe(antes.hub);
    expect(radioHub.aro).toBe(antes.aro);
  });

  it('lo escrito se acota al rango, se ajusta al paso y n queda entero', () => {
    expect(ajustarASI(def('R'), 10)).toBe(def('R').min);
    expect(ajustarASI(def('R'), 9999)).toBe(def('R').max);
    expect(ajustarASI(def('R'), 240.4)).toBe(240);
    expect(ajustarASI(def('n'), 4.6)).toBe(5);
    expect(Number.isInteger(ajustarASI(def('n'), 6.2))).toBe(true);
    // sin ruido de punto flotante en pasos decimales
    expect(ajustarASI(def('h_t'), 1.83)).toBe(1.83);
    expect(ajustarASI(def('u'), 0.3)).toBe(0.3);
  });

  it('r_hub nunca puede alcanzar a R aunque se lleven los dos a sus extremos', () => {
    expect(def('r_hub').max).toBeLessThan(def('R').min);
  });

  it('con cualquier parámetro en sus extremos la librería sigue dando un estado finito', async () => {
    const { crearEstado, paso } = await import('../../src/fisica/simulador');
    for (const p of PARAMETROS) {
      for (const extremo of [p.min, p.max]) {
        const config = conParametro(CONFIG_REFERENCIA, p.clave, ajustarASI(p, extremo));
        let e = crearEstado(config);
        e = paso(e, 0.05, { tau: config.tau, r_a_objetivo: config.R, v_a: 2, u: 0 });
        expect(Number.isFinite(e.omega), `${p.clave}=${extremo}`).toBe(true);
        expect(Number.isFinite(e.I), `${p.clave}=${extremo}`).toBe(true);
      }
    }
  });

  it('conParametro devuelve una configuración nueva y no modifica la anterior', () => {
    const nueva = conParametro(CONFIG_REFERENCIA, 'tau', 5e6);
    expect(nueva.tau).toBe(5e6);
    expect(CONFIG_REFERENCIA.tau).toBe(4e6);
    expect(nueva).not.toBe(CONFIG_REFERENCIA);
  });

  it('decimalesDe da los decimales que pide cada paso', () => {
    expect(decimalesDe(1)).toBe(0);
    expect(decimalesDe(10)).toBe(0);
    expect(decimalesDe(0.5)).toBe(1);
    expect(decimalesDe(0.01)).toBe(2);
  });
});
