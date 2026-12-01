// Núcleo del bucle de la consola: avanza una corrida de a poco, cuadro por cuadro.
//
// `simular()` de la librería corre una maniobra completa de una sola vez (es lo que usa el
// headless). La consola necesita lo mismo pero en pedazos: en cada cuadro de animación hace
// k llamadas a `paso()` (Avance 1, sección 6.1 y Figura 3). Este módulo aplica exactamente
// las mismas reglas que `simular()`: qué entrada rige en cada instante, cuándo termina y
// qué estado lleva la fase 'final'. Así la consola y el headless producen la misma serie,
// estado por estado, y el dictamen que se ve es el mismo que se comprueba sin interfaz
// (tests/app/corrida.test.ts lo verifica).
//
// No usa el DOM ni requestAnimationFrame: eso vive en useSimulacion.ts.
import { DT_REFERENCIA } from '../../fisica/constantes';
import { enElAro, esEstadoFinal } from '../../fisica/simulador';
import type { ConfigEstacion, Entradas, Estado, Maniobra } from '../../fisica/tipos';
import { motorReal, type Motor } from './motor';

/** Mismo tope que `simular()` [s], para que una corrida siempre termine. */
export const T_MAX_CORRIDA = 1e4;
/**
 * En modo continuo se guarda en la serie un estado cada este intervalo [s] simulados, más cada cambio
 * de fase (la física sigue integrando cada dt). Así la memoria no crece paso a paso aunque la consola
 * quede corriendo a 200× con los propulsores o el ascensor activos. Es el mismo intervalo con el que
 * se dibujan las gráficas (INTERVALO_MUESTRA) y más fino que el CSV (una fila por segundo).
 */
export const INTERVALO_SERIE = 0.5;

export interface Corrida {
  readonly config: ConfigEstacion;
  /**
   * Maniobra que se ejecuta, ordenada por t_inicio: la base (el encendido) combinada con las
   * órdenes en vivo del operador (ver componerManiobra).
   */
  readonly maniobra: Maniobra;
  /** Plan base de la corrida (el encendido), ordenado por t_inicio. */
  readonly base: Maniobra;
  /** Órdenes en vivo del operador (ascensor y propulsores), en el orden en que se dieron. */
  readonly ordenes: readonly Orden[];
  /** Paso de tiempo simulado [s]. */
  readonly dt: number;
  /** Tiempo simulado máximo [s]. */
  readonly tMax: number;
  /**
   * Serie completa de estados desde t = 0. Crece en el lugar para no copiar decenas de miles
   * de estados por cuadro; los Estados en sí nunca se modifican.
   */
  readonly serie: readonly Estado[];
  /** Último estado tal como lo devolvió el motor (sin la marca de fase 'final'). */
  readonly estado: Estado;
  /** true cuando se alcanzó el estado final estable o tMax. En modo continuo solo con tMax. */
  readonly terminada: boolean;
  /**
   * Modo continuo (consola): la corrida no se detiene al llegar al estado estable, sigue
   * girando hasta que el operador la pausa. Sin él se comporta exactamente como simular().
   */
  readonly continua: boolean;
  /** true si la estación está en su estado estable (ya rigió la última entrada y α = 0, v_a = 0). */
  readonly estable: boolean;
}

/** Orden en vivo del operador: llevar el ascensor a r_a_objetivo [m] con rapidez v_a [m/s] desde t_inicio [s]. */
export interface OrdenAscensor {
  readonly tipo: 'ascensor';
  readonly t_inicio: number;
  readonly r_a_objetivo: number;
  readonly v_a: number;
}

/**
 * Orden en vivo a los propulsores: desde t_inicio [s] aplican el torque tau [N·m]
 * (+ acelera el giro, − lo frena, 0 apagados) hasta la siguiente orden de propulsores.
 */
export interface OrdenPropulsor {
  readonly tipo: 'propulsor';
  readonly t_inicio: number;
  readonly tau: number;
}

/** Orden en vivo al tripulante: caminar sobre el aro con rapidez u [m/s] (+ a favor del giro, 0 se detiene). */
export interface OrdenCaminata {
  readonly tipo: 'caminata';
  readonly t_inicio: number;
  readonly u: number;
}

/**
 * Orden en vivo a la carga: la cabina del ascensor rueda por el riel del aro con rapidez u_c [m/s]
 * (+ a favor del giro, 0 se detiene). La librería solo la mueve si el ascensor está quieto en el aro.
 */
export interface OrdenCarga {
  readonly tipo: 'carga';
  readonly t_inicio: number;
  readonly u_c: number;
}

export type Orden = OrdenAscensor | OrdenPropulsor | OrdenCaminata | OrdenCarga;

export interface OpcionesCorrida {
  readonly motor?: Motor;
  readonly dt?: number;
  readonly tMax?: number;
  readonly continua?: boolean;
}

/** Entradas por defecto cuando todavía no rige ninguna: estación en reposo, igual que simular(). */
function reposo(estado: Estado): Entradas {
  return { tau: 0, r_a_objetivo: estado.r_a, v_a: 0, u: 0 };
}

/** La entrada de la maniobra que rige en t [s], con la tolerancia de medio paso de simular(). */
export function entradasVigentes(maniobra: Maniobra, estado: Estado, dt: number): Entradas {
  const ahora = estado.t + dt / 2;
  const vigente = maniobra.filter((p) => p.t_inicio <= ahora).pop();
  return vigente?.entradas ?? reposo(estado);
}

/**
 * Combina el plan base con las órdenes del operador en una sola maniobra.
 * - Una orden de ascensor cambia solo el destino y la rapidez del ascensor.
 * - Una orden de propulsores cambia solo el torque.
 * Lo demás sigue lo que rige en la base en ese momento, así una orden de ascensor durante el
 * encendido no lo corta. Las entradas de la base que empiezan después de una orden heredan lo
 * que esa orden fijó: el ascensor no vuelve solo al hub al terminar el encendido, y una vez que
 * el operador toma los propulsores, el fin programado del encendido ya no los apaga.
 */
export function componerManiobra(base: Maniobra, ordenes: readonly Orden[], dt: number): Maniobra {
  if (ordenes.length === 0) return base;
  type Evento = { t: number; esOrden: boolean; i: number };
  const eventos: Evento[] = [
    ...base.map((p, i) => ({ t: p.t_inicio, esOrden: false, i })),
    ...ordenes.map((o, i) => ({ t: o.t_inicio, esOrden: true, i })),
  ].sort((a, b) => a.t - b.t || Number(a.esOrden) - Number(b.esOrden) || a.i - b.i);

  let destino: OrdenAscensor | null = null;
  let empuje: OrdenPropulsor | null = null;
  let caminata: OrdenCaminata | null = null;
  let carga: OrdenCarga | null = null;
  const aplicar = (entradas: Entradas): Entradas => ({
    ...entradas,
    ...(destino ? { r_a_objetivo: destino.r_a_objetivo, v_a: destino.v_a } : {}),
    ...(empuje ? { tau: empuje.tau } : {}),
    ...(caminata ? { u: caminata.u } : {}),
    ...(carga ? { u_c: carga.u_c } : {}),
  });

  return eventos.map((ev) => {
    if (!ev.esOrden) {
      const p = base[ev.i]!;
      return destino || empuje ? { t_inicio: p.t_inicio, entradas: aplicar(p.entradas) } : p;
    }
    const o = ordenes[ev.i]!;
    if (o.tipo === 'ascensor') {
      destino = o;
      // Mover el ascensor detiene la carga: no vuelve a rodar sola cuando la cabina regrese al aro.
      if (carga && carga.u_c !== 0) carga = { tipo: 'carga', t_inicio: o.t_inicio, u_c: 0 };
    } else if (o.tipo === 'propulsor') empuje = o;
    else if (o.tipo === 'caminata') caminata = o;
    else carga = o;
    const enBase = base.filter((p) => p.t_inicio <= o.t_inicio + dt / 2).pop()?.entradas;
    const sinOrdenes: Entradas = {
      tau: enBase?.tau ?? 0,
      u: enBase?.u ?? 0,
      r_a_objetivo: enBase?.r_a_objetivo ?? 0,
      v_a: enBase?.v_a ?? 0,
    };
    return { t_inicio: o.t_inicio, entradas: aplicar(sinOrdenes) };
  });
}

function ultimoInicio(maniobra: Maniobra): number {
  return maniobra.length > 0 ? maniobra[maniobra.length - 1]!.t_inicio : 0;
}

export function crearCorrida(config: ConfigEstacion, maniobra: Maniobra, opciones: OpcionesCorrida = {}): Corrida {
  const motor = opciones.motor ?? motorReal;
  const estado = motor.crearEstado(config);
  const continua = opciones.continua ?? false;
  const base = [...maniobra].sort((a, b) => a.t_inicio - b.t_inicio);
  return {
    config,
    maniobra: base,
    base,
    ordenes: [],
    dt: opciones.dt ?? DT_REFERENCIA,
    tMax: opciones.tMax ?? (continua ? Number.POSITIVE_INFINITY : T_MAX_CORRIDA),
    serie: [estado],
    estado,
    terminada: false,
    continua,
    estable: false,
  };
}

/**
 * Avanza hasta `pasos` llamadas a `paso()`, o menos si la corrida termina antes.
 * Al terminar, el último estado de la serie lleva fase 'final', como en simular().
 */
export function avanzar(corrida: Corrida, pasos: number, motor: Motor = motorReal): Corrida {
  if (corrida.terminada || pasos <= 0) return corrida;
  const serie = corrida.serie as Estado[];
  const { dt, maniobra, tMax, continua } = corrida;
  const inicioUltimo = ultimoInicio(maniobra);
  let estado = corrida.estado;
  let terminada = false;
  let estable = corrida.estable;

  for (let i = 0; i < pasos; i++) {
    if (estado.t >= tMax) {
      terminada = true;
      break;
    }
    const ahora = estado.t + dt / 2;
    estado = motor.paso(estado, dt, entradasVigentes(maniobra, estado, dt));
    estable = inicioUltimo <= ahora && esEstadoFinal(estado);
    if (!continua) {
      serie.push(estado);
      if (estable) {
        terminada = true;
        break;
      }
      continue;
    }
    // Modo continuo: nunca se detiene por el estado estable, y guarda un estado cada INTERVALO_SERIE s
    // o cuando cambia la fase (inicio y fin del encendido, del frenado o de un traslado).
    const ultimo = serie[serie.length - 1]!;
    if (estado.fase !== ultimo.fase || estado.t - ultimo.t >= INTERVALO_SERIE - 1e-9) serie.push(estado);
  }
  if (estado.t >= tMax) terminada = true;
  if (terminada) {
    if (serie[serie.length - 1] !== estado) serie.push(estado);
    serie[serie.length - 1] = { ...estado, fase: 'final' };
  }
  return { ...corrida, serie, estado, terminada, estable };
}

/**
 * Parámetros en vivo: aplica una configuración nueva a mitad de corrida sin reiniciar.
 * El estado actual se recalcula con la librería conservando L (ver reconfigurar()). La maniobra
 * base (el encendido) se reemplaza por la de la configuración nueva, así un cambio de τ o de
 * t_enc rige desde ahora; las órdenes que el operador ya dio se conservan y se vuelven a componer. La serie anterior no
 * se toca: lo ya simulado queda como se simuló.
 */
export function reconfigurarCorrida(
  corrida: Corrida,
  config: ConfigEstacion,
  base: Maniobra,
  motor: Motor = motorReal,
): Corrida {
  const baseOrdenada = [...base].sort((a, b) => a.t_inicio - b.t_inicio);
  const maniobra = componerManiobra(baseOrdenada, corrida.ordenes, corrida.dt);
  const estado = motor.reconfigurar(corrida.estado, config);
  const serie = corrida.serie as Estado[];
  if (corrida.terminada) serie[serie.length - 1] = corrida.estado; // se quita la marca 'final': la corrida sigue
  serie.push(estado);
  return { ...corrida, config, base: baseOrdenada, maniobra, serie, estado, terminada: false, estable: false };
}

/** El estado que se muestra: el último de la serie (con la fase 'final' si ya terminó). */
export function estadoVisible(corrida: Corrida): Estado {
  // En modo continuo la serie puede ir raleada: se muestra el estado real más reciente.
  if (corrida.continua && !corrida.terminada) return corrida.estado;
  return corrida.serie[corrida.serie.length - 1]!;
}

/**
 * true si el operador puede ordenar un traslado del ascensor ahora. Se puede en cualquier momento
 * de la corrida, también durante el encendido o con el ascensor en movimiento (retroalimentación
 * del Avance 2: mover el ascensor mientras corre); solo hace falta haberla iniciado.
 */
export function puedeOrdenarAscensor(corrida: Corrida): boolean {
  return corrida.estado.t > 0;
}

/**
 * Orden en vivo del operador: trasladar el ascensor a r_a_objetivo [m] con rapidez v_a [m/s]
 * desde el siguiente paso. Si la corrida ya había terminado, se reanuda y vuelve a terminar
 * sola cuando la estación recupera un giro constante después del traslado.
 */
export function ordenarAscensor(corrida: Corrida, r_a_objetivo: number, v_a: number): Corrida {
  if (!puedeOrdenarAscensor(corrida)) return corrida;
  return agregarOrden(corrida, { tipo: 'ascensor', t_inicio: corrida.estado.t, r_a_objetivo, v_a });
}

/**
 * Orden en vivo a los propulsores: aplicar el torque tau [N·m] desde el siguiente paso
 * (+ acelera, − frena, 0 apaga). La física la hace la librería: L cambia por τ·dt y el
 * frenado se detiene en ω = 0 sin invertir el giro.
 */
export function ordenarPropulsores(corrida: Corrida, tau: number): Corrida {
  if (!puedeOrdenarAscensor(corrida)) return corrida;
  return agregarOrden(corrida, { tipo: 'propulsor', t_inicio: corrida.estado.t, tau });
}

/** Orden en vivo al tripulante: caminar con rapidez u [m/s] (+ a favor del giro, − en contra, 0 se detiene). */
export function ordenarCaminata(corrida: Corrida, u: number): Corrida {
  if (!puedeOrdenarAscensor(corrida)) return corrida;
  return agregarOrden(corrida, { tipo: 'caminata', t_inicio: corrida.estado.t, u });
}

/** true si la carga puede rodar ahora: el ascensor está quieto en el aro. */
export function puedeRodarCarga(corrida: Corrida): boolean {
  const { estado } = corrida;
  return estado.t > 0 && estado.v_a === 0 && estado.fase !== 'maniobra' && enElAro(estado.config, estado.r_a);
}

/**
 * Orden en vivo a la carga: rodar por el riel del aro con rapidez u_c [m/s] (+ a favor del giro,
 * − en contra, 0 se detiene). Detenerla siempre se puede; ponerla a rodar, solo con el ascensor en el aro.
 */
export function ordenarCarga(corrida: Corrida, u_c: number): Corrida {
  if (u_c !== 0 ? !puedeRodarCarga(corrida) : !puedeOrdenarAscensor(corrida)) return corrida;
  return agregarOrden(corrida, { tipo: 'carga', t_inicio: corrida.estado.t, u_c });
}

/** Torque que aplican los propulsores en este momento [N·m]. */
export function torqueVigente(corrida: Corrida): number {
  return entradasVigentes(corrida.maniobra, corrida.estado, corrida.dt).tau;
}

function agregarOrden(corrida: Corrida, orden: Orden): Corrida {
  const ordenes = [...corrida.ordenes, orden];
  const maniobra = componerManiobra(corrida.base, ordenes, corrida.dt);
  const serie = corrida.serie as Estado[];
  // Se quita la marca 'final': la corrida sigue.
  if (corrida.terminada) serie[serie.length - 1] = corrida.estado;
  return { ...corrida, maniobra, ordenes, serie, terminada: false };
}
