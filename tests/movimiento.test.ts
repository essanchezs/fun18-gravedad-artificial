// Pruebas del motor para la Entrega Final (retroalimentación del Avance 2, puntos 1, 3, 4 y 9):
//   · camión de carga: un objeto aparte que rueda por el piso del aro, como el tripulante pero de
//     20 t; su efecto sobre ω, por conservación de L, se nota (con una persona de 80 kg no se notaba);
//   · Coriolis separado de la centrípeta relativa u²/R, para el tripulante y para el ascensor;
//   · qué se conserva cuando cambia un parámetro a mitad de corrida;
//   · que cada parámetro mueva la variable correcta (en especial, que n cambie I).
//
// Tolerancias: los efectos del camión y de la caminata son algebraicos (ω = (L − L_mov)/I), así que
// se comparan con la fórmula cerrada a TOL = 1e-12 relativo (unos pocos ε de redondeo). Ninguna
// de estas pruebas depende del paso de integración.
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA as C, DT_REFERENCIA as DT } from '../src/fisica/constantes';
import { inerciaRadios, inerciaTotal, masaCamion } from '../src/fisica/inercia';
import { crearEstado, enElAro, maniobraAscensor, maniobraEncendido, paso, reconfigurar, simular } from '../src/fisica/simulador';
import type { ConfigEstacion, Entradas, Estado } from '../src/fisica/tipos';
import { descomponerCaminata, fuerzaCoriolisAscensor, pesoAparente } from '../src/fisica/tripulante';
import { verificarInvariantes } from './app/invariantes';

const TOL = 1e-12;
const rel = (valor: number, esperado: number) => Math.abs(valor - esperado) / Math.abs(esperado);

/** Estado en crucero con el ascensor ya en el aro (encendido + traslado de referencia). */
function conAscensorEnElAro(config: ConfigEstacion = C): Estado {
  const serie = simular(config, maniobraAscensor(config), DT);
  return serie[serie.length - 1]!;
}

/** Estado en crucero con el ascensor en el hub (solo el encendido). */
function enCrucero(config: ConfigEstacion = C): Estado {
  const serie = simular(config, maniobraEncendido(config), DT);
  return serie[serie.length - 1]!;
}

const quieto = (e: Estado, cambios: Partial<Entradas> = {}): Entradas => ({ tau: 0, r_a_objetivo: e.r_a, v_a: 0, u: 0, ...cambios });

/** Avanza n pasos con las mismas entradas. */
function avanzar(e: Estado, n: number, entradas: Entradas): Estado {
  for (let i = 0; i < n; i++) e = paso(e, DT, entradas);
  return e;
}

describe('camión de carga sobre el aro (retro punto 9: "algo pesado que se mueva por el aro")', () => {
  it('es parte de la masa del aro: estacionado no cambia I, así que los valores del Avance 1 siguen iguales', () => {
    const sinCamion = { ...C, m_c: 0 };
    expect(inerciaTotal(C, C.r_hub).total).toBe(inerciaTotal(sinCamion, C.r_hub).total);
    const d = inerciaTotal(C, C.r_hub);
    expect(d.camion).toBe(C.m_c * C.R ** 2);
    expect(d.aro + d.camion).toBeCloseTo(C.M_aro * C.R ** 2, 0);
    expect(enCrucero(C).omega).toBe(enCrucero(sinCamion).omega);
  });

  it('no puede pesar más que el aro: si se pide más, se usa M_aro', () => {
    expect(masaCamion({ ...C, m_c: 2 * C.M_aro })).toBe(C.M_aro);
    expect(masaCamion({ ...C, m_c: -5 })).toBe(0);
  });

  it('rodar a favor del giro baja ω exactamente en m_c·R·u_c / I, y L no cambia', () => {
    const e = enCrucero();
    const u_c = 5;
    const rodando = paso(e, DT, quieto(e, { u_c }));
    expect(rodando.u_c).toBe(u_c);
    expect(rodando.L).toBe(e.L);
    const esperado = e.omega - (C.m_c * C.R * u_c) / e.I;
    expect(rel(rodando.omega, esperado)).toBeLessThan(TOL);
    expect(rel(rodando.d_omega_mov, -(C.m_c * C.R * u_c) / e.I)).toBeLessThan(TOL);
  });

  it('con 20 t a 5 m/s el efecto es de −0,6 % en ω: unas 900 veces el de una persona caminando', () => {
    const e = enCrucero();
    const camion = paso(e, DT, quieto(e, { u_c: 5 }));
    const persona = paso(e, DT, quieto(e, { u: C.u }));
    expect((100 * camion.d_omega_mov) / e.omega).toBeCloseTo(-0.62, 2);
    // Persona de 80 kg a 1,4 m/s: el cambio relativo es ~7×10⁻⁶, invisible en cualquier gráfica.
    expect(Math.abs(persona.d_omega_mov / e.omega)).toBeLessThan(1e-5);
    expect(camion.d_omega_mov / persona.d_omega_mov).toBeCloseTo((C.m_c * 5) / (C.m_t * C.u), 9);
  });

  it('en contra del giro la estación acelera lo mismo; al detenerse ω vuelve exactamente al valor previo', () => {
    const e = enCrucero();
    const enContra = paso(e, DT, quieto(e, { u_c: -5 }));
    expect(rel(enContra.omega - e.omega, (C.m_c * C.R * 5) / e.I)).toBeLessThan(1e-9);
    const detenido = paso(avanzar(enContra, 200, quieto(e, { u_c: -5 })), DT, quieto(e));
    expect(rel(detenido.omega, e.omega)).toBeLessThan(TOL);
    expect(detenido.L).toBe(e.L);
  });

  it('es independiente del ascensor: rueda igual con el ascensor en el hub, subiendo o en el aro', () => {
    const e = enCrucero();
    const subiendo = paso(e, DT, { tau: 0, r_a_objetivo: C.R, v_a: 2, u: 0, u_c: 5 });
    expect(subiendo.v_a).toBeGreaterThan(0);
    expect(subiendo.u_c).toBe(5);
    expect(rel(subiendo.L_mov, C.m_c * C.R * 5)).toBeLessThan(TOL);
    const arriba = conAscensorEnElAro();
    expect(paso(arriba, DT, quieto(arriba, { u_c: 5 })).u_c).toBe(5);
  });

  it('la posición sobre el aro avanza u_c·t / R', () => {
    const e = enCrucero();
    const despues = avanzar(e, 400, quieto(e, { u_c: 5 })); // 20 s
    expect(despues.phi_c - e.phi_c).toBeCloseTo((5 * 20) / C.R, 9);
  });

  it('con m_c = 0 la orden de rodar no tiene efecto sobre ω', () => {
    const cfg = { ...C, m_c: 0 };
    const e = enCrucero(cfg);
    expect(paso(e, DT, quieto(e, { u_c: 5 })).omega).toBe(e.omega);
  });

  it('el frenado se detiene en ω = 0 aunque el camión esté rodando', () => {
    let e = enCrucero();
    e = avanzar(e, 20000, quieto(e, { tau: -C.tau, u_c: 5 }));
    expect(e.omega).toBeCloseTo(0, 12);
    expect(e.omega).toBeGreaterThanOrEqual(0);
  });
});

describe('Coriolis separado de la centrípeta relativa (u²/R)', () => {
  it('ω²R + 2ωu + u²/R es exactamente (ωR + u)²/R, y peso_t = m_t·a_t', () => {
    const e = conAscensorEnElAro();
    for (const u of [-3, -1.4, 0, 1.4, 3]) {
      const c = paso(e, DT, quieto(e, { u }));
      const d = descomponerCaminata(c.omega, C.R, u);
      expect(rel(d.total, (c.omega * C.R + u) ** 2 / C.R)).toBeLessThan(TOL);
      expect(c.a_cor_t).toBe(d.coriolis);
      expect(c.a_rel_t).toBe(d.relativa);
      expect(rel(c.peso_t, C.m_t * c.a_t)).toBeLessThan(TOL);
      expect(c.peso_t).toBe(pesoAparente(C.m_t, c.omega, C.R, u));
    }
  });

  it('a 1,4 m/s Coriolis es ~6 % de la gravedad y u²/R apenas ~0,1 %: el término que importa es Coriolis', () => {
    const e = conAscensorEnElAro();
    const c = paso(e, DT, quieto(e, { u: 1.4 }));
    expect(c.a_cor_t / c.a_piso).toBeCloseTo((2 * 1.4) / (c.omega * C.R), 12);
    expect(c.a_cor_t / c.a_piso).toBeGreaterThan(0.05);
    expect(c.a_rel_t / c.a_piso).toBeLessThan(0.002);
  });

  it('a favor del giro Coriolis aprieta contra el piso (+) y en contra aliviana (−)', () => {
    const e = conAscensorEnElAro();
    expect(paso(e, DT, quieto(e, { u: 1.4 })).a_cor_t).toBeGreaterThan(0);
    expect(paso(e, DT, quieto(e, { u: -1.4 })).a_cor_t).toBeLessThan(0);
    expect(paso(e, DT, quieto(e, { u: 1.4 })).a_cor).toBe(Math.abs(paso(e, DT, quieto(e, { u: 1.4 })).a_cor_t));
  });

  it('mientras el ascensor sube, los rieles lo empujan de lado con F = 2·m_a·ω·v_a (≈ 15 kN)', () => {
    const serie = simular(C, maniobraAscensor(C), DT);
    const subiendo = serie.filter((s) => s.v_a > 0);
    for (const s of subiendo) expect(s.F_cor_a).toBe(fuerzaCoriolisAscensor(C.m_a, s.omega, s.v_a));
    expect(subiendo[0]!.F_cor_a).toBeCloseTo(2 * C.m_a * subiendo[0]!.omega * 2, 6);
    expect(subiendo[0]!.F_cor_a / 1000).toBeGreaterThan(14);
    expect(subiendo[0]!.F_cor_a / 1000).toBeLessThan(16);
    // Quieto no hay fuerza lateral.
    expect(serie[serie.length - 1]!.F_cor_a).toBe(0);
  });

  it('el torque de los rieles sobre la cabina, r·m_a·(2ωv + rα), es el que pierde el resto de la estación', () => {
    // L = A·ω + m·r²·ω es constante, con A = I sin el ascensor. Derivando: A·α = −r·m·(2ωv + rα).
    // α y ω salen de diferencias finitas, así que se compara con tolerancia de discretización (1e-3).
    const serie = simular(C, maniobraAscensor(C), DT);
    const i = serie.findIndex((s) => s.v_a > 0 && s.r_a > 100);
    const s = serie[i]!;
    const A = inerciaTotal(C, 0).total;
    const torqueRieles = s.r_a * (s.F_cor_a + C.m_a * s.r_a * s.alpha);
    expect(rel(torqueRieles, -A * s.alpha)).toBeLessThan(1e-3);
  });
});

describe('parámetros en vivo: qué se conserva (retro punto 1)', () => {
  it('con el camión rodando, cambiar un parámetro conserva L, t, θ, el camión sigue rodando y el ascensor sigue en el aro', () => {
    const e = paso(conAscensorEnElAro(), DT, quieto(conAscensorEnElAro(), { u_c: 5 }));
    const nueva = reconfigurar(e, { ...C, R: 260, n: 6 });
    expect(nueva.L).toBe(e.L);
    expect(nueva.t).toBe(e.t);
    expect(nueva.theta).toBe(e.theta);
    expect(nueva.r_a).toBe(260);
    expect(enElAro(nueva.config, nueva.r_a)).toBe(true);
    expect(nueva.u_c).toBe(5);
    expect(rel(nueva.omega * nueva.I + nueva.L_mov, nueva.L)).toBeLessThan(TOL);
  });

  it('el ascensor que estaba en el hub sigue en el hub si cambia r_hub', () => {
    const serie = simular(C, maniobraEncendido(C), DT);
    const e = serie[serie.length - 1]!;
    expect(reconfigurar(e, { ...C, r_hub: 8 }).r_a).toBe(8);
    expect(reconfigurar(e, { ...C, r_hub: 20 }).r_a).toBe(20);
  });

  it('después del cambio la corrida sigue conservando L paso a paso', () => {
    let e = reconfigurar(conAscensorEnElAro(), { ...C, M_aro: 4.0e5 });
    const L0 = e.L;
    e = avanzar(e, 2000, quieto(e, { u_c: 5, u: 1.4 }));
    expect(rel(e.L, L0)).toBeLessThan(TOL);
  });
});

describe('cada parámetro mueve la variable correcta (retro puntos 3 y 4)', () => {
  // Se sube cada parámetro un 10 % y se mira qué partes del desglose de I cambian.
  const partes = ['aro', 'camion', 'hub', 'radios', 'ascensor', 'tripulante'] as const;
  const r_a = 100;
  const esperado: Record<keyof ConfigEstacion, ReadonlyArray<(typeof partes)[number]>> = {
    R: ['aro', 'camion', 'radios', 'tripulante'],
    M_aro: ['aro'],
    M_hub: ['hub'],
    r_hub: ['hub', 'radios'],
    n: ['radios'],
    m_radio: ['radios'],
    m_a: ['ascensor'],
    m_t: ['tripulante'],
    tau: [],
    t_enc: [],
    h_t: [],
    u: [],
    h: [],
    m_c: ['aro', 'camion'], // se reparte: el aro pierde lo que gana el camión, el total no cambia
  };

  it.each(Object.keys(esperado) as Array<keyof ConfigEstacion>)('%s cambia solo lo que le corresponde en I', (clave) => {
    const base = inerciaTotal(C, r_a);
    const cambiada = inerciaTotal({ ...C, [clave]: C[clave] * 1.1 }, r_a);
    const cambiaron = partes.filter((p) => cambiada[p] !== base[p]);
    expect(cambiaron).toEqual(esperado[clave]);
    if (clave === 'm_c') expect(cambiada.total).toBe(base.total);
  });

  it('cada radio extra suma exactamente la inercia de una varilla: I(n+1) − I(n) = λ·(R³ − r_hub³)/3', () => {
    for (let n = 3; n < 8; n++) {
      const salto = inerciaTotal({ ...C, n: n + 1 }, C.r_hub).total - inerciaTotal({ ...C, n }, C.r_hub).total;
      expect(rel(salto, inerciaRadios(1, C.m_radio, C.r_hub, C.R))).toBeLessThan(1e-9);
    }
  });

  it('pasar de 4 a 8 radios sube I un 12 % y, con el mismo encendido, baja la gravedad de 0,95 g a 0,85 g', () => {
    const g = (n: number) => {
      const cfg = { ...C, n };
      const serie = simular(cfg, maniobraEncendido(cfg), DT);
      return serie[serie.length - 1]!;
    };
    const cuatro = g(4);
    const ocho = g(8);
    expect(ocho.I / cuatro.I).toBeCloseTo(1.12, 2);
    expect(ocho.a_piso / cuatro.a_piso).toBeCloseTo((cuatro.I / ocho.I) ** 2, 9);
  });
});

describe('barrido con el camión y el tripulante en sus extremos', () => {
  const casos: Array<[string, ConfigEstacion, number, number]> = [
    ['referencia, camión a favor y tripulante en contra', C, 5, -C.u],
    ['camión de 100 t y caminata de 3 m/s', { ...C, m_c: 1.0e5, u: 3 }, 5, 3],
    ['camión más pesado que el aro (se acota a M_aro)', { ...C, M_aro: 5.0e4, m_c: 1.0e5 }, -5, 0],
    ['aro pequeño (60 m) con 3 radios', { ...C, R: 60, n: 3 }, -5, 3],
    ['aro grande (400 m) con 8 radios', { ...C, R: 400, n: 8 }, 5, 0],
    ['sin camión (m_c = 0) y sin carga en el ascensor', { ...C, m_c: 0, m_a: 0 }, 5, 1.4],
  ];

  it.each(casos)('%s: invariantes y L constante durante 200 s', (_, config, u_c, u) => {
    let e = conAscensorEnElAro(config);
    const L0 = e.L;
    for (let i = 0; i < 4000; i++) {
      e = paso(e, DT, quieto(e, { u_c, u }));
      if (i % 100 === 0) verificarInvariantes(e, `paso ${i}`);
    }
    expect(rel(e.L, L0)).toBeLessThan(TOL);
    expect(rel(e.omega, (L0 - e.L_mov) / e.I)).toBeLessThan(TOL);
  });

  it('el estado inicial tiene todo lo nuevo en cero', () => {
    const e = crearEstado(C);
    expect([e.u_c, e.phi_t, e.phi_c, e.tau, e.L_mov, e.d_omega_mov, e.a_cor_t, e.a_rel_t, e.a_t, e.F_cor_a]).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });
});
