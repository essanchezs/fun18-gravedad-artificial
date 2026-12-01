// Pruebas de la geometría del corte transversal (src/app/vista/geometria.ts).
import { describe, expect, it } from 'vitest';
import { CONFIG_REFERENCIA } from '../../src/fisica/constantes';
import { barraEscala, calcularEscena, nivelZoom, polarAPantalla } from '../../src/app/vista/geometria';
import { estadoBase } from './motorFalso';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('corte transversal', () => {
  it('queda centrado y, con el aro de referencia (240 m), usa la escala 1:100', () => {
    const e = calcularEscena(estadoBase(), 600, 400);
    expect(e.centro).toEqual({ x: 300, y: 200 });
    expect(e.zoom).toBe(100);
    expect(e.radioAro).toBeCloseTo(160 * (240 / 400), 9); // la vista 1:100 abarca 400 m de radio
  });

  it('dibuja tantos radios como diga la configuración y terminan sobre el aro', () => {
    for (const n of [3, 4, 6]) {
      const e = calcularEscena(estadoBase({ config: { ...CONFIG_REFERENCIA, n } }), 500, 500);
      expect(e.radios).toHaveLength(n);
      for (const r of e.radios) expect(dist(r.hasta, e.centro)).toBeCloseTo(e.radioAro, 9);
    }
  });

  it('el ascensor va del hub (r_a = r_hub) al aro (r_a = R)', () => {
    const enHub = calcularEscena(estadoBase({ r_a: CONFIG_REFERENCIA.r_hub }), 500, 500);
    const enAro = calcularEscena(estadoBase({ r_a: CONFIG_REFERENCIA.R }), 500, 500);
    expect(dist(enHub.ascensor, enHub.centro)).toBeCloseTo(enHub.radioHub, 9);
    expect(dist(enAro.ascensor, enAro.centro)).toBeCloseTo(enAro.radioAro, 9);
  });

  it('gira con θ en sentido antihorario: θ = π/2 lleva el radio 0 hacia arriba', () => {
    const e = calcularEscena(estadoBase({ theta: Math.PI / 2, r_a: CONFIG_REFERENCIA.R }), 500, 500);
    expect(e.ascensor.x).toBeCloseTo(250, 9);
    expect(e.ascensor.y).toBeLessThan(250);
  });

  it('la flecha de a_c apunta del tripulante hacia el eje y crece con la gravedad', () => {
    const e1 = calcularEscena(estadoBase({ a_piso: 4.9 }), 500, 500);
    const e2 = calcularEscena(estadoBase({ a_piso: 9.3 }), 500, 500);
    expect(dist(e1.tripulante, e1.centro)).toBeCloseTo(e1.radioAro, 9);
    expect(dist(e1.puntaAc, e1.centro)).toBeLessThan(e1.radioAro);
    expect(dist(e2.puntaAc, e2.tripulante)).toBeGreaterThan(dist(e1.puntaAc, e1.tripulante));
  });

  it('sin gravedad no hay flecha', () => {
    const e = calcularEscena(estadoBase({ a_piso: 0 }), 500, 500);
    expect(dist(e.puntaAc, e.tripulante)).toBeCloseTo(0, 9);
  });

  it('polarAPantalla invierte el eje y de la pantalla', () => {
    expect(polarAPantalla({ x: 0, y: 0 }, 1, 10, Math.PI / 2).y).toBeCloseTo(-10, 9);
  });
});

describe('barra de escala', () => {
  it('elige un largo redondo de al menos 60 px', () => {
    expect(barraEscala(160 / 240)).toEqual({ metros: 100, px: 100 * (160 / 240) });
    expect(barraEscala(2).metros).toBe(50);
  });
});

describe('escala fija con saltos de zoom', () => {
  const conR = (R: number) => estadoBase({ config: { ...CONFIG_REFERENCIA, R }, r_a: CONFIG_REFERENCIA.r_hub });

  it('salta 1:25 → 1:50 → 1:100 solo cuando el aro ya no cabe', () => {
    expect(nivelZoom(60)).toBe(25);
    expect(nivelZoom(100)).toBe(25);
    expect(nivelZoom(101)).toBe(50);
    expect(nivelZoom(200)).toBe(50);
    expect(nivelZoom(201)).toBe(100);
    expect(nivelZoom(400)).toBe(100);
  });

  it('dentro de un nivel la escala no cambia y la estación se ve crecer con R', () => {
    const a = calcularEscena(conR(120), 500, 500);
    const b = calcularEscena(conR(180), 500, 500);
    expect(a.zoom).toBe(50);
    expect(b.zoom).toBe(50);
    expect(b.escala).toBe(a.escala);
    expect(b.radioAro / a.radioAro).toBeCloseTo(180 / 120, 9);
  });

  it('en el máximo de cada nivel el aro sigue cabiendo en el lienzo', () => {
    for (const R of [100, 200, 400]) {
      const e = calcularEscena(conR(R), 500, 500);
      expect(e.radioAro).toBeLessThanOrEqual(250);
    }
  });
});

describe('propulsores', () => {
  it('son dos, sobre el aro y en lados opuestos (par de fuerzas)', () => {
    const e = calcularEscena(estadoBase({ theta: 0.3 }), 500, 500);
    expect(e.propulsores).toHaveLength(2);
    for (const p of e.propulsores) expect(dist(p.pos, e.centro)).toBeCloseTo(e.radioAro, 9);
    const [a, b] = e.propulsores;
    expect((a!.pos.x + b!.pos.x) / 2).toBeCloseTo(e.centro.x, 9);
    expect((a!.pos.y + b!.pos.y) / 2).toBeCloseTo(e.centro.y, 9);
  });

  it('la dirección de giro es tangente al aro y antihoraria', () => {
    const e = calcularEscena(estadoBase({ theta: 0 }), 500, 500);
    const p = e.propulsores[0]!; // arriba del eje (θ + π/2)
    const radial = { x: p.pos.x - e.centro.x, y: p.pos.y - e.centro.y };
    expect(radial.x * p.giro.x + radial.y * p.giro.y).toBeCloseTo(0, 9); // tangente
    expect(p.giro.x).toBeCloseTo(-1, 9); // arriba del eje, antihorario va hacia la izquierda
  });
});
