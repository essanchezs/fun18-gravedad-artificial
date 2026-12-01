// Corte transversal de la estación en Canvas 2D (Avance 1, Figura 1, zona "Visualización").
//
// Sirve para entender qué está pasando, no para medir (Tabla 4): dibuja el aro, el hub, los
// radios, el ascensor y el tripulante en las posiciones que da el Estado. La geometría en
// píxeles sale de geometria.ts; aquí solo se pinta. Se ve nítido en pantallas HiDPI, se
// adapta al tamaño del contenedor y toma los colores del tema (claro u oscuro).
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Estado } from '../../fisica/tipos';
import { periodoOrbital } from '../../fisica/orbita';
import { aG, aRpm, aToneladas, fijo } from '../unidades';
import { barraEscala, calcularEscena, type Punto } from './geometria';

interface Paleta {
  tinta: string;
  suave: string;
  estructura: string;
  ascensor: string;
  tripulante: string;
  camion: string;
  flecha: string;
  giro: string;
  fondoHub: string;
  fuente: string;
}

function leerPaleta(el: HTMLElement): Paleta {
  const css = getComputedStyle(el);
  const v = (nombre: string) => css.getPropertyValue(nombre).trim();
  return {
    tinta: v('--tinta'),
    suave: v('--tinta-suave'),
    estructura: v('--estructura'),
    ascensor: v('--color-ascensor'),
    tripulante: v('--color-tripulante'),
    camion: v('--color-camion'),
    flecha: v('--color-flecha'),
    giro: v('--color-giro'),
    fondoHub: v('--superficie'),
    fuente: v('--fuente-mono') || 'monospace',
  };
}

function flecha(ctx: CanvasRenderingContext2D, desde: Punto, hasta: Punto, color: string, punta = 8): void {
  const ang = Math.atan2(hasta.y - desde.y, hasta.x - desde.x);
  if (Math.hypot(hasta.x - desde.x, hasta.y - desde.y) < 2) return;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(desde.x, desde.y);
  ctx.lineTo(hasta.x, hasta.y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hasta.x, hasta.y);
  ctx.lineTo(hasta.x - punta * Math.cos(ang - 0.4), hasta.y - punta * Math.sin(ang - 0.4));
  ctx.lineTo(hasta.x - punta * Math.cos(ang + 0.4), hasta.y - punta * Math.sin(ang + 0.4));
  ctx.closePath();
  ctx.fill();
}

/** Generador determinista (LCG) para que el fondo sea siempre el mismo. */
function generador(semilla: number): () => number {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/**
 * Estrellas en coordenadas polares alrededor del centro del lienzo: ángulo y radio normalizado
 * (1 = media diagonal), para poder girar el cielo completo sin dejar esquinas vacías.
 */
const ESTRELLAS = (() => {
  const azar = generador(20261203);
  return Array.from({ length: 220 }, () => ({
    a: azar() * 2 * Math.PI,
    r: Math.sqrt(azar()),
    tam: 0.4 + azar() * 1.1,
    brillo: 0.35 + azar() * 0.65,
  }));
})();

/** Manchas de continentes y nubes de la Tierra (ángulo sobre la superficie, tamaño, color). */
const SUPERFICIE = (() => {
  const azar = generador(1969);
  return Array.from({ length: 180 }, (_, i) => ({
    a: azar() * 2 * Math.PI,
    prof: 0.02 + azar() * 0.1,
    tam: 0.025 + azar() * 0.07,
    nube: i % 3 === 0,
  }));
})();

/**
 * Cuerpos lejanos (dirección fija respecto de las estrellas). Posición angular en el cielo y
 * radio aparente en px; no están a escala, son referencia visual.
 */
const CUERPOS = [
  { nombre: 'Luna', a: -0.9, r: 0.72, px: 16, color: '#d9d6cf', sombra: '#8f8b84' },
  { nombre: 'Marte', a: 2.4, r: 0.8, px: 3.2, color: '#e0703f', sombra: '#a8401c' },
  { nombre: 'Júpiter', a: 3.6, r: 0.62, px: 4.2, color: '#e8cfa2', sombra: '#b08c5c' },
] as const;

/**
 * Fondo espacial en el marco de la órbita: la cámara acompaña a la estación con la Tierra siempre
 * abajo. En ese marco el cielo (estrellas, Luna y planetas, que están fijos respecto de las
 * estrellas) da una vuelta por órbita en sentido contrario, y la superficie de la Tierra pasa por
 * debajo a la misma tasa Ω = 2π/T, con T = periodoOrbital(h) de la librería. Nada del fondo está a
 * escala; la estación sí (Escala 1:N).
 */
function fondoEspacial(ctx: CanvasRenderingContext2D, ancho: number, alto: number, giroOrbita: number, p: Paleta): void {
  const cx = ancho / 2;
  const cy = alto / 2;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(ancho, alto) * 0.75);
  grad.addColorStop(0, '#111a2e');
  grad.addColorStop(1, '#05070d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ancho, alto);

  // Cielo: gira −Ω·t alrededor del centro.
  const radioCielo = Math.hypot(ancho, alto) / 2;
  const cielo = (a: number, r: number): Punto => ({
    x: cx + r * radioCielo * Math.cos(a - giroOrbita),
    y: cy + r * radioCielo * Math.sin(a - giroOrbita),
  });
  ctx.fillStyle = '#dfe7ff';
  for (const s of ESTRELLAS) {
    const q = cielo(s.a, s.r);
    if (q.x < -2 || q.x > ancho + 2 || q.y < -2 || q.y > alto + 2) continue;
    ctx.globalAlpha = s.brillo;
    ctx.beginPath();
    ctx.arc(q.x, q.y, s.tam, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = `10px ${p.fuente}`;
  ctx.textAlign = 'center';
  for (const c of CUERPOS) {
    const q = cielo(c.a, c.r);
    if (q.x < -30 || q.x > ancho + 30 || q.y < -30 || q.y > alto + 30) continue;
    const g = ctx.createRadialGradient(q.x - c.px * 0.35, q.y - c.px * 0.35, c.px * 0.1, q.x, q.y, c.px);
    g.addColorStop(0, c.color);
    g.addColorStop(1, c.sombra);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(q.x, q.y, c.px, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = 'rgba(223, 231, 255, 0.55)';
    ctx.fillText(c.nombre, q.x, q.y + c.px + 12);
  }

  // Tierra: siempre abajo (nadir). Se ve solo el borde, con la atmósfera.
  const rT = Math.max(ancho, alto) * 1.6;
  const tierra = { x: cx, y: alto + rT - alto * 0.11 };
  ctx.save();
  ctx.beginPath();
  ctx.arc(tierra.x, tierra.y, rT, 0, 2 * Math.PI);
  ctx.clip();
  const mar = ctx.createRadialGradient(tierra.x, tierra.y - rT, 0, tierra.x, tierra.y - rT, alto * 0.25);
  mar.addColorStop(0, '#2f6fb5');
  mar.addColorStop(1, '#0b2a55');
  ctx.fillStyle = mar;
  ctx.fillRect(0, 0, ancho, alto);
  // La superficie pasa por debajo a Ω: cada mancha avanza sobre el borde del planeta.
  for (const m of SUPERFICIE) {
    const a = m.a - giroOrbita;
    const rr = rT * (1 - m.prof * 0.5);
    const x = tierra.x + rr * Math.cos(a);
    const y = tierra.y + rr * Math.sin(a);
    if (y > alto + 80 || x < -200 || x > ancho + 200) continue;
    ctx.fillStyle = m.nube ? 'rgba(255, 255, 255, 0.55)' : 'rgba(76, 140, 74, 0.85)';
    ctx.beginPath();
    ctx.ellipse(x, y, ancho * m.tam, ancho * m.tam * 0.35, a + Math.PI / 2, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
  const atm = ctx.createRadialGradient(tierra.x, tierra.y, rT - 2, tierra.x, tierra.y, rT + 22);
  atm.addColorStop(0, 'rgba(120, 190, 255, 0.85)');
  atm.addColorStop(1, 'rgba(120, 190, 255, 0)');
  ctx.fillStyle = atm;
  ctx.beginPath();
  ctx.arc(tierra.x, tierra.y, rT + 22, 0, 2 * Math.PI);
  ctx.arc(tierra.x, tierra.y, rT, 0, 2 * Math.PI, true);
  ctx.fill();
}

/** Pseudoazar determinista en [0, 1) a partir de un entero (para el parpadeo y las partículas). */
function ruido(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const PARTICULAS = 14;

/**
 * Propulsor sobre el aro: tobera tangente y, si está encendido, llama con brillo y partículas
 * de escape hacia atrás del empuje. Es solo dibujo: la física del torque está en la librería.
 * signo: +1 acelera el giro (empuja en el sentido antihorario), −1 frena, 0 apagado.
 * ahora: tiempo de pantalla en ms, para animar el parpadeo y el escape.
 */
function propulsor(ctx: CanvasRenderingContext2D, pos: Punto, giro: Punto, signo: number, ahora: number, p: Paleta): void {
  const ang = Math.atan2(giro.y, giro.x);
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(ang);
  // La tobera apunta hacia atrás del empuje: −x si acelera, +x si frena.
  const atras = signo < 0 ? 1 : -1;
  const boca = atras * 14; // salida de la tobera
  if (signo !== 0) {
    const parpadeo = 0.85 + 0.3 * ruido(Math.floor(ahora / 60));
    const largo = 64 * parpadeo;
    ctx.globalCompositeOperation = 'lighter';
    // Brillo alrededor de la salida.
    const halo = ctx.createRadialGradient(boca, 0, 0, boca, 0, 34);
    halo.addColorStop(0, 'rgba(255, 170, 70, 0.55)');
    halo.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(boca, 0, 34, 0, 2 * Math.PI);
    ctx.fill();
    // Llama: blanco → naranja → rojo, con borde difuminado.
    const llama = ctx.createLinearGradient(boca, 0, boca + atras * largo, 0);
    llama.addColorStop(0, '#ffffff');
    llama.addColorStop(0.25, '#ffe27a');
    llama.addColorStop(0.6, '#ff8a2a');
    llama.addColorStop(1, 'rgba(220, 40, 20, 0)');
    ctx.shadowColor = '#ff7a2a';
    ctx.shadowBlur = 18;
    ctx.fillStyle = llama;
    const ancho = 8 * parpadeo;
    ctx.beginPath();
    ctx.moveTo(boca, -ancho);
    ctx.quadraticCurveTo(boca + atras * largo * 0.45, -ancho * 1.1, boca + atras * largo, 0);
    ctx.quadraticCurveTo(boca + atras * largo * 0.45, ancho * 1.1, boca, ancho);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // Partículas de escape: cada una recorre el chorro y se apaga; su posición sale del tiempo.
    for (let i = 0; i < PARTICULAS; i++) {
      const avance = (ahora / 700 + i / PARTICULAS) % 1;
      const ciclo = Math.floor(ahora / 700 + i / PARTICULAS);
      const lateral = (ruido(i * 31 + ciclo) - 0.5) * 2;
      const x = boca + atras * (8 + avance * 80);
      const y = lateral * (4 + avance * 14);
      ctx.globalAlpha = (1 - avance) * 0.9;
      ctx.fillStyle = avance < 0.4 ? '#ffd36b' : '#ff6a2a';
      ctx.beginPath();
      ctx.arc(x, y, 2.2 * (1 - avance) + 0.6, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  // Tobera más grande, metálica, visible aunque esté apagada.
  ctx.fillStyle = '#c3ccdb';
  ctx.strokeStyle = '#5d6a80';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.rect(-10, -7, 20, 14);
  ctx.fill();
  ctx.stroke();
  // Campana de la tobera, abierta hacia atrás del empuje.
  ctx.fillStyle = '#7d8aa3';
  ctx.beginPath();
  ctx.moveTo(atras * 10, -5);
  ctx.lineTo(boca, -9);
  ctx.lineTo(boca, 9);
  ctx.lineTo(atras * 10, 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.flecha;
  ctx.fillRect(-3, -7, 6, 14);
  ctx.restore();
}

function dibujar(ctx: CanvasRenderingContext2D, estado: Estado, ancho: number, alto: number, p: Paleta): void {
  // Marco de la órbita: la cámara sigue a la estación con la Tierra abajo, así que ese marco gira
  // a Ω = 2π/T respecto de las estrellas. La estación se dibuja con su ángulo relativo θ − Ω·t
  // (ω = 0,2 rad/s contra Ω ≈ 0,001 rad/s: casi no se nota en el giro, sí en el cielo).
  const giroOrbita = (2 * Math.PI * estado.t) / periodoOrbital(estado.config.h);
  const e = calcularEscena({ ...estado, theta: estado.theta - giroOrbita }, ancho, alto);
  const { centro } = e;
  ctx.clearRect(0, 0, ancho, alto);
  fondoEspacial(ctx, ancho, alto, giroOrbita, p);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Superficie donde camina la tripulación (cara interna del aro), punteada como en la Figura 2.
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = p.suave;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(centro.x, centro.y, e.radioAro - 7, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.setLineDash([]);

  // Radios estructurales.
  ctx.strokeStyle = p.estructura;
  ctx.lineWidth = 2.5;
  for (const r of e.radios) {
    ctx.beginPath();
    ctx.moveTo(r.desde.x, r.desde.y);
    ctx.lineTo(r.hasta.x, r.hasta.y);
    ctx.stroke();
  }

  // Aro.
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(centro.x, centro.y, e.radioAro, 0, 2 * Math.PI);
  ctx.stroke();

  // Propulsores: llama mientras aplican torque (encendido o frenado), según la fase del Estado.
  const signo = estado.fase === 'encendido' ? 1 : estado.fase === 'frenado' && estado.omega > 0 ? -1 : 0;
  const ahora = typeof performance !== 'undefined' ? performance.now() : 0;
  for (const prop of e.propulsores) propulsor(ctx, prop.pos, prop.giro, signo, ahora, p);

  // Hub con el eje de rotación saliendo del plano (⊙).
  ctx.fillStyle = p.fondoHub;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centro.x, centro.y, e.radioHub, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.flecha;
  ctx.beginPath();
  ctx.arc(centro.x, centro.y, 2.5, 0, 2 * Math.PI);
  ctx.fill();

  // Sentido de giro: arco con punta, fuera del aro, arriba a la izquierda.
  if (estado.omega > 0) {
    const rArco = e.radioAro + 18;
    const a0 = (-5 * Math.PI) / 8; // ángulos de canvas (y hacia abajo)
    const a1 = (-7 * Math.PI) / 8;
    ctx.strokeStyle = p.giro;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centro.x, centro.y, rArco, a0, a1, true);
    ctx.stroke();
    const fin = { x: centro.x + rArco * Math.cos(a1), y: centro.y + rArco * Math.sin(a1) };
    const antes = { x: centro.x + rArco * Math.cos(a1 + 0.12), y: centro.y + rArco * Math.sin(a1 + 0.12) };
    flecha(ctx, antes, fin, p.giro, 9);
    ctx.font = `600 12px ${p.fuente}`;
    ctx.fillStyle = p.giro;
    ctx.textAlign = 'right';
    ctx.fillText(`ω = ${fijo(aRpm(estado.omega), 2)} rpm`, centro.x - e.radioAro * 0.62, centro.y - e.radioAro - 14);
  }

  // Gravedad aparente sobre el tripulante: flecha hacia el eje.
  flecha(ctx, e.tripulante, e.puntaAc, p.flecha);
  ctx.fillStyle = p.tripulante;
  ctx.beginPath();
  ctx.arc(e.tripulante.x, e.tripulante.y, 6, 0, 2 * Math.PI);
  ctx.fill();

  // Camión de carga: apoyado en la cara interna del aro, con la caja tangente al piso y dos ruedas.
  if (estado.config.m_c > 0) {
    ctx.save();
    ctx.translate(e.camion.x, e.camion.y);
    ctx.rotate(e.anguloCamion);
    // En este marco local, −y apunta al piso del aro (hacia afuera) y +y hacia el eje; +x va en contra
    // del giro. Las ruedas van sobre el piso y la cabina, adelante en el sentido en que avanza.
    if (estado.u_c >= 0) ctx.scale(-1, 1);
    ctx.fillStyle = p.camion;
    ctx.beginPath();
    ctx.roundRect(-11, -3, 16, 10, 2); // caja de carga
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(6, -3, 6, 7, 2); // cabina, más baja que la caja
    ctx.fill();
    ctx.fillStyle = '#1b2333';
    ctx.fillRect(9, 0, 2.5, 2.5); // ventana
    for (const x of [-7, 8]) {
      ctx.beginPath();
      ctx.arc(x, -4, 2.4, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ascensor.
  const lado = 13;
  ctx.save();
  ctx.translate(e.ascensor.x, e.ascensor.y);
  ctx.rotate(e.anguloAscensor);
  ctx.fillStyle = p.ascensor;
  ctx.fillRect(-lado / 2, -lado / 2, lado, lado);
  ctx.restore();

  // Etiquetas. Van hacia el interior del aro para no chocar con él ni salirse del lienzo.
  ctx.font = `12px ${p.fuente}`;
  interface Caja { x0: number; y0: number; x1: number; y1: number }
  // Caja que ocuparía una etiqueta centrada en `ancla` (ya ajustada para no salirse del lienzo).
  const medir = (lineas: Array<[string, string]>, ancla: Punto): Caja & { x: number } => {
    const anchoTexto = Math.max(...lineas.map(([t]) => ctx.measureText(t).width));
    const x = Math.min(Math.max(ancla.x, anchoTexto / 2 + 4), ancho - anchoTexto / 2 - 4);
    const altoTexto = lineas.length * 15;
    return { x, x0: x - anchoTexto / 2 - 3, x1: x + anchoTexto / 2 + 3, y0: ancla.y - altoTexto / 2 - 2, y1: ancla.y + altoTexto / 2 + 2 };
  };
  const seCruzan = (a: Caja, b: Caja) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const etiqueta = (lineas: Array<[string, string]>, ancla: Punto): Caja => {
    const caja = medir(lineas, ancla);
    ctx.textAlign = 'center';
    lineas.forEach(([texto, color], i) => {
      ctx.fillStyle = color;
      ctx.fillText(texto, caja.x, ancla.y + 4 + (i - (lineas.length - 1) / 2) * 15);
    });
    return caja;
  };
  // Punto a `px` píxeles de `desde`, en dirección al eje.
  const haciaEje = (desde: Punto, px: number): Punto => {
    const d = Math.hypot(centro.x - desde.x, centro.y - desde.y) || 1;
    return { x: desde.x + ((centro.x - desde.x) / d) * px, y: desde.y + ((centro.y - desde.y) / d) * px };
  };

  const lineasTripulante: Array<[string, string]> = [['tripulante', p.tripulante]];
  if (estado.a_piso > 0) lineasTripulante.push([`a_c = ${fijo(aG(estado.a_piso), 2)} g`, p.flecha]);
  const largoFlecha = Math.hypot(e.puntaAc.x - e.tripulante.x, e.puntaAc.y - e.tripulante.y);
  const cajaTripulante = etiqueta(lineasTripulante, haciaEje(e.tripulante, largoFlecha + 30));

  // El ascensor se rotula del lado del aro mientras está cerca del hub, y del lado del eje en el resto,
  // corrido a un costado del radio para no tapar la línea. Si choca con la etiqueta del tripulante,
  // se prueba el otro costado y luego más lejos sobre el radio.
  const distEje = Math.hypot(e.ascensor.x - centro.x, e.ascensor.y - centro.y);
  const sobreRadio = distEje < e.radioAro * 0.35 ? haciaEje(e.ascensor, -46) : haciaEje(e.ascensor, 34);
  const perp = { x: -(e.ascensor.y - centro.y) / (distEje || 1), y: (e.ascensor.x - centro.x) / (distEje || 1) };
  const lineasAscensor: Array<[string, string]> = [[`ascensor · ${fijo(aToneladas(estado.config.m_a), 0)} t`, p.tinta]];
  // Primero a los costados del radio y, si todo choca, más adentro o más afuera sobre el mismo radio.
  const sentidoRadial = distEje < e.radioAro * 0.35 ? -1 : 1;
  const candidatos: Punto[] = [0, 30, 60, -30].flatMap((extra) => {
    const base = extra === 0 ? sobreRadio : haciaEje(sobreRadio, sentidoRadial * extra);
    return [16, -16, 34, -34, 52, -52].map((d) => ({ x: base.x + perp.x * d, y: base.y + perp.y * d }));
  });
  const libre = candidatos.find((c) => !seCruzan(medir(lineasAscensor, c), cajaTripulante)) ?? candidatos[0]!;
  const cajaAscensor = etiqueta(lineasAscensor, libre);

  // El camión se rotula hacia el eje, en la primera posición que no choque con las otras etiquetas.
  if (estado.config.m_c > 0) {
    const lineasCamion: Array<[string, string]> = [[`camión · ${fijo(aToneladas(Math.min(estado.config.m_c, estado.config.M_aro)), 0)} t`, p.camion]];
    const cajaCamion = { x0: e.camion.x - 15, x1: e.camion.x + 15, y0: e.camion.y - 15, y1: e.camion.y + 15 };
    // Primero por fuera del aro, pegada al camión; si choca, corrida a lo largo del aro; si todo choca,
    // por dentro. Nunca sobre la placa de la escala (abajo) ni fuera del lienzo.
    const dC = Math.hypot(e.camion.x - centro.x, e.camion.y - centro.y) || 1;
    const tan = { x: -(e.camion.y - centro.y) / dC, y: (e.camion.x - centro.x) / dC };
    const corrida = (d: number, t: number) => {
      const q = haciaEje(e.camion, d);
      return { x: q.x + tan.x * t, y: q.y + tan.y * t };
    };
    const posiciones = [
      ...[-24, -40].flatMap((d) => [0, 35, -35, 70, -70].map((t) => corrida(d, t))),
      ...[30, 46, 62].flatMap((d) => [0, 50, -50, 90, -90].map((t) => corrida(d, t))),
    ];
    const obstaculos = [
      cajaTripulante,
      cajaAscensor,
      cajaCamion,
      ...e.propulsores.map(({ pos }) => ({ x0: pos.x - 20, x1: pos.x + 20, y0: pos.y - 20, y1: pos.y + 20 })),
      { x0: 0, x1: ancho, y0: alto - 44, y1: alto }, // placas de la escala
    ];
    const libreCamion =
      posiciones.find((c) => {
        const caja = medir(lineasCamion, c);
        return caja.y0 > 4 && obstaculos.every((o) => !seCruzan(caja, o));
      }) ?? posiciones[0]!;
    // Si la etiqueta quedó lejos, una línea fina la une con el camión para que no haya dudas.
    if (Math.hypot(libreCamion.x - e.camion.x, libreCamion.y - e.camion.y) > 34) {
      ctx.save();
      ctx.strokeStyle = p.camion;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(e.camion.x, e.camion.y);
      ctx.lineTo(libreCamion.x, libreCamion.y + (libreCamion.y > e.camion.y ? -8 : 8));
      ctx.stroke();
      ctx.restore();
    }
    etiqueta(lineasCamion, libreCamion);
  }

  // Barra de escala y nivel de zoom, sobre una placa oscura para que se lean encima de la Tierra y sus nubes.
  ctx.save();
  const barra = barraEscala(e.escala);
  const y = alto - 18;
  const textoZoom = `Escala 1:${e.zoom} · fondo no a escala`;
  const textoBarra = `${barra.metros} m`;
  const placa = (x: number, ancho_: number) => {
    ctx.fillStyle = 'rgba(8, 12, 20, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y - 24, ancho_, 34, 6);
    ctx.fill();
  };
  placa(8, Math.max(barra.px, ctx.measureText(textoBarra).width) + 16);
  const anchoZoom = ctx.measureText(textoZoom).width + 16;
  placa(ancho - 8 - anchoZoom, anchoZoom);

  const claro = '#e6ebf5'; // la placa es oscura en los dos temas
  ctx.strokeStyle = claro;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, y);
  ctx.lineTo(16 + barra.px, y);
  ctx.moveTo(16, y - 4);
  ctx.lineTo(16, y + 4);
  ctx.moveTo(16 + barra.px, y - 4);
  ctx.lineTo(16 + barra.px, y + 4);
  ctx.stroke();
  ctx.fillStyle = claro;
  ctx.textAlign = 'left';
  ctx.fillText(textoBarra, 16, y - 8);

  // Nivel de zoom de la escala fija.
  ctx.textAlign = 'right';
  ctx.fillText(textoZoom, ancho - 16, y - 8);
  ctx.restore();
}

export function CorteTransversal({ estado }: { readonly estado: Estado }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const tamano = useRef({ ancho: 0, alto: 0 });
  const ultimo = useRef(estado);
  ultimo.current = estado;

  const pintar = () => {
    const canvas = lienzo.current;
    const div = contenedor.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !div || !ctx || tamano.current.ancho === 0) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dibujar(ctx, ultimo.current, tamano.current.ancho, tamano.current.alto, leerPaleta(div));
  };

  // Ajusta el lienzo al contenedor (y a la densidad de píxeles) cada vez que cambia de tamaño.
  useEffect(() => {
    const div = contenedor.current;
    const canvas = lienzo.current;
    if (!div || !canvas) return;
    const ajustar = () => {
      const { width, height } = div.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      tamano.current = { ancho: width, alto: height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      pintar();
    };
    const obs = new ResizeObserver(ajustar);
    obs.observe(div);
    // Repintar si el sistema cambia entre tema claro y oscuro.
    const tema = window.matchMedia('(prefers-color-scheme: dark)');
    tema.addEventListener('change', pintar);
    ajustar();
    return () => {
      obs.disconnect();
      tema.removeEventListener('change', pintar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Antes de que el navegador pinte, para que el dibujo y los números del mismo cuadro coincidan.
  useLayoutEffect(pintar, [estado]);

  return (
    <div ref={contenedor} className="corte">
      <canvas
        ref={lienzo}
        role="img"
        aria-label={`Corte transversal de la estación: ascensor a ${fijo(estado.r_a, 0)} m del eje, gravedad en el aro ${fijo(aG(estado.a_piso), 2)} g`}
      />
    </div>
  );
}
