// Pruebas del núcleo del bucle de la consola (src/app/simulacion/corrida.ts).
//
// La prueba central demuestra que la consola, avanzando de a pedazos como lo hace cada
// cuadro de animación, produce exactamente la misma serie que simular() en el headless.
// Por eso el dictamen que muestra el panel es el mismo que se comprueba sin interfaz.
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA, DT_REFERENCIA, LIMITES } from '../../src/fisica/constantes';
import { maniobraAscensor, maniobraEncendido, simular } from '../../src/fisica/simulador';
import {
  avanzar,
  crearCorrida,
  estadoVisible,
  INTERVALO_SERIE,
  ordenarAscensor,
  ordenarPropulsores,
  puedeOrdenarAscensor,
  torqueVigente,
  reconfigurarCorrida,
  type Corrida,
} from '../../src/app/simulacion/corrida';
import { crearMotorFalso, estadoBase, estadoNoApto } from './motorFalso';

/** Corre hasta terminar con `porCuadro` pasos por llamada, como lo hace el bucle real. */
function correrHastaTerminar(corrida: Corrida, porCuadro: number): Corrida {
  let c = corrida;
  for (let guardia = 0; !c.terminada && guardia < 1e6; guardia++) c = avanzar(c, porCuadro);
  return c;
}

const CONFIG_40T = { ...CONFIG_REFERENCIA, m_a: 4.0e4 };

describe('la consola reproduce exactamente el headless', () => {
  it.each([1, 37, 600])('maniobra de 20 t avanzando de a %i pasos: misma serie que simular()', (porCuadro) => {
    const maniobra = maniobraAscensor(CONFIG_REFERENCIA);
    const esperada = simular(CONFIG_REFERENCIA, maniobra, DT_REFERENCIA);
    const corrida = correrHastaTerminar(crearCorrida(CONFIG_REFERENCIA, maniobra), porCuadro);

    expect(corrida.serie.length).toBe(esperada.length);
    expect(corrida.serie).toEqual(esperada); // igualdad exacta, campo por campo
    expect(estadoVisible(corrida).fase).toBe('final');
    expect(estadoVisible(corrida).dictamen.apto).toBe(true);
  });

  it('maniobra de 40 t: mismo dictamen NO APTO, con la misma violación y el mismo valor', () => {
    const maniobra = maniobraAscensor(CONFIG_40T);
    const esperada = simular(CONFIG_40T, maniobra, DT_REFERENCIA);
    const final = estadoVisible(correrHastaTerminar(crearCorrida(CONFIG_40T, maniobra), 50));

    expect(final).toEqual(esperada[esperada.length - 1]);
    expect(final.dictamen.apto).toBe(false);
    expect(final.dictamen.violaciones.map((v) => v.criterio)).toEqual(['gravedad']);
    expect(final.dictamen.violaciones[0]!.limite).toBe(LIMITES.a_min);
  });
});

describe('ciclo de vida de la corrida', () => {
  it('empieza en t = 0, sin terminar y con un solo estado', () => {
    const c = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA));
    expect(c.serie).toHaveLength(1);
    expect(c.estado.t).toBe(0);
    expect(c.terminada).toBe(false);
  });

  it('avanza exactamente los pasos pedidos mientras no termine', () => {
    const c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 120);
    expect(c.serie).toHaveLength(121);
    expect(c.estado.t).toBeCloseTo(120 * DT_REFERENCIA, 9);
    expect(c.estado.fase).toBe('encendido');
  });

  it('pedir 0 pasos, o avanzar una corrida terminada, no cambia nada', () => {
    const c = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA));
    expect(avanzar(c, 0)).toBe(c);
    const terminada = correrHastaTerminar(c, 1000);
    expect(avanzar(terminada, 10)).toBe(terminada);
  });

  it('solo el encendido termina sola en cuanto el giro queda constante', () => {
    const c = correrHastaTerminar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 500);
    expect(c.terminada).toBe(true);
    expect(c.estado.t).toBeCloseTo(CONFIG_REFERENCIA.t_enc + DT_REFERENCIA, 6);
    expect(estadoVisible(c).fase).toBe('final');
    expect(c.estado.fase).toBe('crucero'); // el estado real no se modifica
  });

  it('respeta el tope de tiempo simulado', () => {
    const c = correrHastaTerminar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { tMax: 30 }), 7);
    expect(c.terminada).toBe(true);
    expect(c.estado.t).toBeGreaterThanOrEqual(30);
    expect(c.estado.t).toBeLessThan(30 + DT_REFERENCIA * 1.5);
  });
});

describe('orden en vivo del operador: mover el ascensor', () => {
  it('no se permite antes de iniciar la corrida', () => {
    const c = crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA));
    expect(puedeOrdenarAscensor(c)).toBe(false);
    expect(ordenarAscensor(c, CONFIG_REFERENCIA.R, 2)).toBe(c);
  });

  it('durante el encendido se permite: el torque sigue y el ascensor sube a la vez', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 2000); // 100 s
    expect(puedeOrdenarAscensor(c)).toBe(true);
    const L = c.estado.L;
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 2);
    c = avanzar(c, 20); // 1 s
    expect(c.estado.fase).toBe('encendido');
    expect(c.estado.L).toBeCloseTo(L + CONFIG_REFERENCIA.tau * 20 * DT_REFERENCIA, 0);
    expect(c.estado.r_a).toBeCloseTo(CONFIG_REFERENCIA.r_hub + 2 * 20 * DT_REFERENCIA, 6);
  });

  it('una orden durante el encendido no se pierde cuando el encendido termina', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 2000);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 2);
    c = correrHastaTerminar(c, 500);
    expect(estadoVisible(c).r_a).toBe(CONFIG_REFERENCIA.R); // llegó al aro y no volvió al hub
    expect(estadoVisible(c).L).toBeCloseTo(CONFIG_REFERENCIA.tau * CONFIG_REFERENCIA.t_enc, -3);
  });

  it('con el ascensor en movimiento se puede cambiar el destino', () => {
    let c = correrHastaTerminar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 500);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 2);
    c = avanzar(c, 400); // 20 s subiendo
    const subido = c.estado.r_a;
    expect(puedeOrdenarAscensor(c)).toBe(true);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.r_hub, 2);
    c = avanzar(c, 20);
    expect(c.estado.r_a).toBeLessThan(subido);
  });

  it('después del encendido reanuda la corrida y da lo mismo que simular() con esa maniobra', () => {
    const encendido = correrHastaTerminar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA)), 500);
    expect(puedeOrdenarAscensor(encendido)).toBe(true);

    const t_orden = encendido.estado.t;
    const conOrden = ordenarAscensor(encendido, CONFIG_REFERENCIA.R, 2);
    expect(conOrden.terminada).toBe(false);
    expect(estadoVisible(conOrden).fase).not.toBe('final');

    const live = correrHastaTerminar(conOrden, 73);
    const esperada = simular(
      CONFIG_REFERENCIA,
      maniobraAscensor(CONFIG_REFERENCIA, { r_a_objetivo: CONFIG_REFERENCIA.R, v_a: 2, t_inicio: t_orden }),
      DT_REFERENCIA,
    );
    expect(live.serie).toEqual(esperada);
    expect(estadoVisible(live).r_a).toBe(CONFIG_REFERENCIA.R);
    expect(estadoVisible(live).a_piso / 9.80665).toBeCloseTo(0.846, 3);
  });
});

describe('con el motor falso', () => {
  it('la corrida usa el motor inyectado y le pasa las entradas vigentes de la maniobra', () => {
    const motor = crearMotorFalso(estadoBase(), [{ fase: 'encendido' }, { fase: 'encendido' }]);
    const maniobra = maniobraEncendido(CONFIG_REFERENCIA);
    const c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobra, { motor }), 2, motor);
    expect(motor.llamadas).toHaveLength(2);
    expect(motor.llamadas[0]!.tau).toBe(CONFIG_REFERENCIA.tau);
    expect(c.estado.fase).toBe('encendido');
  });

  it('un estado NO APTO del motor llega intacto a la serie que lee el panel', () => {
    const motor = crearMotorFalso(estadoBase(), [{ fase: 'maniobra', v_a: 2 }, estadoNoApto({ alpha: -1e-6 })]);
    const c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { motor }), 2, motor);
    expect(estadoVisible(c).dictamen.apto).toBe(false);
    expect(estadoVisible(c).dictamen.violaciones[0]!.criterio).toBe('gravedad');
  });
});

describe('modo continuo de la consola', () => {
  const maniobra = maniobraEncendido(CONFIG_REFERENCIA);
  const esperada = simular(CONFIG_REFERENCIA, maniobra, DT_REFERENCIA);
  const pasosHastaEstable = esperada.length - 1;

  it('hasta el estado estable guarda los mismos estados que simular(), uno cada INTERVALO_SERIE s y cada cambio de fase', () => {
    let c = crearCorrida(CONFIG_REFERENCIA, maniobra, { continua: true });
    c = avanzar(c, pasosHastaEstable);
    const porTiempo = new Map(esperada.map((e) => [e.t.toFixed(6), e]));
    c.serie.forEach((e, i) => {
      const ref = porTiempo.get(e.t.toFixed(6))!;
      expect(e).toEqual(i === c.serie.length - 1 ? { ...ref, fase: c.estado.fase } : ref);
      if (i > 0) {
        const previo = c.serie[i - 1]!;
        expect(e.t - previo.t).toBeLessThanOrEqual(INTERVALO_SERIE + 1e-9);
        if (e.fase === previo.fase) expect(e.t - previo.t).toBeGreaterThanOrEqual(INTERVALO_SERIE - 1e-9);
      }
    });
    // El fin del encendido queda guardado exacto (cambio de fase), y el último es el estado estable.
    expect(c.serie.some((e) => e.fase === 'crucero' && Math.abs(e.t - (CONFIG_REFERENCIA.t_enc + DT_REFERENCIA)) < 1e-6)).toBe(true);
    expect(c.serie[c.serie.length - 1]!.t).toBeCloseTo(esperada[esperada.length - 1]!.t, 9);
    expect(c.serie.length).toBeLessThanOrEqual(Math.ceil(esperada[esperada.length - 1]!.t / INTERVALO_SERIE) + 4);
    expect(c.estable).toBe(true);
    expect(c.terminada).toBe(false);
  });

  it('no se detiene en el estable: sigue girando con el mismo ω y el tiempo avanza', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobra, { continua: true }), pasosHastaEstable);
    const omegaEstable = c.estado.omega;
    const tEstable = c.estado.t;
    c = avanzar(c, 20_000); // 1 000 s simulados más
    expect(c.terminada).toBe(false);
    expect(c.estable).toBe(true);
    expect(c.estado.t).toBeCloseTo(tEstable + 20_000 * DT_REFERENCIA, 6);
    expect(c.estado.omega).toBe(omegaEstable);
    expect(estadoVisible(c)).toBe(c.estado);
  });

  it('mientras está estable guarda un estado cada INTERVALO_SERIE s, no cada paso', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobra, { continua: true }), pasosHastaEstable);
    const largo = c.serie.length;
    c = avanzar(c, 20_000);
    const agregados = c.serie.length - largo;
    expect(agregados).toBeLessThanOrEqual(Math.ceil((20_000 * DT_REFERENCIA) / INTERVALO_SERIE) + 1);
    expect(agregados).toBeGreaterThan(0);
  });

  it('desde el estable acepta una orden de ascensor; durante el traslado también guarda cada INTERVALO_SERIE s', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobra, { continua: true }), pasosHastaEstable + 1000);
    expect(puedeOrdenarAscensor(c)).toBe(true);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 2);
    const largo = c.serie.length;
    c = avanzar(c, 100); // 5 s simulados
    expect(c.estable).toBe(false);
    expect(c.serie[largo]!.fase).toBe('maniobra'); // el inicio del traslado queda guardado
    expect(c.serie.length - largo).toBeGreaterThanOrEqual(10);
    expect(c.serie.length - largo).toBeLessThanOrEqual(11);
  });

  it('a 200× con los propulsores encendidos la serie crece por tiempo, no por paso', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobra, { continua: true }), 100);
    c = ordenarPropulsores(c, CONFIG_REFERENCIA.tau);
    const largo = c.serie.length;
    c = avanzar(c, 240_000); // 12 000 s simulados = 1 min real a 200×
    expect(c.estable).toBe(false);
    expect(c.serie.length - largo).toBeLessThanOrEqual(240_000 * DT_REFERENCIA / INTERVALO_SERIE + 2);
  });
});

describe('parámetros en vivo', () => {
  const base = (config = CONFIG_REFERENCIA) => maniobraEncendido(config);

  it('cambiar un parámetro a mitad de corrida no reinicia: sigue el tiempo y la serie', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, base(), { continua: true }), 30_000);
    const t = c.estado.t;
    const largo = c.serie.length;
    const nueva = { ...CONFIG_REFERENCIA, n: CONFIG_REFERENCIA.n + 1 };
    c = reconfigurarCorrida(c, nueva, base(nueva));
    expect(c.estado.t).toBe(t);
    expect(c.serie.length).toBe(largo + 1);
    expect(c.config).toBe(nueva);
    expect(c.estado.config).toBe(nueva);
    c = avanzar(c, 10);
    expect(c.estado.t).toBeCloseTo(t + 10 * DT_REFERENCIA, 6);
    expect(c.estado.config).toBe(nueva);
  });

  it('un τ nuevo durante el encendido rige desde ahora; L acumulado se conserva', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, base(), { continua: true }), 2000); // 100 s de encendido
    const L = c.estado.L;
    const nueva = { ...CONFIG_REFERENCIA, tau: CONFIG_REFERENCIA.tau * 2 };
    c = reconfigurarCorrida(c, nueva, base(nueva));
    expect(c.estado.L).toBe(L);
    c = avanzar(c, 1);
    expect(c.estado.L).toBeCloseTo(L + nueva.tau * DT_REFERENCIA, 0);
  });

  it('las órdenes de ascensor ya dadas se conservan', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, base(), { continua: true }), 30_000);
    c = ordenarAscensor(c, CONFIG_REFERENCIA.R, 2);
    const orden = c.maniobra[c.maniobra.length - 1];
    const nueva = { ...CONFIG_REFERENCIA, m_a: 3.0e4 };
    c = reconfigurarCorrida(c, nueva, base(nueva));
    expect(c.maniobra).toContainEqual(orden);
  });
});

describe('propulsores en vivo', () => {
  const estable = () =>
    avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { continua: true }), 30_000);

  it('acelerar aplica +τ: L crece en τ·Δt y ω sube', () => {
    let c = estable();
    const { L, omega } = c.estado;
    c = ordenarPropulsores(c, CONFIG_REFERENCIA.tau);
    expect(torqueVigente(c)).toBe(CONFIG_REFERENCIA.tau);
    c = avanzar(c, 200); // 10 s
    expect(c.estado.fase).toBe('encendido');
    expect(c.estado.L).toBeCloseTo(L + CONFIG_REFERENCIA.tau * 200 * DT_REFERENCIA, -2);
    expect(c.estado.omega).toBeGreaterThan(omega);
  });

  it('frenar aplica −τ y se detiene en ω = 0 sin invertir el giro', () => {
    let c = ordenarPropulsores(estable(), -CONFIG_REFERENCIA.tau);
    c = avanzar(c, 40_000); // más que el encendido completo
    expect(c.estado.omega).toBe(0);
    expect(c.estado.L).toBeGreaterThanOrEqual(0);
  });

  it('apagar vuelve a τ = 0: L se conserva', () => {
    let c = avanzar(ordenarPropulsores(estable(), CONFIG_REFERENCIA.tau), 100);
    c = ordenarPropulsores(c, 0);
    const L = c.estado.L;
    c = avanzar(c, 500);
    expect(torqueVigente(c)).toBe(0);
    expect(c.estado.L).toBe(L);
  });

  it('apagar durante el encendido lo corta y el fin programado no los vuelve a encender', () => {
    let c = avanzar(crearCorrida(CONFIG_REFERENCIA, maniobraEncendido(CONFIG_REFERENCIA), { continua: true }), 2000);
    c = ordenarPropulsores(c, 0);
    const L = c.estado.L;
    c = avanzar(c, 30_000);
    expect(c.estado.L).toBe(L);
  });
});
