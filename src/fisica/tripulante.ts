// Peso aparente y Coriolis sobre el tripulante (Avance 1, sección 5.7).

/**
 * Normal que el piso ejerce sobre el tripulante: N = m_t·(ω·R + u)²/R.
 * m_t [kg], ω [rad/s], R [m], u [m/s] (+ a favor del giro) → N [N].
 */
export function pesoAparente(m_t: number, omega: number, R: number, u: number): number {
  const v = omega * R + u;
  return (m_t * v * v) / R;
}

/** Magnitud de Coriolis: a_Cor = 2·ω·v_rel. ω [rad/s], v_rel [m/s] → a_Cor [m/s²]. */
export function aceleracionCoriolis(omega: number, v_rel: number): number {
  return 2 * omega * Math.abs(v_rel);
}

/** Las tres partes de la aceleración que siente quien se mueve tangencialmente sobre el aro [m/s²]. */
export interface DescomposicionCaminata {
  readonly centripeta: number; // ω²·R: la gravedad aparente de quien está quieto en el piso
  readonly coriolis: number; // 2·ω·u: Coriolis, radial para un movimiento tangencial; + lo aprieta contra el piso
  readonly relativa: number; // u²/R: centrípeta de la propia caminata sobre un piso curvo
  readonly total: number; // suma de las tres = (ω·R + u)²/R
}

/**
 * Separa la aceleración de quien camina con rapidez u sobre el aro (Entrega Final).
 *
 * En el marco inercial el tripulante gira con v = ω·R + u, así que necesita (ωR + u)²/R hacia el eje.
 * Al desarrollar el cuadrado aparecen tres términos con significado propio: la gravedad aparente ω²R,
 * Coriolis 2ωu y la centrípeta relativa u²/R. Con u = 1,4 m/s y ω = 0,186 rad/s, Coriolis es 0,52 m/s²
 * (≈ 6 % de la gravedad) y u²/R apenas 0,008 m/s²: por eso caminar a favor del giro se siente más pesado.
 *
 * ω [rad/s], R [m], u [m/s] (+ a favor del giro).
 */
export function descomponerCaminata(omega: number, R: number, u: number): DescomposicionCaminata {
  const centripeta = omega * omega * R;
  const coriolis = 2 * omega * u;
  const relativa = (u * u) / R;
  return { centripeta, coriolis, relativa, total: centripeta + coriolis + relativa };
}

/**
 * Fuerza lateral que los rieles le hacen al ascensor mientras sube o baja: F = 2·m_a·ω·v_a.
 * Es Coriolis para un movimiento radial: la cabina "quiere" quedarse atrás del giro al subir y
 * adelantarse al bajar, y el riel la empuja. Ese empuje es justamente el torque interno que
 * cambia ω con L constante. m_a [kg], ω [rad/s], v_a [m/s] (+ hacia el aro) → F [N].
 */
export function fuerzaCoriolisAscensor(m_a: number, omega: number, v_a: number): number {
  return 2 * m_a * omega * v_a;
}
