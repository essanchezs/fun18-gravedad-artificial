/**
 * Ejecución headless: corre un escenario fijo de la librería sin interfaz gráfica, escribe la
 * evolución temporal en un CSV y deja un archivo de auditoría al lado.
 *
 *   pnpm headless                                   → escenario «referencia», escribe salida.csv
 *   pnpm headless mi-corrida.csv                     → el mismo escenario, en otro archivo
 *   pnpm headless --escenario completo               → camión, caminata y regreso del ascensor
 *   pnpm headless otra.csv --escenario encendido --dt 0.1
 *
 * Escenarios: referencia (Avance 1: encendido y traslado de 20 t al aro), encendido (solo el
 * encendido) y completo (además, el camión de carga y el tripulante en movimiento, y el regreso del
 * ascensor al hub). Están definidos en src/fisica/escenarios.ts.
 *
 * Reproducible y auditable:
 *   · la misma corrida da el mismo CSV, byte a byte (no hay azar ni reloj; no se escribe la fecha);
 *   · junto al CSV se escribe <archivo>.meta.json con el escenario, la configuración, la maniobra,
 *     el dt, las columnas, el SHA-256 del CSV y el resultado de cada verificación analítica;
 *   · si alguna verificación falla, el proceso termina con código 1 (sirve en CI).
 *
 * No importa nada de la interfaz: usa solo la librería de física.
 */
// @ts-nocheck — script de ejecución, no forma parte de la librería: corre con tsx y queda
// fuera de `tsconfig.json` a propósito, para no meterle los tipos de Node a src/fisica/.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { DT_REFERENCIA, g0 } from '../src/fisica/constantes';
import { ESCENARIOS, verificar } from '../src/fisica/escenarios';
import { COLUMNAS_CSV, serieACsv } from '../src/fisica/salida';
import { simular } from '../src/fisica/simulador';

/** Una fila por segundo simulado, para que el CSV sea legible sin perder la forma. */
const SEGUNDOS_POR_FILA = 1;

function leerArgumentos(argv: string[]) {
  let destino = 'salida.csv';
  let escenario = 'referencia';
  let dt = DT_REFERENCIA;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--escenario') escenario = argv[++i] ?? '';
    else if (a === '--dt') dt = Number(argv[++i]);
    else if (!a.startsWith('--')) destino = a;
  }
  if (!ESCENARIOS[escenario]) {
    console.error(`Escenario desconocido: «${escenario}». Opciones: ${Object.keys(ESCENARIOS).join(', ')}`);
    process.exit(2);
  }
  if (!(dt > 0) || !Number.isFinite(dt)) {
    console.error(`dt inválido: ${dt}. Debe ser un número positivo en segundos.`);
    process.exit(2);
  }
  return { destino, escenario: ESCENARIOS[escenario], dt };
}

function main(): void {
  const { destino, escenario, dt } = leerArgumentos(process.argv.slice(2));
  const config = escenario.config;

  console.log(`Escenario «${escenario.nombre}»: ${escenario.descripcion}`);
  console.log(`  R = ${config.R} m, tau = ${config.tau.toExponential(1)} N·m, t_enc = ${config.t_enc} s, dt = ${dt} s`);

  const serie = simular(config, escenario.maniobra, dt);
  const csv = serieACsv(serie, SEGUNDOS_POR_FILA);
  writeFileSync(destino, csv, 'utf8');
  const sha256 = createHash('sha256').update(csv, 'utf8').digest('hex');

  const verificaciones = verificar(escenario, serie);
  const filas = csv.trim().split('\n').length - 1;
  const meta = {
    escenario: escenario.nombre,
    descripcion: escenario.descripcion,
    dt_s: dt,
    segundos_por_fila: SEGUNDOS_POR_FILA,
    config: config,
    maniobra: escenario.maniobra,
    pasos: serie.length - 1,
    t_final_s: serie[serie.length - 1]!.t,
    filas,
    columnas: COLUMNAS_CSV,
    sha256_csv: sha256,
    verificaciones,
  };
  const destinoMeta = destino.replace(/\.csv$/i, '') + '.meta.json';
  writeFileSync(destinoMeta, JSON.stringify(meta, null, 2) + '\n', 'utf8');

  const primero = serie[0]!;
  const ultimo = serie[serie.length - 1]!;
  console.log('');
  console.log(`Pasos simulados: ${serie.length - 1}   tiempo final: ${ultimo.t.toFixed(2)} s`);
  console.log(`I inicial: ${primero.I.toExponential(4)} kg·m²  →  final: ${ultimo.I.toExponential(4)} kg·m²`);
  console.log(`omega final: ${ultimo.omega.toFixed(6)} rad/s (${((ultimo.omega * 60) / (2 * Math.PI)).toFixed(3)} rpm)`);
  console.log(`gravedad en el aro: ${(ultimo.a_piso / g0).toFixed(4)} g`);
  console.log(`dictamen final: ${ultimo.dictamen.apto ? 'APTO' : 'NO APTO'}`);
  console.log('');
  console.log('Verificaciones analíticas:');
  for (const v of verificaciones) {
    console.log(`  ${v.ok ? 'OK   ' : 'FALLA'} ${v.nombre}: ${v.valor.toExponential(2)} (tolerancia ${v.tolerancia.toExponential(0)})`);
  }
  console.log('');
  console.log(`CSV escrito en ${destino} (${filas} filas, ${COLUMNAS_CSV.length} columnas)`);
  console.log(`Auditoría en ${destinoMeta} · SHA-256 ${sha256.slice(0, 16)}…`);

  if (verificaciones.some((v) => !v.ok)) process.exit(1);
}

main();
