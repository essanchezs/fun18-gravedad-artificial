// Pruebas de validación analítica del simulador (Avance 1, secciones 5.2, 5.3 y 5.5).
//
// Son los escenarios con solución exacta conocida que exige la consigna: se compara
// lo que produce el motor contra la fórmula cerrada, dentro de la tolerancia declarada
// en cada prueba.
//
// Cómo se eligen las tolerancias (no son números a ojo):
//   · TOL_EXACTA = 1e-9. Con torque constante el integrador es exacto: L += τ·dt es lineal y la
//     regla del trapecio integra sin error un ω lineal en t. Lo único que queda es el redondeo de
//     punto flotante: ~20 000 pasos × ε (2,2×10⁻¹⁶) ≈ 4×10⁻¹² relativo. 1e-9 deja dos órdenes de margen
//     y aun así detecta cualquier error de modelo (un factor ½ mal puesto da 50 %).
//   · TOL_CONSERVACION = 1e-12. Sin torque L no se toca (L += 0), así que solo puede variar por el
//     redondeo de un cociente; cualquier deriva mayor sería un error de diseño.
//   · TOL_REDONDEO: los valores de referencia del Avance 1 (0,1968 rad/s, 95,43 rad…) están
//     redondeados a 4 cifras; la tolerancia es media unidad de la última cifra dividida por el valor.
//   · Traslado del ascensor: ω deja de ser lineal y el trapecio tiene error O(dt²). La tolerancia sale
//     de la cota del propio método, (dt²/12)·|ω'(fin) − ω'(inicio)|, y se verifica el orden 2.
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA as C, DT_REFERENCIA as DT, g0 } from '../src/fisica/constantes';
import { inerciaTotal } from '../src/fisica/inercia';
import { trabajoAscensor } from '../src/fisica/salida';
import { maniobraAscensor, maniobraEncendido, paso, crearEstado, simular } from '../src/fisica/simulador';
import type { Estado } from '../src/fisica/tipos';

const rel = (valor: number, esperado: number) => Math.abs(valor - esperado) / Math.abs(esperado);
const TOL_EXACTA = 1e-9;
const TOL_CONSERVACION = 1e-12;
/** Media unidad de la última cifra de un valor redondeado, en relativo. */
const TOL_REDONDEO = (valor: number, decimales: number) => 0.5 * 10 ** -decimales / Math.abs(valor);

/** Corrida del encendido solo, y el estado justo al cumplirse t_enc. */
function alTerminarEncendido(): Estado {
  const serie = simular(C, maniobraEncendido(C), DT);
  return serie.find((e) => e.t >= C.t_enc - DT / 2)!;
}

describe('simulador — validación analítica 1: encendido con torque constante', () => {
  // Durante el encendido el ascensor no se mueve, así que I es constante y
  // α = τ/I también. El movimiento debe seguir exactamente las ecuaciones de
  // cinemática rotacional con aceleración constante. Tolerancia: TOL_EXACTA contra la fórmula
  // (evaluada en el t real del estado) y TOL_REDONDEO contra los números del Avance 1.
  const I = inerciaTotal(C, C.r_hub).total;
  const alpha = C.tau / I;

  it('ω(t) = α·t: tras 970 s da 0,1968 rad/s (1,88 rpm)', () => {
    const e = alTerminarEncendido();
    expect(rel(e.omega, alpha * e.t)).toBeLessThan(TOL_EXACTA);
    expect(rel(e.omega, 0.1968)).toBeLessThan(TOL_REDONDEO(0.1968, 4));
    expect(rel((e.omega * 60) / (2 * Math.PI), 1.88)).toBeLessThan(TOL_REDONDEO(1.88, 2));
  });

  it('θ(t) = ½·α·t²: tras 970 s da 95,43 rad, poco más de 15 vueltas', () => {
    const e = alTerminarEncendido();
    expect(rel(e.theta, 0.5 * alpha * e.t ** 2)).toBeLessThan(TOL_EXACTA);
    expect(rel(e.theta, 95.43)).toBeLessThan(TOL_REDONDEO(95.43, 2));
    expect(rel(e.theta / (2 * Math.PI), 15.19)).toBeLessThan(TOL_REDONDEO(15.19, 2));
  });

  it('la aceleración angular se mantiene constante mientras hay torque', () => {
    const serie = simular(C, maniobraEncendido(C), DT);
    const durante = serie.filter((e) => e.fase === 'encendido' && e.t > 1);
    // α se obtiene como Δω/dt: la resta de dos ω cercanos pierde ~6 cifras, de ahí 1e-6.
    for (const e of durante) expect(rel(e.alpha, alpha)).toBeLessThan(1e-6);
  });
});

describe('simulador — validación analítica 2: trabajo y energía', () => {
  // Sin fricción, el trabajo del torque se convierte íntegramente en energía
  // cinética rotacional: W = τ·Δθ = ΔE_rot. Como θ = ½αt² y ω = αt son exactos, también lo es
  // τ·θ = ½·I·ω²: TOL_EXACTA. El valor del Avance 1 está redondeado a 3 cifras.
  it('τ·Δθ coincide con ΔE_rot al terminar el encendido (≈3,82×10⁸ J)', () => {
    const e = alTerminarEncendido();
    const W = C.tau * e.theta;
    expect(rel(W, e.E_rot)).toBeLessThan(TOL_EXACTA);
    expect(rel(e.E_rot, 3.82e8)).toBeLessThan(TOL_REDONDEO(3.82, 2));
  });
});

describe('simulador — validación analítica 3: conservación del momento angular', () => {
  // Apagados los propulsores no hay torque externo, así que L = I·ω se mantiene
  // constante aunque el ascensor cambie I. Esta es la autoverificación del modelo
  // y la que sostiene la gráfica 3. Tolerancia: TOL_CONSERVACION.
  it('L no deriva mientras el ascensor se traslada del hub al aro', () => {
    const serie = simular(C, maniobraAscensor(C), DT);
    const despues = serie.filter((e) => e.t > C.t_enc + DT);
    const Ls = despues.map((e) => e.L);
    const deriva = (Math.max(...Ls) - Math.min(...Ls)) / Math.abs(Ls[0]!);
    expect(deriva).toBeLessThan(TOL_CONSERVACION);
  });

  it('se cumple I₁·ω₁ = I₂·ω₂ entre el inicio y el final del traslado', () => {
    const serie = simular(C, maniobraAscensor(C), DT);
    const antes = serie.find((e) => e.t > C.t_enc + DT)!;
    const final = serie[serie.length - 1]!;
    expect(rel(final.I * final.omega, antes.I * antes.omega)).toBeLessThan(TOL_CONSERVACION);
  });

  it('la energía rotacional SÍ baja al subir carga: E = L²/(2I) con I mayor', () => {
    const serie = simular(C, maniobraAscensor(C), DT);
    const antes = serie.find((e) => e.t > C.t_enc + DT)!;
    const final = serie[serie.length - 1]!;
    expect(final.E_rot).toBeLessThan(antes.E_rot);
    expect(rel(final.E_rot, (final.L * final.L) / (2 * final.I))).toBeLessThan(TOL_CONSERVACION);
  });

  // Durante el traslado r = r₀ + v·t, así que ω(t) = L / (A + m·r²) con A = I sin el ascensor, y el
  // ángulo girado tiene forma cerrada:
  //   Δθ = L / (v·√(A·m)) · [atan(r·√(m/A))] de r₀ a R
  // (más ω_final por el resto del último paso, si el traslado termina a mitad de un paso).
  const anguloTraslado = (dt: number) => {
    const serie = simular(C, maniobraAscensor(C), dt);
    const i0 = serie.findIndex((e) => e.v_a > 0) - 1;
    const i1 = serie.findIndex((e, i) => i > i0 && e.r_a >= C.R);
    const a = serie[i0]!;
    const b = serie[i1]!;
    const A = inerciaTotal(C, 0).total;
    const m = C.m_a;
    const v = 2;
    const T = (C.R - C.r_hub) / v;
    const omega = (r: number) => a.L / (A + m * r * r);
    const exacto =
      (a.L / (v * Math.sqrt(A * m))) * (Math.atan(C.R * Math.sqrt(m / A)) - Math.atan(C.r_hub * Math.sqrt(m / A))) +
      omega(C.R) * (b.t - a.t - T);
    // Cota del trapecio: (dt²/12)·|ω'(fin) − ω'(inicio)|, con ω' = −2·m·r·v·L/(A + m·r²)².
    const derivada = (r: number) => (-2 * m * r * v * a.L) / (A + m * r * r) ** 2;
    const cota = ((dt * dt) / 12) * Math.abs(derivada(C.R) - derivada(C.r_hub));
    return { error: b.theta - a.theta - exacto, cota, exacto };
  };

  it('el ángulo girado durante el traslado coincide con la forma cerrada (atan) dentro de la cota del trapecio', () => {
    const { error, cota, exacto } = anguloTraslado(DT);
    expect(Math.abs(error)).toBeLessThanOrEqual(1.5 * cota); // 1,5: margen para el resto del último paso
    expect(Math.abs(error) / exacto).toBeLessThan(1e-8);
  });

  it('el integrador es de orden 2: al dividir dt entre 2 el error baja a la cuarta parte', () => {
    const grueso = anguloTraslado(0.4).error;
    const fino = anguloTraslado(0.2).error;
    expect(grueso / fino).toBeGreaterThan(3.8);
    expect(grueso / fino).toBeLessThan(4.2);
  });
});

describe('simulador — balance energético del ascensor (Entrega Final)', () => {
  // Sin torque, trabajoAcumulado() no ve nada: toda la caída de E_rot durante el traslado la explica
  // el trabajo del mecanismo que traslada el ascensor, trabajoAscensor() (salida.ts). La identidad
  //   dE_rot/dr_a = −ω²·m_a·r_a
  // sale de derivar E_rot = L²/(2I) con I(r_a) = I₀ + m_a·r_a² a L constante: es exacta, no una
  // aproximación. Se integra con el trapecio, igual que θ en paso(), así que el error es O(dt²),
  // igual que en el ángulo de traslado de arriba.
  function balance(dt: number) {
    const serie = simular(C, maniobraAscensor(C), dt);
    const antes = serie.find((e) => e.t > C.t_enc + dt)!;
    const final = serie[serie.length - 1]!;
    const W = trabajoAscensor(serie);
    const deltaE = final.E_rot - antes.E_rot;
    const trabajo = W[serie.length - 1]! - W[serie.indexOf(antes)]!;
    return { deltaE, error: trabajo - deltaE };
  }

  it('ΔE_rot durante el traslado coincide con el trabajo del ascensor (−21,0 MJ en el escenario de referencia)', () => {
    const { deltaE, error } = balance(DT);
    expect(deltaE).toBeLessThan(0); // sube masa al aro: la energía rotacional baja sola
    expect(rel(deltaE + error, deltaE)).toBeLessThan(1e-6); // trabajo y ΔE_rot coinciden
    expect(deltaE / 1e6).toBeCloseTo(-21.0, 0); // el mismo número que reportó el Avance 2
  });

  it('es de orden 2: al dividir dt entre 2 el error del balance baja a la cuarta parte', () => {
    const grueso = Math.abs(balance(0.4).error);
    const fino = Math.abs(balance(0.2).error);
    expect(grueso / fino).toBeGreaterThan(3.5);
    expect(grueso / fino).toBeLessThan(4.5);
  });
});

describe('simulador — validación analítica 4: los tres escenarios de gravedad', () => {
  // Son los valores citados en la sección 2.4 del Avance 1, que justifican por qué
  // el problema no se puede resolver sin física. Tolerancia: 1 %.
  const gravedadTrasSubir = (m_a: number) => {
    const cfg = { ...C, m_a };
    const serie = simular(cfg, maniobraAscensor(cfg), DT);
    return serie[serie.length - 1]!.a_piso / g0;
  };

  it('sin mover carga la gravedad es 0,95 g', () => {
    const serie = simular(C, maniobraEncendido(C), DT);
    expect(rel(serie[serie.length - 1]!.a_piso / g0, 0.95)).toBeLessThan(0.01);
  });

  it('subir 20 t la baja a 0,85 g, todavía dentro de la banda segura', () => {
    expect(rel(gravedadTrasSubir(2.0e4), 0.85)).toBeLessThan(0.01);
  });

  it('subir 40 t la baja a 0,76 g y viola el límite inferior', () => {
    const g = gravedadTrasSubir(4.0e4);
    expect(rel(g, 0.76)).toBeLessThan(0.01);
    expect(g).toBeLessThan(0.8);
  });
});

describe('simulador — validación analítica 5: conservación de energía en crucero', () => {
  // Es el escenario que pone la consigna como ejemplo ("sistema sin disipación: la
  // energía mecánica total se mantiene dentro del 1 % después de 10 s simulados").
  // Acá aplica en crucero: propulsores apagados y ascensor quieto.
  it('E_rot y L se mantienen dentro del 1 % tras 10 s sin torque', () => {
    // El último estado de la corrida del encendido ya está en crucero: los
    // propulsores están apagados y el ascensor quieto.
    const serie = simular(C, maniobraEncendido(C), DT);
    const inicio = serie[serie.length - 1]!;
    let e = inicio;
    const quieto = { tau: 0, r_a_objetivo: e.r_a, v_a: 0, u: 0 };
    for (let i = 0; i < 10 / DT; i++) e = paso(e, DT, quieto);
    expect(rel(e.E_rot, inicio.E_rot)).toBeLessThan(0.01);
    expect(rel(e.L, inicio.L)).toBeLessThan(0.01);
  });
});

describe('simulador — pureza y determinismo', () => {
  it('paso() no modifica el estado que recibe', () => {
    const inicial = crearEstado(C);
    const copia = JSON.stringify(inicial);
    paso(inicial, DT, { tau: C.tau, r_a_objetivo: C.r_hub, v_a: 0, u: 0 });
    expect(JSON.stringify(inicial)).toBe(copia);
  });

  it('la misma entrada produce siempre la misma serie', () => {
    const a = simular(C, maniobraEncendido(C), DT);
    const b = simular(C, maniobraEncendido(C), DT);
    expect(a.length).toBe(b.length);
    expect(a[a.length - 1]!.omega).toBe(b[b.length - 1]!.omega);
    expect(a[a.length - 1]!.theta).toBe(b[b.length - 1]!.theta);
  });

  it('la simulación termina sola en un estado estable', () => {
    const serie = simular(C, maniobraAscensor(C), DT);
    const final = serie[serie.length - 1]!;
    expect(final.fase).toBe('final');
    expect(final.v_a).toBe(0);
  });
});
