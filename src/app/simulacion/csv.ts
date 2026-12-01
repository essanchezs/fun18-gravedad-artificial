// Exportación a CSV de la corrida en vivo (la que el docente explora en la consola).
//
// El formato lo arma la librería (src/fisica/salida.ts), la misma función que usa `pnpm headless`,
// así que ambos archivos se leen igual: una fila por segundo simulado, más el último estado. Sin DOM:
// la descarga vive en App.tsx; aquí solo se arma el texto, así que se prueba con Vitest.
import { COLUMNAS_CSV, serieACsv } from '../../fisica/salida';
import type { Estado } from '../../fisica/tipos';

export { COLUMNAS_CSV };

/** CSV de la serie: una fila cada `segundosPorFila` s simulados (como headless) y siempre el último estado. */
export function corridaACsv(serie: readonly Estado[], segundosPorFila = 1): string {
  return serieACsv(serie, segundosPorFila);
}
