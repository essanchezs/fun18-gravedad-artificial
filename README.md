# Sala de control de gravedad artificial — Grupo C

Proyecto de Simulación, FUN-18 Física I (Universidad CENFOTEC, 2026-C3).

- **Consola en línea:** <https://essanchezs.github.io/fun18-gravedad-artificial/> (cualquier navegador, sin instalar nada)
- **Repositorio:** <https://github.com/essanchezs/fun18-gravedad-artificial>

**Qué problema resuelve.** Una estación que gira para dar gravedad artificial tiene que girar lo bastante rápido para
que la tripulación pese entre 0,8 y 1,1 g, pero no tanto que el giro la maree (2 rpm). Y cada vez que se mueve masa
hacia el aro o desde él (el ascensor con carga, un camión), el momento de inercia cambia y el giro cambia solo. La
consola es la sala de control de esa estación: el operador configura la geometría, ejecuta las maniobras y la
librería de física certifica en cada instante si la estación es habitable (**APTO / NO APTO**), con el historial de
violaciones y el CSV auditable de la corrida.

## Comandos

```bash
pnpm install       # instalar dependencias
pnpm test          # correr las pruebas de la librería y de la interfaz
pnpm lint          # ESLint: estilo de código y la regla que aísla src/fisica de la interfaz
pnpm headless      # escenario fijo sin interfaz; escribe salida.csv y salida.meta.json (auditoría)
pnpm dev           # consola en modo desarrollo (http://localhost:5173/fun18-gravedad-artificial/)
pnpm build         # revisa tipos y compila el sitio estático en dist/
pnpm typecheck     # tipos de la librería (sin DOM) y de la interfaz por separado
```

`pnpm headless otra-corrida.csv` escribe el CSV con otro nombre; `pnpm headless --escenario completo` corre el
escenario con el camión de carga y el tripulante, y `--dt 0.1` cambia el paso (ver «Ejecución headless», abajo).

## Estructura del repositorio

| Carpeta | Contenido |
|---|---|
| `src/fisica/` | La librería de física: toda la física del proyecto, en SI y sin dependencias de la interfaz |
| `tests/` | Pruebas unitarias de la librería (Vitest) |
| `scripts/headless.ts` | Ejecución sin interfaz: corre un escenario de `src/fisica/escenarios.ts`, exporta el CSV y su archivo de auditoría |
| `src/app/` | La consola web (React + Canvas 2D). Consume la librería; la librería no la conoce |
| `tests/app/` | Pruebas de la lógica de la consola: unidades, bucle, certificación y geometría del dibujo |
| `.github/workflows/` | Pruebas y despliegue automático: solo se publica si pasan lint, tipos y pruebas |
| `eslint.config.js` | Reglas de ESLint, entre ellas la que impide que `src/fisica/` importe la interfaz o use el navegador |

## Librería de física (`src/fisica/`)

Toda la física vive en `src/fisica/`. Recibe y devuelve magnitudes en SI (m, kg, s, rad, N, N·m, J) y no
usa `document`, `window`, `canvas` ni nada de la interfaz. Las conversiones a rpm, g, km, t, MJ y % se
hacen solo en `src/app/`. Todas las funciones son puras: no modifican sus argumentos y, con la misma
entrada y el mismo `dt`, devuelven siempre lo mismo.

`[--]` indica una magnitud adimensional.

### Tipos (`tipos.ts`)

| Tipo | Contenido |
|---|---|
| `ConfigEstacion` | Los 13 parámetros ajustables de la Tabla 5: `R` [m], `M_aro` [kg], `M_hub` [kg], `r_hub` [m], `n` [--], `m_radio` [kg], `tau` [N·m], `t_enc` [s], `m_a` [kg], `m_t` [kg], `h_t` [m], `u` [m/s], `h` [m], y desde la Entrega Final `m_c` [kg], la masa del camión de carga (parte de `M_aro`) |
| `Entradas` | Lo que hace el operador en un instante: `tau` [N·m] (+ encendido, − frenado, 0 crucero), `r_a_objetivo` [m], `v_a` [m/s], `u` [m/s] (+ a favor del giro) y, opcional, `u_c` [m/s]: rapidez del camión de carga sobre el aro |
| `Maniobra` | Lista de `{ t_inicio [s], entradas }`; cada entrada rige hasta que empieza la siguiente |
| `Limites` | `a_min`, `a_max` [m/s²], `omega_max` [rad/s], `gradiente_max` [--] |
| `Dictamen` | `{ apto: boolean, violaciones: { criterio, valor, limite, unidad }[] }` |
| `DesgloseInercia` | `{ total, aro, camion, hub, radios, ascensor, tripulante }` [kg·m²]; `aro + camion = M_aro·R²` |
| `Estado` | Ver la tabla de abajo |

Campos de `Estado` (solo lectura):

| Campo | Significado | Unidad |
|---|---|---|
| `config` | Configuración de la corrida | — |
| `t` | Tiempo simulado | s |
| `theta` | Ángulo girado por la estación | rad |
| `omega`, `alpha` | Velocidad y aceleración angular | rad/s, rad/s² |
| `I` | Momento de inercia instantáneo | kg·m² |
| `L` | Momento angular total | kg·m²/s |
| `E_rot` | Energía cinética rotacional | J |
| `r_a`, `v_a` | Posición y velocidad radial del ascensor (+ hacia el aro) | m, m/s |
| `u` | Rapidez de caminata del tripulante | m/s |
| `u_c` | Rapidez del camión de carga sobre el piso del aro (+ a favor del giro) | m/s |
| `phi_t`, `phi_c` | Cuánto avanzaron el tripulante y el camión sobre el aro desde t = 0, relativo a la estación | rad |
| `tau` | Torque aplicado en el paso que produjo este estado | N·m |
| `L_mov` | Momento angular propio de lo que se mueve sobre el aro, (m_t·u + m_c·u_c)·R | kg·m²/s |
| `d_omega_mov` | Cuánto cambia ω por eso: −L_mov/I | rad/s |
| `a_piso` | Gravedad aparente en el aro, ω²·R | m/s² |
| `gradiente` | Gradiente cabeza-pies | [--] |
| `a_cor_t`, `a_rel_t`, `a_t` | Aceleración del tripulante separada: Coriolis 2ωu (+ contra el piso), centrípeta relativa u²/R y total ω²R + 2ωu + u²/R | m/s² |
| `peso_t`, `a_cor` | Peso aparente (m_t·a_t) y magnitud de Coriolis sobre el tripulante | N, m/s² |
| `F_cor_a` | Fuerza lateral de Coriolis de los rieles sobre el ascensor, 2·m_a·ω·v_a | N |
| `fase` | `'encendido' \| 'crucero' \| 'maniobra' \| 'frenado' \| 'final'` | — |
| `dictamen` | Resultado de `evaluarDictamen` | — |

### `constantes.ts`

| Nombre | Valor |
|---|---|
| `G` | 6,674×10⁻¹¹ N·m²/kg² |
| `M_T` | 5,972×10²⁴ kg |
| `R_T` | 6,371×10⁶ m |
| `g0` | 9,80665 m/s² |
| `DT_REFERENCIA` | 0,05 s |
| `LIMITES` | 0,8·g0 a 1,1·g0 m/s²; 0,2094 rad/s (2,0 rpm); 0,20 |
| `CONFIG_REFERENCIA` | Configuración de validación (R = 240 m, τ = 4,0×10⁶ N·m, t_enc = 970 s, …) |

### `inercia.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `inerciaAro(M_aro, R)` | M_aro [kg], R [m] | I [kg·m²] = M_aro·R² |
| `inerciaHub(M_hub, r_hub)` | M_hub [kg], r_hub [m] | I [kg·m²] = ½·M_hub·r_hub² |
| `inerciaRadios(n, m_radio, r_hub, R)` | n [--], m_radio [kg], r_hub [m], R [m] | I [kg·m²] de los n radios (varillas de r_hub a R) |
| `inerciaPuntual(m, r)` | m [kg], r [m] | I [kg·m²] = m·r² |
| `inerciaTotal(config, r_a)` | `ConfigEstacion`, r_a [m] | `DesgloseInercia` [kg·m²] |

### `rotacion.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `aceleracionAngular(tau, I)` | τ [N·m], I [kg·m²] | α [rad/s²] = τ/I |
| `momentoAngular(I, omega)` | I [kg·m²], ω [rad/s] | L [kg·m²/s] = I·ω |
| `omegaPorConservacion(L, I)` | L [kg·m²/s], I [kg·m²] | ω [rad/s] = L/I |
| `energiaRotacional(I, omega)` | I [kg·m²], ω [rad/s] | E_rot [J] = ½·I·ω² |
| `trabajoTorque(tau, dTheta)` | τ [N·m], Δθ [rad] | W [J] = τ·Δθ |

### `habitabilidad.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `aceleracionCentripeta(omega, r)` | ω [rad/s], r [m] | a_c [m/s²] = ω²·r |
| `gradienteCabezaPies(omega, R, h_t)` | ω [rad/s], R [m], h_t [m] | Δa/a [--] (0 si ω = 0) |
| `evaluarDictamen(estado, limites)` | `Estado` sin `dictamen`, `Limites` | `Dictamen`: `apto` y la lista de violaciones (gravedad fuera de 0,8–1,1 g, \|ω\| sobre 2,0 rpm, gradiente sobre 20 %), cada una con su valor y su límite en SI |

### `orbita.ts`

Contexto orbital de la estación. No depende de la rotación del hábitat, solo de la altitud.

| Función | Recibe | Devuelve |
|---|---|---|
| `gravedadOrbital(h)` | h [m] | g [m/s²] = G·M_T/(R_T + h)² |
| `velocidadOrbital(h)` | h [m] | v [m/s] = √(G·M_T/(R_T + h)) |
| `periodoOrbital(h)` | h [m] | T [s] = 2π(R_T + h)/v |
| `energiaOrbital(m, h)` | m [kg], h [m] | E_mec [J] = −G·M_T·m/(2(R_T + h)) |

### `tripulante.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `pesoAparente(m_t, omega, R, u)` | m_t [kg], ω [rad/s], R [m], u [m/s] (+ a favor del giro) | N [N] = m_t·(ω·R + u)²/R |
| `aceleracionCoriolis(omega, v_rel)` | ω [rad/s], v_rel [m/s] | a_Cor [m/s²] = 2·ω·\|v_rel\| |
| `descomponerCaminata(omega, R, u)` | ω [rad/s], R [m], u [m/s] | `{ centripeta: ω²R, coriolis: 2ωu, relativa: u²/R, total }` [m/s²] |
| `fuerzaCoriolisAscensor(m_a, omega, v_a)` | m_a [kg], ω [rad/s], v_a [m/s] | F [N] = 2·m_a·ω·v_a, la fuerza lateral de los rieles |

### `simulador.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `crearEstado(config, limites?)` | `ConfigEstacion`, `Limites` (por defecto `LIMITES`) | `Estado` inicial: t = 0, ω = 0, ascensor en el hub |
| `paso(estado, dt, entradas, limites?)` | `Estado`, dt [s], `Entradas` | `Estado` nuevo (el anterior no se modifica) |
| `simular(config, maniobra, dt, limites?, tMax?)` | `ConfigEstacion`, `Maniobra`, dt [s], `Limites`, tMax [s] (por defecto 10 000) | `Estado[]` hasta el estado final; el último lleva `fase: 'final'` |
| `esEstadoFinal(estado)` | `Estado` | `true` si t > 0, α = 0 y no hay maniobra del ascensor en curso |
| `reconfigurar(estado, config, limites?)` | `Estado`, `ConfigEstacion` nueva | El mismo instante con la configuración nueva: conserva t, θ, L y lo que se mueve; ω se despeja con la I nueva |
| `enElAro(config, r_a)` | `ConfigEstacion`, r_a [m] | `true` si el ascensor está en el aro |
| `momentoPropio(config, u, u_c)` | `ConfigEstacion`, u [m/s], u_c [m/s] | L_mov [kg·m²/s] = (m_t·u + m_c·u_c)·R |
| `maniobraEncendido(config)` | `ConfigEstacion` | `Maniobra`: τ durante t_enc y luego crucero |
| `maniobraAscensor(config, { r_a_objetivo?, v_a?, t_inicio? })` | `ConfigEstacion`, r_a_objetivo [m] (por defecto R), v_a [m/s] (por defecto 2), t_inicio [s] (por defecto t_enc + 60) | `Maniobra`: encendido y luego traslado del ascensor |

**Cómo integra `paso`.** La variable de estado es el momento angular: `L += τ·dt`, y la velocidad angular
se despeja con `ω = (L − L_mov) / I(r_a)`, donde `L_mov = (m_t·u + m_c·u_c)·R` es el momento angular
propio del tripulante que camina y del camión que rueda. Así, sin torque externo, L se mantiene constante por
construcción aunque el ascensor cambie I o algo se mueva sobre el aro. θ se integra con la regla del trapecio, que es exacta
mientras α es constante. Por eso el trabajo τ·Δθ coincide con ΔE_rot durante el encendido. El frenado
(τ < 0) se detiene en ω = 0 y nunca invierte el giro. El ascensor avanza hacia `r_a_objetivo` a rapidez
`v_a` sin pasarse, y siempre queda entre `r_hub` y `R`.

**Camión de carga (Entrega Final, retro punto 9).** Una persona de 80 kg caminando cambia ω en ~7×10⁻⁶: no se
ve. Por eso hay un camión de carga que rueda por el piso del aro, igual que el tripulante pero mucho más pesado
(`m_c`, 20 t en la referencia, a `u_c` = 5 m/s). Con 20 t, ω baja 0,62 % a favor del giro y sube lo mismo en
contra, unas 900 veces el efecto de la persona; al detenerse, ω vuelve exactamente al valor previo. Decisión de
modelado: el camión es **parte de la masa del aro** (de las 300 t, 20 t son el camión). Estacionado gira con el aro
como cualquier otra parte, así que I no cambia y todos los valores validados del Avance 1 siguen iguales; lo único
que aporta es su movimiento, `m_c·R·u_c`. Por eso `m_c` no puede superar `M_aro` (se acota). Es independiente del
ascensor: rueda en cualquier momento.

**Parámetros en vivo (retro punto 1).** `reconfigurar` no aplica torque, así que conserva L (además de t, θ, la
fase y lo que se está moviendo) y despeja ω con la inercia nueva: si un cambio sube I, la estación gira más
lento, como una patinadora que abre los brazos. El ascensor que estaba en el aro sigue en el aro (y el del hub,
en el hub) aunque cambien R o r_hub. Supuesto declarado: el cambio es instantáneo y no agrega momento angular,
como si la masa nueva se acoplara a la estación sin empujarla.

```ts
import { CONFIG_REFERENCIA, DT_REFERENCIA } from './src/fisica/constantes';
import { simular, maniobraAscensor } from './src/fisica/simulador';

const serie = simular(CONFIG_REFERENCIA, maniobraAscensor(CONFIG_REFERENCIA), DT_REFERENCIA);
const final = serie[serie.length - 1];   // final.a_piso ≈ 8,30 m/s² (0,85 g)
```

### `escenarios.ts`

| Exporta | Qué es |
|---|---|
| `ESCENARIOS` | Los escenarios de `pnpm headless` por nombre (`referencia`, `encendido`, `completo`). Cada `Escenario` tiene `nombre`, `descripcion`, `config` y `maniobra` |
| `verificar(escenario, serie)` | `Verificacion[]`: cada verificación analítica de la corrida con su `nombre`, el `valor` medido (diferencia relativa), la `tolerancia` y `ok`. Las tolerancias son las mismas de las pruebas |

### `salida.ts`

| Función | Recibe | Devuelve |
|---|---|---|
| `COLUMNAS_CSV` | — | Nombres de las 28 columnas del CSV, en SI salvo las marcadas (rpm, g, %) |
| `serieACsv(serie, segundosPorFila?)` | `Estado[]`, s por fila (por defecto 1) | Texto CSV: una fila por intervalo y siempre el último estado. Lo usan `pnpm headless` y el botón «Exportar CSV» |
| `trabajoAcumulado(serie)` | `Estado[]` | W = Σ τ·Δθ [J] de los propulsores en cada estado; en el encendido coincide con E_rot |
| `trabajoAscensor(serie)` | `Estado[]` | Trabajo [J] que hace el ascensor contra la rotación, integrando dE_rot/dr_a = −ω²·m_a·r_a; coincide con ΔE_rot |

### Valores de referencia (`CONFIG_REFERENCIA`, dt = 0,05 s)

| Magnitud | Resultado del motor | Avance 1 |
|---|---|---|
| I con el ascensor en el hub | 1,972×10¹⁰ kg·m² | ≈ 1,97×10¹⁰ |
| α en el encendido | 2,029×10⁻⁴ rad/s² | ≈ 2,03×10⁻⁴ |
| ω al terminar el encendido (19 400 pasos) | 0,1968 rad/s (1,879 rpm) | ≈ 0,197 (1,88 rpm) |
| θ al terminar el encendido | 95,43 rad | ≈ 95,5 |
| L | 3,880×10⁹ kg·m²/s | ≈ 3,88×10⁹ |
| E_rot = τ·Δθ | 3,817×10⁸ J | ≈ 3,8×10⁸ |
| Gravedad con 0 t / 20 t / 40 t subidas al aro | 0,948 g / 0,846 g / 0,760 g | 0,95 / 0,85 / 0,76 g |
| Variación de L mientras se mueve el ascensor | 0 (exacta) | horizontal |

## Pruebas (`pnpm test`)

Pruebas de la librería en `tests/` (más las de la consola en `tests/app/`, abajo). Cada una compara el motor contra una fórmula cerrada o contra los
valores calculados a mano en el Avance 1, con una tolerancia justificada en la propia prueba:

| Tolerancia | Dónde | Por qué ese valor |
|---|---|---|
| 1e-9 relativo | Encendido (ω = α·t, θ = ½·α·t², W = ΔE) | Con torque constante el integrador es exacto; solo queda redondeo, ~20 000 pasos × 2,2×10⁻¹⁶ ≈ 4×10⁻¹² |
| 1e-12 relativo | Conservación de L, efecto del camión y de la caminata | Sin torque L no se toca (L += 0) y ω = (L − L_mov)/I es algebraico: solo hay redondeo de un cociente |
| (dt²/12)·\|ω'(fin) − ω'(inicio)\| | Ángulo girado durante el traslado | Cota de error de la regla del trapecio; además se verifica que el error baja ×4 al dividir dt entre 2 (orden 2) |
| ½ unidad de la última cifra | Valores del Avance 1 (0,1968 rad/s, 95,43 rad, 3,82×10⁸ J…) | Están redondeados: no se les puede pedir más precisión que la que tienen |

| Archivo | Qué valida |
|---|---|
| `simulador.test.ts` | **Validación analítica 1:** encendido con torque constante, ω = α·t y θ = ½·α·t² (0,1968 rad/s y 95,43 rad a los 970 s). **2:** trabajo y energía, τ·Δθ = ΔE_rot. **3:** conservación de L mientras el ascensor se traslada, I₁·ω₁ = I₂·ω₂, y el ángulo girado contra su forma cerrada con atan, con verificación de orden 2 del integrador. **4 (Entrega Final):** balance energético del ascensor — `trabajoAscensor()` integra la identidad exacta dE_rot/dr_a = −ω²·m_a·r_a y el resultado coincide con ΔE_rot real (−21,0 MJ en la referencia) con error relativo ~10⁻⁹, también con verificación de orden 2 |
| `movimiento.test.ts` | Camión de carga (no cambia I, Δω = −m_c·R·u_c/I exacto, independiente del ascensor, acotado a M_aro), Coriolis separado de u²/R, fuerza de los rieles sobre el ascensor, qué conserva `reconfigurar`, que cada parámetro cambie solo su parte de I (n solo los radios) y barrido con camión y tripulante en los extremos |
| `headless.test.ts` | Los escenarios headless pasan sus verificaciones, las verificaciones detectan un modelo roto, y el CSV es idéntico byte a byte entre corridas |
| `inercia.test.ts` | Fórmulas de aro, hub y masa puntual; inercia de los radios contra integración numérica; total ≈ 1,97×10¹⁰ kg·m² |
| `rotacion.test.ts` | α = τ/I, L = I·ω, E_rot = L²/(2I) y W = τ·Δθ |
| `habitabilidad.test.ts` | 0,95 g en la referencia, gradiente = h_t/R, y el dictamen de 0 t, 20 t (APTO) y 40 t (NO APTO) |
| `orbita.test.ts` | g, v, T y E a 400 km (8,69 m/s², 7 673 m/s, 92,4 min, −1,47×10¹³ J), v²/r = g y tercera ley de Kepler |
| `limites.test.ts` | Casos límite: estación detenida, torque cero, frenado hasta ω = 0, ascensor sin pasarse del objetivo, cambio de dt y caminata del tripulante |

## Ejecución headless (`pnpm headless`)

```bash
pnpm headless                                   # escenario «referencia» → salida.csv + salida.meta.json
pnpm headless --escenario completo              # con el camión de carga y el tripulante
pnpm headless corrida.csv --escenario encendido --dt 0.1
```

| Escenario | Qué corre |
|---|---|
| `referencia` (por defecto) | Avance 1: encendido de 970 s y, 60 s después, traslado de 20 t del hub al aro |
| `encendido` | Solo el encendido con torque constante |
| `completo` | Lo anterior; a los 240 s del apagado el camión rueda 20 t a 5 m/s y el tripulante camina 1,4 m/s; a los 420 s se detienen; a los 480 s el ascensor baja al hub |

El CSV tiene una fila por segundo simulado (más el último estado). Las columnas las define la librería
(`src/fisica/salida.ts`), que es la misma función que usa el botón «Exportar CSV» de la consola:

`t_s`, `fase`, `omega_rad_s`, `omega_rpm`, `alpha_rad_s2`, `I_kg_m2`, `L_kg_m2_s`, `E_rot_J`, `r_a_m`,
`v_a_m_s`, `a_piso_m_s2`, `a_piso_g`, `gradiente_pct`, `peso_t_N`, `a_cor_m_s2`, `apto`, `violaciones`, y desde la
Entrega Final `tau_N_m`, `W_tau_J` (trabajo acumulado de los propulsores), `u_m_s`, `u_c_m_s`, `phi_c_rad`,
`L_mov_kg_m2_s`, `d_omega_mov_rad_s`, `a_cor_t_m_s2`, `a_rel_t_m_s2`, `a_t_m_s2` y `F_cor_a_N`.

**Reproducible y auditable.**

- La misma corrida da el mismo CSV, byte a byte: no hay azar ni reloj, y no se escribe la fecha.
- Junto al CSV queda `<archivo>.meta.json` con el escenario, la configuración, la maniobra, el dt, las columnas, el
  SHA-256 del CSV y el resultado de cada verificación analítica. Estas verificaciones son:
  - ω = α·t y W = ΔE_rot en el encendido;
  - L constante sin torque;
  - I·ω + L_mov = L en todos los estados;
  - Δω del camión;
  - descomposición del peso del tripulante.
- Si alguna verificación falla, el proceso termina con código 1.

Para auditar a mano: `L_kg_m2_s` queda constante desde que se apagan los propulsores, `W_tau_J` coincide con
`E_rot_J` al final del encendido, y en el escenario completo `E_rot_J` vuelve exactamente al valor del encendido.

## Consola (`src/app/`)

La interfaz consume la librería y nunca al revés: `tsconfig.json` revisa `src/fisica/` y `tests/` sin los
tipos del DOM, así que si la librería tocara `document` o `window` no compilaría. La interfaz se revisa
aparte con `tsconfig.app.json`. Las unidades de lectura (rpm, g, km, MJ, %) y el formato de notación
científica existen solo en `src/app/unidades.ts`.

| Módulo | Responsabilidad |
|---|---|
| `unidades.ts` | Conversión SI ⇄ unidades de lectura, formato con coma decimal, notación científica (`cientifico`, `cientificoCompacto`, `masa`) y lectura de lo que escribe el operador (`leerNumero`) |
| `App.tsx` | Distribución de la consola, barra de control (Iniciar / Pausar / Reanudar, atajos de teclado), panel de Operaciones y leyenda del corte |
| `simulacion/csv.ts` | Descarga de la corrida en vivo como CSV, con `serieACsv` de la librería |
| `simulacion/motor.ts` | Contrato `Motor` (`crearEstado`, `paso`); en producción es la librería real |
| `simulacion/corrida.ts` | Avanza una corrida de a k pasos con las mismas reglas de `simular()`; órdenes en vivo del ascensor |
| `simulacion/useSimulacion.ts` | Bucle `requestAnimationFrame`: k = factor de tiempo × Δt real / dt, con dt fijo de 0,05 s |
| `vista/geometria.ts`, `vista/CorteTransversal.tsx` | Corte transversal en Canvas 2D a partir de θ, r_a y a_piso del Estado |
| `certificacion/` | Panel de certificación: muestra `estado.dictamen` (no lo recalcula) e historial de violaciones |
| `controles/parametros.ts`, `controles/PanelControles.tsx` | Los 13 parámetros de la Tabla 5 (más la masa del camión) como controles editables (casilla numérica y deslizador), con rango, paso y unidad de lectura |
| `graficas/muestras.ts` | Submuestreo de `sim.serie`: un punto cada 0,5 s simulados para dibujar; los datos completos se conservan en la serie |
| `graficas/GraficaTiempoReal.tsx`, `graficas/PanelGraficas.tsx` | Gráficas 1 (ω y α), 2 (gravedad aparente con la banda 0,8–1,1 g₀) y 3 (momento angular) con uPlot |

**La consola y el headless dan lo mismo.** `tests/app/corrida.test.ts` corre la maniobra de referencia
avanzando de a 1, 37 y 600 pasos, como lo hacen los cuadros de animación, y comprueba que la serie es
idéntica, estado por estado, a la de `simular()`. Por eso el dictamen que se ve en el panel es el mismo que
se audita en `salida.csv`. `tests/app/motorFalso.ts` es un motor guionado con el mismo contrato, para
forzar estados (por ejemplo NO APTO) sin simular 1 000 s.

**Uso.** La simulación es continua (retro punto 1): *Iniciar* arranca el encendido (τ durante t_enc) y la
corrida sigue sin detenerse, también después de llegar al giro estable. Un solo botón la pausa y la reanuda
cuando se quiere analizar algo; *Reiniciar* vuelve a t = 0 con la configuración actual. Mientras corre, el panel
*Operaciones* da las órdenes en vivo: mover el ascensor al aro o al hub, acelerar o frenar con los propulsores,
rodar el camión de carga y hacer caminar al tripulante. El panel de certificación evalúa cada instante. El factor
de tiempo (1× a 200×) solo cambia cuántos pasos se ejecutan por cuadro, nunca dt.

| Atajo | Acción |
|---|---|
| Barra espaciadora o `P` | Pausar / reanudar (la barra espaciadora no actúa sobre un botón o un grupo con foco, para no quitarles su uso) |
| `R` | Reiniciar |

Los atajos no actúan mientras se escribe en un campo.

**Distribución (retro punto 5).** El encabezado con los botones de control queda fijo arriba, y en pantallas de
escritorio la visualización, la certificación y las gráficas también quedan fijas mientras se recorren los
controles (si las gráficas no caben, se desplazan dentro de su columna): se puede mover cualquier parámetro y ver
en vivo cómo responden la estación, el dictamen y las gráficas. Los grupos de *Operaciones* y de *Configuración* se pliegan con un clic en
su título. En *Configuración* empieza abierto solo «Geometría del hábitat», que es lo que más se explora.

**Leyenda del corte (retro punto 4).** Debajo del corte transversal hay una leyenda con los mismos colores del
lienzo: hub (núcleo sobre el eje), aro y radios, ascensor, tripulante, camión, aceleración centrípeta ω²R, sentido
de giro y propulsores. El camión solo aparece si m_c > 0.

### Parámetros ajustables

El panel *Configuración* permite cambiar los 13 parámetros de la Tabla 5 del Avance 1, más la masa del camión de carga (geometría, encendido,
ascensor, tripulante, camión y órbita), con casilla numérica y deslizador. Los cambios se aplican **en vivo, sin
reiniciar**: `useSimulacion` llama a `reconfigurar` de la librería, que conserva L y despeja ω con la inercia nueva.
El botón *Valores de referencia* restablece la configuración de validación.

- **Unidades.** Las masas grandes (aro, hub, radios, ascensor y camión) y el torque se muestran en SI con notación
  científica, como recomendó el docente: `3×10⁵ kg` en lugar de «300 t», que se leía de forma ambigua. La casilla
  acepta `3e5`, `3x10^5`, `3×10⁵` o `300000`. La altitud se muestra en km y el tripulante en kg normales (80 kg).
  Lo que se escribe se acota al rango, se ajusta al paso y se guarda en SI.
- **Etiquetas.** «Radio del aro (hábitat)» y «Radio del hub (núcleo central)» llevan una nota que explica qué es cada
  uno. `tests/app/parametros.test.ts` comprueba que cada etiqueta cambia la variable que dice (R, r_hub, M_aro,
  M_hub, n, m_radio) y solo su parte del momento de inercia (retro punto 4: revisar que no sea solo de texto).
- **I calculado.** Se muestra dentro de «Geometría del hábitat», justo debajo de sus controles, y también en el
  título del grupo cuando está plegado: al mover el número de radios se ve cambiar I al instante (retro punto 3). Es
  un resultado de la geometría, no un dato de entrada.

### Gráficas en tiempo real

Las tres gráficas leen `sim.serie` y se redibujan con `sim.version`, con el tiempo simulado como eje común:

| Gráfica | Magnitudes | Qué evidencia |
|---|---|---|
| 1 | ω [rad/s] y α [rad/s²] contra t, con el límite de 2 rpm | α constante mientras dura el torque; ω lineal hasta la velocidad de diseño |
| 2 | a [g₀] contra t, con la banda aceptable de 0,8 a 1,1 g₀ | El criterio principal de habitabilidad, legible de un vistazo |
| 3 | L [kg·m²/s] e I [kg·m²] contra t (Entrega Final: I en un segundo eje) | Autoverificación: L debe quedar horizontal apenas se apagan los propulsores, incluso cuando I cambia porque se mueve masa (ascensor, camión) — así se ve en vivo que el modelo conserva momento angular |

Los colores salen de las variables CSS de la consola, así que siguen el tema claro y el oscuro.

## Decisiones de ingeniería

| Decisión | Alternativa descartada | Por qué |
|---|---|---|
| **L como variable de estado** (`L += τ·dt`, `ω = (L − L_mov)/I`) | Integrar α = τ/I y sumar a ω | Sin torque L no cambia por construcción: mover el ascensor o el camión ajusta ω sin acumular error. Es lo que hacen los sistemas de control de actitud reales (ver «Fundamentos») |
| **Regla del trapecio para θ** | Euler explícito (orden 1) o RK4 (orden 4) | Con τ constante α es constante, y el trapecio es exacto; mientras se mueve el ascensor es de orden 2, verificado en las pruebas (el error baja ×4 al dividir dt entre 2). RK4 costaría 4 evaluaciones por paso sin ganar precisión donde importa |
| **dt fijo de 0,05 s** y el factor de tiempo cambia los pasos por cuadro | dt variable según los cuadros por segundo del navegador | Con dt fijo la consola y `pnpm headless` dan exactamente la misma serie (`tests/app/corrida.test.ts`), y el resultado no depende de qué tan rápida sea la computadora |
| **Física aislada en `src/fisica/`**, en SI y sin DOM | Física dentro de los componentes de React | La misma librería corre en el navegador, en Node (headless) y en las pruebas. ESLint y `tsconfig.json` impiden que importe la interfaz |
| **Unidades de lectura solo en la frontera** (`src/app/unidades.ts`) | Convertir en cada componente | Un único lugar donde puede haber errores de conversión, y con pruebas propias |
| **Validación analítica con tolerancias justificadas** | Comparar contra «valores que se ven bien» | Cada prueba compara contra una fórmula cerrada, con una tolerancia que sale del error de redondeo o del orden del integrador (ver «Pruebas») |
| **CSV reproducible con SHA-256** | Exportar sin auditoría | La misma corrida da el mismo archivo byte a byte, y `salida.meta.json` guarda la configuración y las verificaciones |
| **Despliegue condicionado a las pruebas** | Publicar en cada push | Una prueba que falla nunca llega a la consola en línea (ver «Calidad y despliegue») |

## Fundamentos: el límite de 2 rpm y un caso real

**Por qué 2 rpm y no otro número.** `LIMITES.omega_max` (0,2094 rad/s) no es arbitrario. Viene de la tabla
«Estimates of the Comfort Boundaries for Artificial Gravity» de Hall, T. W., *Inhabiting Artificial Gravity*,
AIAA-99-4524 (1999)[^hall99], que resume los límites de rotación propuestos por distintos autores a lo largo de
30 años: Clark & Hardy (1960) 0,1 rpm, Hill & Schnitzer (1962) 4 rpm, Gordon & Gervais (1969) 6 rpm, Stone
(1973) 6,4 rpm, Cramer (1985) 3 rpm, y **Gilruth (1969): 6 rpm de «comfort» y 2 rpm de «optimum comfort»**. El
proyecto usa el valor de Gilruth, el más conservador de los que buscan comodidad óptima (no solo tolerable) —
apropiado para un hábitat con tripulantes sin entrenamiento ni tiempo de adaptación, no para astronautas
experimentados.

El límite no es por riesgo mecánico, sino por **mareo por movimiento**: al girar la cabeza fuera del eje de
rotación aparecen ilusiones de giro por el desajuste entre lo que percibe el ojo y lo que siente el oído interno
(estimulación vestibular cruzada). Hall cita los experimentos de Graybiel: a 1,0 rpm casi no hay síntomas
incluso en sujetos muy susceptibles; a 3,0 rpm hay síntomas pero sin incapacitar; a 5,4 rpm solo rinden bien los
de baja susceptibilidad; a 10 rpm ni pilotos entrenados se adaptan del todo en doce días. 2 rpm queda
cómodamente del lado seguro de esa curva.

**Un caso real, no un videojuego.** La física de este proyecto —radio fijo, momento de inercia que cambia al
mover masa, límite de rotación por comodidad— es exactamente la de **Voyager Station**, la estación comercial
rotante en desarrollo de The Gateway Foundation / Orbital Assembly Corporation. Su arquitecto, Tim Alatorre,
declaró que la estación girará a **unas 1,2 rpm**, deliberadamente lento, para que «el periodo de adaptación sea
muy corto» y los huéspedes «noten los efectos de la rotación pero sin molestia»[^voyager] — la misma decisión de
diseño que `LIMITES.omega_max`, por el mismo motivo, en un proyecto de ingeniería activo y real.

**La misma decisión de implementación que usa la industria real.** El motor integra el *momento angular* L
(no ω) como variable de estado — `paso()` hace `L += τ·dt` y despeja `ω = (L − L_mov)/I` (ver «Cómo integra
`paso`», arriba) — porque L se conserva exactamente sin torque externo: cualquier redistribución de masa
(ascensor, camión, tripulante caminando) ajusta ω sola, sin arrastrar error numérico de un integrador de α. Es
la misma decisión que toman los sistemas reales de control de actitud: los *Control Moment Gyroscopes* de la ISS
no se gestionan por velocidad angular instantánea, sino por el momento angular total almacenado del sistema (de
ahí «momentum management» y la desaturación de CMG), precisamente porque es la magnitud físicamente conservada
y la que no acumula deriva. Elegir L como variable de estado no es solo estilo: es la misma decisión de
ingeniería que usa el software de vuelo real, por la misma razón.

[^hall99]: Hall, T. W. (1999). *Inhabiting Artificial Gravity*. AIAA-99-4524. <https://spacearchitect.org/pubs/AIAA-99-4524.pdf>
[^voyager]: Dezeen (2021). *Voyager Station space hotel will spin "slightly faster than the second hand of a clock" says its architect*. <https://www.dezeen.com/2021/03/29/space-hotel-2027-architect-tim-alatorre/>

## Calidad y despliegue

`pnpm lint` corre ESLint con una regla específica para `src/fisica/`: no puede importar nada de `src/app/`, ni React,
ni uPlot, no puede usar `document`, `window` ni `requestAnimationFrame`, y tampoco `Math.random()` ni `Date.now()`.
La separación entre física y renderizado queda así verificada por el analizador de código (Avance 1, sección 6.1), además
de por `tsconfig.json`, que revisa la librería sin los tipos del DOM.

`typescript-eslint` todavía no funciona con TypeScript 7, así que `package.json` instala TypeScript 6 con el nombre
`typescript` (lo que usa ESLint) y TypeScript 7 como `@typescript/native` (el que ejecuta `tsc`). Los dos conviven sin
conflicto; ver la guía de migración de TypeScript 7.

`.github/workflows/desplegar.yml` ejecuta en cada push y en cada pull request: `pnpm lint`, `pnpm typecheck`,
`pnpm test` y `pnpm headless --escenario completo` (que falla si alguna verificación analítica no se cumple). Solo si
todo pasa y el cambio está en `main`, compila con `pnpm build` y publica `dist/` en GitHub Pages.
Si una prueba falla, el despliegue se detiene y la versión publicada sigue siendo la última correcta. Para activarlo:
*Settings → Pages → Build and deployment → Source: GitHub Actions*.
