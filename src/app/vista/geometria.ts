// Geometría del corte transversal en píxeles, a partir del Estado (Avance 1, Figuras 1 y 2).
//
// Solo traduce posiciones: no calcula física. El ángulo θ, la posición del ascensor r_a y la
// gravedad aparente salen del Estado que entrega la librería. Separado del dibujo en Canvas
// para poder probarlo sin navegador.
import type { Estado } from '../../fisica/tipos';
import { aG } from '../unidades';

export interface Punto {
  readonly x: number;
  readonly y: number;
}

export interface Escena {
  readonly centro: Punto;
  /** Píxeles por metro. */
  readonly escala: number;
  /** Nivel de zoom N de la escala 1:N (25, 50 o 100). */
  readonly zoom: NivelZoom;
  readonly radioAro: number; // [px]
  readonly radioHub: number; // [px]
  /** Extremos de cada radio estructural, del borde del hub al aro. */
  readonly radios: readonly { readonly desde: Punto; readonly hasta: Punto }[];
  /** Posición del ascensor sobre el radio 0, a la distancia r_a del eje. */
  readonly ascensor: Punto;
  /** Posición del tripulante sobre la cara interna del aro. */
  readonly tripulante: Punto;
  /** Camión de carga sobre la cara interna del aro: centro y ángulo de pantalla de su tangente [rad]. */
  readonly camion: Punto;
  readonly anguloCamion: number;
  /** Punta de la flecha de a_c, que apunta del tripulante hacia el eje. */
  readonly puntaAc: Punto;
  /** Ángulo de pantalla del radio del ascensor [rad], para orientar su etiqueta. */
  readonly anguloAscensor: number;
  /**
   * Los dos propulsores, en lados opuestos del aro (un par de fuerzas: torque puro, sin empujar
   * la estación). `giro` es el vector unitario de pantalla tangente al aro en el sentido de giro
   * positivo (antihorario).
   */
  readonly propulsores: readonly { readonly pos: Punto; readonly giro: Punto }[];
}

/** Fracción del lado menor del lienzo que ocupa el diámetro de la vista en cada nivel de zoom. */
const OCUPACION = 0.8;

/**
 * Escala fija con saltos de zoom (retroalimentación del Avance 2): la vista es como una foto.
 * Si el radio del aro crece, la estación se ve crecer; la escala solo cambia de un salto cuando
 * ya no cabe. En el nivel 1:N la vista abarca un radio de METROS_POR_NIVEL·N metros:
 * 1:25 → 100 m, 1:50 → 200 m, 1:100 → 400 m (el máximo del panel de parámetros).
 */
export const NIVELES_ZOOM = [25, 50, 100] as const;
export type NivelZoom = (typeof NIVELES_ZOOM)[number];
const METROS_POR_NIVEL = 4;

/** El nivel más cercano en el que el aro de radio R [m] todavía cabe en la vista. */
export function nivelZoom(R: number): NivelZoom {
  return NIVELES_ZOOM.find((n) => R <= METROS_POR_NIVEL * n) ?? NIVELES_ZOOM[NIVELES_ZOOM.length - 1]!;
}

/** Radio en metros que abarca la vista en el nivel de zoom dado. */
export function radioVista(zoom: NivelZoom): number {
  return METROS_POR_NIVEL * zoom;
}
/** Separación inicial entre el tripulante y el camión estacionado [rad] (≈ 17°). */
const DESFASE_CAMION = 0.3;
/** Largo de la flecha de a_c: esta fracción del radio por cada g de gravedad aparente. */
const FLECHA_POR_G = 0.28;

/**
 * Pasa de coordenadas polares de la estación (r [m], ángulo [rad] antihorario, como en la
 * Figura 2) a píxeles de pantalla, donde el eje y crece hacia abajo.
 */
export function polarAPantalla(centro: Punto, escala: number, r: number, angulo: number): Punto {
  return { x: centro.x + r * escala * Math.cos(angulo), y: centro.y - r * escala * Math.sin(angulo) };
}

export function calcularEscena(estado: Estado, ancho: number, alto: number): Escena {
  const { R, r_hub } = estado.config;
  const n = Math.max(1, Math.round(estado.config.n));
  const centro = { x: ancho / 2, y: alto / 2 };
  const zoom = nivelZoom(R);
  // La escala depende solo del nivel de zoom, no de R: dentro de un nivel la estación crece con R.
  const escala = (Math.min(ancho, alto) * OCUPACION) / (2 * radioVista(zoom));
  // El hub real mide 12 m contra 240 m del aro: se dibuja con un mínimo para que se vea.
  const radioHub = Math.max(r_hub * escala, 10);
  const r_hubDibujo = radioHub / escala;

  const radios = Array.from({ length: n }, (_, k) => {
    const angulo = estado.theta + (2 * Math.PI * k) / n;
    return { desde: polarAPantalla(centro, escala, r_hubDibujo, angulo), hasta: polarAPantalla(centro, escala, R, angulo) };
  });

  // El ascensor recorre el radio 0 entre el hub y el aro.
  const r_aDibujo = r_hubDibujo + ((estado.r_a - r_hub) / (R - r_hub)) * (R - r_hubDibujo);
  const ascensor = polarAPantalla(centro, escala, r_aDibujo, estado.theta);

  // El tripulante arranca sobre el aro a medio camino entre el último radio y el del ascensor, y camina phi_t.
  const anguloTripulante = estado.theta - Math.PI / n + (estado.phi_t ?? 0);
  const tripulante = polarAPantalla(centro, escala, R, anguloTripulante);
  const largoFlecha = Math.min(aG(estado.a_piso) * FLECHA_POR_G, 0.6) * R;
  const puntaAc = polarAPantalla(centro, escala, R - largoFlecha, anguloTripulante);

  // El camión arranca estacionado sobre el piso del aro, un poco detrás del tripulante, y avanza phi_c.
  // Se dibuja apoyado en la cara interna: su centro queda 7 px hacia el eje.
  const anguloC = estado.theta - Math.PI / n - DESFASE_CAMION + (estado.phi_c ?? 0);
  const camion = polarAPantalla(centro, escala, R - 7 / escala, anguloC);

  // Propulsores a 90° del radio del ascensor y a 270°, montados sobre el aro.
  const propulsores = [Math.PI / 2, (3 * Math.PI) / 2].map((desfase) => {
    const a = estado.theta + desfase;
    // Tangente antihoraria (−sin a, cos a) en coordenadas de la estación; en pantalla y crece hacia abajo.
    return { pos: polarAPantalla(centro, escala, R, a), giro: { x: -Math.sin(a), y: -Math.cos(a) } };
  });

  return {
    centro,
    escala,
    zoom,
    propulsores,
    radioAro: R * escala,
    radioHub,
    radios,
    ascensor,
    tripulante,
    puntaAc,
    anguloAscensor: -estado.theta,
    camion,
    anguloCamion: -anguloC + Math.PI / 2,
  };
}

/** Largo "redondo" para la barra de escala (10, 20, 50, 100… m) que mida entre 40 y 120 px. */
export function barraEscala(escala: number): { metros: number; px: number } {
  const candidatos = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
  const metros = candidatos.find((m) => m * escala >= 60) ?? candidatos[candidatos.length - 1]!;
  return { metros, px: metros * escala };
}
