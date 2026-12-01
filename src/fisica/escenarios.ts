// Escenarios fijos para la ejecución headless y sus verificaciones automáticas (Entrega Final).
//
// Un escenario es una configuración más una maniobra con tiempos fijos, así que su corrida es
// reproducible: con el mismo dt da siempre la misma serie, bit a bit. Cada escenario trae además
// las verificaciones que un auditor puede repetir sin abrir la consola: cada una compara un valor
// medido en la serie contra su solución analítica, con una tolerancia justificada.
import { CONFIG_REFERENCIA } from './constantes';
import { inerciaTotal } from './inercia';
import { trabajoAcumulado } from './salida';
import { maniobraAscensor, maniobraEncendido } from './simulador';
import type { ConfigEstacion, Estado, Maniobra } from './tipos';

export interface Escenario {
  readonly nombre: string;
  readonly descripcion: string;
  readonly config: ConfigEstacion;
  readonly maniobra: Maniobra;
}

export interface Verificacion {
  readonly nombre: string;
  readonly valor: number; // diferencia relativa medida [--]
  readonly tolerancia: number; // máxima aceptada [--]
  readonly ok: boolean;
}

/** Rapidez del camión de carga en el escenario completo [m/s]. */
const U_CAMION = 5;

/** Encendido, traslado del ascensor al aro, camión y tripulante en movimiento, y regreso al hub. */
function maniobraCompleta(c: ConfigEstacion): Maniobra {
  const t0 = c.t_enc;
  const reposoHub = { r_a_objetivo: c.r_hub, v_a: 0, u: 0, u_c: 0 };
  return [
    { t_inicio: 0, entradas: { tau: c.tau, ...reposoHub } },
    { t_inicio: t0, entradas: { tau: 0, ...reposoHub } },
    { t_inicio: t0 + 60, entradas: { tau: 0, r_a_objetivo: c.R, v_a: 2, u: 0, u_c: 0 } },
    { t_inicio: t0 + 240, entradas: { tau: 0, r_a_objetivo: c.R, v_a: 2, u: c.u, u_c: U_CAMION } },
    { t_inicio: t0 + 420, entradas: { tau: 0, r_a_objetivo: c.R, v_a: 2, u: 0, u_c: 0 } },
    { t_inicio: t0 + 480, entradas: { tau: 0, r_a_objetivo: c.r_hub, v_a: 2, u: 0, u_c: 0 } },
  ];
}

export const ESCENARIOS: Readonly<Record<string, Escenario>> = {
  referencia: {
    nombre: 'referencia',
    descripcion: 'Avance 1: encendido completo y, 60 s después, traslado de 20 t del hub al aro.',
    config: CONFIG_REFERENCIA,
    maniobra: maniobraAscensor(CONFIG_REFERENCIA),
  },
  encendido: {
    nombre: 'encendido',
    descripcion: 'Solo el encendido con torque constante (validación analítica 1 y 2).',
    config: CONFIG_REFERENCIA,
    maniobra: maniobraEncendido(CONFIG_REFERENCIA),
  },
  completo: {
    nombre: 'completo',
    descripcion:
      'Encendido; ascensor al aro; a los 240 s el camión rueda 20 t a 5 m/s y el tripulante camina 1,4 m/s, ' +
      'ambos a favor del giro; a los 420 s se detienen; a los 480 s la cabina vuelve a su radio y baja al hub.',
    config: CONFIG_REFERENCIA,
    maniobra: maniobraCompleta(CONFIG_REFERENCIA),
  },
};

const rel = (valor: number, esperado: number) => Math.abs(valor - esperado) / Math.max(Math.abs(esperado), 1e-300);
const verificacion = (nombre: string, valor: number, tolerancia: number): Verificacion => ({
  nombre,
  valor,
  tolerancia,
  ok: Number.isFinite(valor) && valor <= tolerancia,
});

/**
 * Verificaciones analíticas sobre la serie de un escenario. Las tolerancias son las mismas de las
 * pruebas (tests/simulador.test.ts): 1e-9 donde el integrador es exacto (torque constante) y
 * 1e-12 para la conservación de L, que sin torque solo puede variar por redondeo.
 */
export function verificar(escenario: Escenario, serie: readonly Estado[]): Verificacion[] {
  const c = escenario.config;
  const res: Verificacion[] = [];

  // 1. Encendido: ω = α·t y τ·θ = E_rot, con α = τ/I (I constante: el ascensor está en el hub).
  const finEncendido = serie.find((e) => e.t >= c.t_enc - 1e-6 && e.tau === 0);
  const ultimoConTorque = finEncendido ? serie[serie.indexOf(finEncendido) - 1] : undefined;
  if (ultimoConTorque && ultimoConTorque.tau > 0) {
    const alpha = c.tau / inerciaTotal(c, c.r_hub).total;
    res.push(verificacion('encendido: ω = α·t', rel(ultimoConTorque.omega, alpha * ultimoConTorque.t), 1e-9));
    const W = trabajoAcumulado(serie)[serie.indexOf(ultimoConTorque)]!;
    res.push(verificacion('encendido: W = τ·Δθ = ΔE_rot', rel(W, ultimoConTorque.E_rot), 1e-9));
  }

  // 2. Conservación de L desde que se apagan los propulsores, pase lo que pase sobre la estación.
  const sinTorque = serie.filter((e) => e.t > c.t_enc && e.tau === 0);
  if (sinTorque.length > 1) {
    const Ls = sinTorque.map((e) => e.L);
    const deriva = (Math.max(...Ls) - Math.min(...Ls)) / Math.abs(Ls[0]!);
    res.push(verificacion('sin torque: L constante (ascensor, camión, tripulante)', deriva, 1e-12));
  }

  // 3. En cada estado, ω = (L − L_mov) / I: el modelo es coherente consigo mismo.
  const peor = Math.max(...serie.map((e) => rel(e.omega * e.I + e.L_mov, e.L)).filter((x) => Number.isFinite(x) && x > 0), 0);
  res.push(verificacion('todos los estados: I·ω + L_mov = L', peor, 1e-12));

  // 4. Camión: cuando empieza a rodar, ω baja exactamente m_a·r_a·u_c/I (+ el aporte del tripulante).
  const i = serie.findIndex((e) => e.u_c !== 0);
  if (i > 0) {
    const antes = serie[i - 1]!;
    const e = serie[i]!;
    const esperado = antes.omega - (c.m_a * e.r_a * e.u_c + c.m_t * c.R * e.u) / e.I;
    res.push(verificacion('camión: Δω = −(m_a·R·u_c + m_t·R·u)/I', rel(e.omega, esperado), 1e-12));
  }

  // 5. Descomposición (solo si en el escenario alguien camina) del peso del tripulante: ω²R + 2ωu + u²/R = (ωR + u)²/R en toda la serie.
  const peorPeso = Math.max(
    ...serie.map((e) => (e.u === 0 ? 0 : rel(e.a_t, (e.omega * c.R + e.u) ** 2 / c.R))),
    0,
  );
  if (serie.some((e) => e.u !== 0)) res.push(verificacion('tripulante: ω²R + 2ωu + u²/R = (ωR + u)²/R', peorPeso, 1e-12));

  return res;
}
