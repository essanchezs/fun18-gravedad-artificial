// Estado inicial, avance de un paso, corrida completa y estado final (Avance 1, secciones 6.4 y 6.5).
//
// La variable de estado es el momento angular L, no ω. Cada paso hace L += τ·dt y despeja
//
//   ω = (L − L_mov) / I(r_a),   L_mov = m_t·R·u + m_a·r_a·u_c
//
// donde L_mov es el momento angular propio de lo que se mueve sobre la estación: el tripulante que
// camina (u) y la cabina del ascensor que rueda con su carga por el riel del aro (u_c). Sin torque L
// no cambia, así que se conserva por construcción aunque el ascensor suba, la carga ruede o el
// tripulante camine; θ se integra con la regla del trapecio.
import { LIMITES } from './constantes';
import { aceleracionCentripeta, evaluarDictamen, gradienteCabezaPies } from './habitabilidad';
import { inerciaTotal } from './inercia';
import { energiaRotacional } from './rotacion';
import type { ConfigEstacion, Entradas, Estado, Fase, Limites, Maniobra } from './tipos';
import { aceleracionCoriolis, descomponerCaminata, fuerzaCoriolisAscensor, pesoAparente } from './tripulante';

/** Tiempo simulado máximo de una corrida [s], para que simular() siempre termine. */
const T_MAX_POR_DEFECTO = 1e4;

/** Tolerancia para decidir si el ascensor está en el aro o en el hub [m]. */
const TOL_POSICION = 1e-9;
/** Tolerancia para decidir si la cabina quedó alineada con un radio [m de arco]. */
const TOL_ALINEACION = 1e-6;

/**
 * Cuánto le falta a la cabina para quedar alineada con el radio más cercano, medido sobre el aro [m].
 * Los n radios están a 2π/n entre sí; el ascensor solo puede subir o bajar por un radio.
 */
export function desfaseRadio(config: ConfigEstacion, phi_c: number): number {
  const separacion = (2 * Math.PI) / Math.max(1, Math.round(config.n));
  return (phi_c - Math.round(phi_c / separacion) * separacion) * config.R;
}

interface Cinematica {
  readonly t: number;
  readonly theta: number;
  readonly L: number;
  readonly r_a: number;
  readonly v_a: number;
  readonly u: number;
  readonly u_c: number;
  readonly phi_t: number;
  readonly phi_c: number;
  readonly tau: number;
  readonly alpha: number;
  readonly fase: Fase;
}

/** true si el ascensor está en el aro (r_a = R), donde su cabina puede rodar por el riel. */
export function enElAro(config: ConfigEstacion, r_a: number): boolean {
  return r_a >= config.R - TOL_POSICION;
}

/**
 * Momento angular propio de los cuerpos que se mueven sobre la estación [kg·m²/s]:
 * el tripulante que camina con rapidez u sobre el aro y la carga del ascensor que rueda con
 * rapidez u_c a radio r_a. Ambos con + a favor del giro.
 */
export function momentoPropio(config: ConfigEstacion, r_a: number, u: number, u_c: number): number {
  return config.m_t * config.R * u + config.m_a * r_a * u_c;
}

/** Calcula todas las magnitudes derivadas y el dictamen a partir de la cinemática. */
function construirEstado(config: ConfigEstacion, c: Cinematica, limites: Limites): Estado {
  const I = inerciaTotal(config, c.r_a).total;
  const L_mov = momentoPropio(config, c.r_a, c.u, c.u_c);
  const omega = (c.L - L_mov) / I;
  const caminata = descomponerCaminata(omega, config.R, c.u);
  const sinDictamen = {
    config,
    t: c.t,
    theta: c.theta,
    omega,
    alpha: c.alpha,
    I,
    L: c.L,
    E_rot: energiaRotacional(I, omega),
    r_a: c.r_a,
    v_a: c.v_a,
    u: c.u,
    u_c: c.u_c,
    phi_t: c.phi_t,
    phi_c: c.phi_c,
    tau: c.tau,
    L_mov,
    d_omega_mov: L_mov === 0 ? 0 : -L_mov / I,
    a_piso: aceleracionCentripeta(omega, config.R),
    gradiente: gradienteCabezaPies(omega, config.R, config.h_t),
    a_cor_t: caminata.coriolis,
    a_rel_t: caminata.relativa,
    a_t: caminata.total,
    peso_t: pesoAparente(config.m_t, omega, config.R, c.u),
    a_cor: aceleracionCoriolis(omega, c.u),
    F_cor_a: fuerzaCoriolisAscensor(config.m_a, omega, c.v_a),
    fase: c.fase,
  };
  return { ...sinDictamen, dictamen: evaluarDictamen(sinDictamen, limites) };
}

/** Estado inicial: t = 0, estación quieta (ω = 0), ascensor en el hub, nadie se mueve. */
export function crearEstado(config: ConfigEstacion, limites: Limites = LIMITES): Estado {
  return construirEstado(
    config,
    { t: 0, theta: 0, L: 0, r_a: config.r_hub, v_a: 0, u: 0, u_c: 0, phi_t: 0, phi_c: 0, tau: 0, alpha: 0, fase: 'crucero' },
    limites,
  );
}

/**
 * Cambia la configuración a mitad de corrida sin reiniciar (Entrega Final: parámetros en vivo).
 * Se conservan t, θ, el momento angular L, lo que se está moviendo (ascensor, carga, tripulante) y la
 * fase: cambiar un parámetro no aplica torque, así que L no cambia y ω se despeja con la inercia nueva,
 * ω = (L − L_mov) / I(r_a). El ascensor que estaba en el aro sigue en el aro y el que estaba en el hub
 * sigue en el hub aunque cambien R o r_hub; si estaba en un radio, queda acotado a [r_hub, R].
 * Todas las magnitudes derivadas y el dictamen se recalculan con la configuración nueva.
 */
export function reconfigurar(estado: Estado, config: ConfigEstacion, limites: Limites = LIMITES): Estado {
  const anterior = estado.config;
  let r_a = Math.min(Math.max(estado.r_a, config.r_hub), config.R);
  if (enElAro(anterior, estado.r_a)) r_a = config.R;
  else if (estado.r_a <= anterior.r_hub + TOL_POSICION) r_a = config.r_hub;
  const u_c = enElAro(config, r_a) ? estado.u_c : 0;
  return construirEstado(
    config,
    {
      t: estado.t,
      theta: estado.theta,
      L: estado.L,
      r_a,
      v_a: estado.v_a,
      u: estado.u,
      u_c,
      phi_t: estado.phi_t,
      phi_c: estado.phi_c,
      tau: estado.tau,
      alpha: estado.alpha,
      fase: estado.fase,
    },
    limites,
  );
}

/** Avanza dt [s] con las entradas dadas. Devuelve un Estado nuevo; el anterior no se modifica. */
export function paso(estado: Estado, dt: number, entradas: Entradas, limites: Limites = LIMITES): Estado {
  const config = estado.config;
  const u = entradas.u;

  // Ascensor: avanza hacia el objetivo a rapidez v_a sin pasarse ni salir de [r_hub, R].
  const objetivo = Math.min(Math.max(entradas.r_a_objetivo, config.r_hub), config.R);
  const desfase = enElAro(config, estado.r_a) ? desfaseRadio(config, estado.phi_c) : 0;
  // Si la cabina rodó por el aro, antes de bajar vuelve rodando (a la misma rapidez v_a) al radio más cercano.
  const volviendo = objetivo < estado.r_a && Math.abs(desfase) > TOL_ALINEACION;
  const distancia = volviendo ? 0 : objetivo - estado.r_a;
  const avance = Math.sign(distancia) * Math.min(Math.abs(distancia), Math.abs(entradas.v_a) * dt);
  const r_a = avance === 0 ? estado.r_a : estado.r_a + avance;
  const v_a = avance / dt;

  // Carga: la cabina rueda por el riel solo si el ascensor está quieto en el aro.
  let u_c = avance === 0 && enElAro(config, r_a) ? (entradas.u_c ?? 0) : 0;
  if (volviendo) u_c = (-Math.sign(desfase) * Math.min(Math.abs(desfase), Math.abs(entradas.v_a) * dt)) / dt;
  const L_mov = momentoPropio(config, r_a, u, u_c);

  // Torque: L cambia solo por τ externo. El frenado se detiene en ω = 0 y nunca invierte el giro.
  let L = estado.L + entradas.tau * dt;
  if (entradas.tau < 0 && estado.omega >= 0) L = Math.max(L, L_mov);

  const omega = (L - L_mov) / inerciaTotal(config, r_a).total;
  const theta = estado.theta + 0.5 * (estado.omega + omega) * dt;
  const alpha = (omega - estado.omega) / dt;
  const phi_t = estado.phi_t + (u * dt) / config.R;
  // Al terminar de volver se deja la cabina exactamente sobre el radio, sin residuo de redondeo.
  let phi_c = estado.phi_c + (u_c * dt) / config.R;
  if (volviendo && Math.abs(desfaseRadio(config, phi_c)) <= TOL_ALINEACION) phi_c -= desfaseRadio(config, phi_c) / config.R;

  let fase: Fase = 'crucero';
  if (entradas.tau > 0) fase = 'encendido';
  else if (entradas.tau < 0) fase = 'frenado';
  else if (v_a !== 0 || volviendo) fase = 'maniobra';

  return construirEstado(
    config,
    { t: estado.t + dt, theta, L, r_a, v_a, u, u_c, phi_t, phi_c, tau: entradas.tau, alpha, fase },
    limites,
  );
}

/**
 * Estado final estable: ya empezó la simulación, sin aceleración angular y sin maniobra del ascensor
 * en curso (ni subiendo o bajando, ni volviendo por el aro a su radio).
 */
export function esEstadoFinal(estado: Estado): boolean {
  return estado.t > 0 && estado.alpha === 0 && estado.v_a === 0 && estado.fase !== 'maniobra';
}

/**
 * Corre la maniobra completa desde crearEstado(config) con paso dt [s].
 * Cada entrada rige desde su t_inicio hasta la siguiente. Termina en el primer estado final
 * después de que empezó la última entrada, o al llegar a tMax [s]. El último estado lleva fase 'final'.
 */
export function simular(
  config: ConfigEstacion,
  maniobra: Maniobra,
  dt: number,
  limites: Limites = LIMITES,
  tMax: number = T_MAX_POR_DEFECTO,
): Estado[] {
  const pasos = [...maniobra].sort((a, b) => a.t_inicio - b.t_inicio);
  const ultimoInicio = pasos.length > 0 ? pasos[pasos.length - 1]!.t_inicio : 0;
  let estado = crearEstado(config, limites);
  const serie: Estado[] = [estado];

  while (estado.t < tMax) {
    // Tolerancia de medio paso: con dt = 0,05 s el encendido de 970 s dura exactamente 19 400 pasos.
    const ahora = estado.t + dt / 2;
    const vigente = pasos.filter((p) => p.t_inicio <= ahora).pop();
    const entradas: Entradas = vigente?.entradas ?? { tau: 0, r_a_objetivo: estado.r_a, v_a: 0, u: 0 };

    estado = paso(estado, dt, entradas, limites);
    serie.push(estado);
    if (ultimoInicio <= ahora && esEstadoFinal(estado)) break;
  }

  serie[serie.length - 1] = { ...estado, fase: 'final' };
  return serie;
}

/** Solo el encendido de la configuración: τ durante t_enc y luego crucero. */
export function maniobraEncendido(config: ConfigEstacion): Maniobra {
  const reposo = { r_a_objetivo: config.r_hub, v_a: 0, u: 0 };
  return [
    { t_inicio: 0, entradas: { tau: config.tau, ...reposo } },
    { t_inicio: config.t_enc, entradas: { tau: 0, ...reposo } },
  ];
}

/**
 * Encendido y luego traslado del ascensor (por defecto del hub al aro a 2 m/s, 60 s después del encendido).
 * r_a_objetivo [m], v_a [m/s], t_inicio [s].
 */
export function maniobraAscensor(
  config: ConfigEstacion,
  { r_a_objetivo = config.R, v_a = 2, t_inicio = config.t_enc + 60 }: Partial<Pick<Entradas, 'r_a_objetivo' | 'v_a'>> & {
    t_inicio?: number;
  } = {},
): Maniobra {
  return [...maniobraEncendido(config), { t_inicio, entradas: { tau: 0, r_a_objetivo, v_a, u: 0 } }];
}
