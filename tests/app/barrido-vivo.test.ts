// Barrido de casos límite de la consola en vivo (exploración dirigida por el docente): secuencias
// largas y deterministas de acciones del operador a mitad de corrida, mezclando parámetros en
// sus extremos, órdenes al ascensor (incluso durante el encendido y a mitad de un traslado),
// propulsores (acelerar, frenar hasta ω = 0, apagar) y avances grandes como los del factor 200×.
// En cada momento el estado debe cumplir los invariantes físicos, L solo debe cambiar por τ·Δt,
// y la serie debe ir hacia adelante en el tiempo.
import { describe, expect, it } from 'vitest';
import { PARAMETROS } from '../../src/app/controles/parametros';
import {
  avanzar,
  crearCorrida,
  ordenarAscensor,
  ordenarPropulsores,
  reconfigurarCorrida,
  torqueVigente,
  type Corrida,
} from '../../src/app/simulacion/corrida';
import { CONFIG_REFERENCIA } from '../../src/fisica/constantes';
import { maniobraEncendido } from '../../src/fisica/simulador';
import type { ConfigEstacion } from '../../src/fisica/tipos';
import { verificarInvariantes } from './invariantes';

/** Generador determinista: cada semilla reproduce exactamente la misma exploración. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const AJUSTABLES = PARAMETROS.filter((p) => p.clave !== 'u');

function configAlAzar(r: () => number, base: ConfigEstacion): ConfigEstacion {
  const p = AJUSTABLES[Math.floor(r() * AJUSTABLES.length)]!;
  // Extremos con más probabilidad: ahí es donde se rompen los simuladores.
  const x = r();
  const mostrado = x < 0.35 ? p.min : x < 0.7 ? p.max : p.min + r() * (p.max - p.min);
  const valor = p.entero ? Math.round(mostrado) : mostrado;
  return { ...base, [p.clave]: p.aSI(valor) };
}

function explorar(semilla: number, acciones: number): void {
  const r = azar(semilla);
  let c: Corrida = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { continua: true });
  c = avanzar(c, 1);
  for (let i = 0; i < acciones; i++) {
    const antes = c.estado;
    const tau = torqueVigente(c);
    const x = r();
    if (x < 0.3) {
      const config = configAlAzar(r, c.config);
      c = reconfigurarCorrida(c, config, maniobraEncendido(config));
      // Cambiar un parámetro no aplica torque: L se conserva exactamente.
      expect(c.estado.L).toBe(antes.L);
      expect(c.estado.t).toBe(antes.t);
    } else if (x < 0.55) {
      const destino = r() < 0.5 ? c.config.R : c.config.r_hub;
      c = ordenarAscensor(c, r() < 0.15 ? destino * 10 : destino, 0.5 + r() * 4);
    } else if (x < 0.75) {
      const y = r();
      c = ordenarPropulsores(c, y < 0.4 ? c.config.tau : y < 0.8 ? -c.config.tau : 0);
    } else {
      // Avance grande: factor 200× durante varios cuadros (200 s simulados = 4000 pasos).
      const pasos = Math.floor(r() * 4000);
      c = avanzar(c, pasos);
      if (tau === 0 && torqueVigente(c) === 0) {
        expect(Math.abs(c.estado.L - antes.L)).toBeLessThanOrEqual(1e-9 * Math.max(1, antes.L));
      }
      expect(c.estado.t).toBeGreaterThanOrEqual(antes.t);
    }
    verificarInvariantes(c.estado, `semilla ${semilla}, acción ${i}`);
  }
  // La serie completa también cumple los invariantes y nunca retrocede en el tiempo.
  c.serie.forEach((e, i) => {
    if (i > 0) expect(e.t).toBeGreaterThanOrEqual(c.serie[i - 1]!.t);
    if (i % 200 === 0) verificarInvariantes(e, `semilla ${semilla}, serie ${i}`);
  });
  expect(c.terminada).toBe(false); // el modo continuo nunca se detiene solo
}

describe('barrido de casos límite — consola en vivo', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('exploración al azar reproducible, semilla %i', (semilla) => {
    explorar(semilla, 120);
  });

  it('frenar hasta detenerse con el ascensor en movimiento no invierte el giro', () => {
    let c = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { continua: true });
    c = avanzar(c, 2000);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 4);
    c = ordenarPropulsores(c, -CONFIG_REFERENCIA.tau * 3);
    c = avanzar(c, 40000);
    verificarInvariantes(c.estado, 'frenado total');
    expect(c.estado.omega).toBe(0);
    expect(c.estado.r_a).toBeCloseTo(CONFIG_REFERENCIA.R, 6);
  });

  it('achicar el aro por debajo del ascensor lo deja en el aro nuevo, sin perder L', () => {
    let c = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { continua: true });
    c = avanzar(c, 25000);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 4);
    c = avanzar(c, 2000);
    const L = c.estado.L;
    const chico = { ...CONFIG_REFERENCIA, R: 60 };
    c = reconfigurarCorrida(c, chico, maniobraEncendido(chico));
    expect(c.estado.r_a).toBeLessThanOrEqual(60);
    expect(c.estado.L).toBe(L);
    c = avanzar(c, 4000);
    verificarInvariantes(c.estado, 'aro achicado');
  });
});
