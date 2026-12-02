// Consola de operación (Avance 1, Figura 1). Organiza las zonas y conecta todo con el bucle.
//
// La configuración vive aquí como estado de React, en SI. El panel de parámetros editable
// la cambia con `setConfig`, y cambiar la configuración reinicia la corrida.
import { useEffect, useMemo, useState } from 'react';
import { CONFIG_REFERENCIA } from '../fisica/constantes';
import type { ConfigEstacion, Fase } from '../fisica/tipos';
import { PanelCertificacion } from './certificacion/PanelCertificacion';
import { PanelControles } from './controles/PanelControles';
import { PanelGraficas } from './graficas/PanelGraficas';
import { corridaACsv } from './simulacion/csv';
import { FACTORES_TIEMPO, RAPIDEZ_CARGA, useSimulacion, type Simulacion } from './simulacion/useSimulacion';
import { aRpm, cientificoCompacto, fijo, masa } from './unidades';
import { g0 } from '../fisica/constantes';
import { CorteTransversal } from './vista/CorteTransversal';

const NOMBRE_FASE: Record<Fase, string> = {
  encendido: 'Encendido',
  crucero: 'Crucero',
  maniobra: 'Maniobra de ascensor',
  frenado: 'Frenado',
  final: 'Estado final estable',
};

/** Descarga la corrida en vivo como CSV, con el mismo formato que `pnpm headless`. */
function descargarCsv(sim: Simulacion): void {
  const blob = new Blob([corridaACsv(sim.serie)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `corrida-t${Math.round(sim.estado.t)}s.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Inicia, pausa o reanuda la corrida: un solo botón, el mismo que el atajo de teclado. */
function alternar(sim: Simulacion): void {
  if (sim.corriendo) sim.pausar();
  else if (!sim.terminada) sim.iniciar();
}

/** Elementos donde la barra espaciadora ya tiene un uso propio (escribir, activar un botón, abrir un grupo). */
function teclaOcupada(objetivo: EventTarget | null): boolean {
  return (
    objetivo instanceof HTMLElement &&
    objetivo.closest('input:not([type="range"]), textarea, select, button, summary, [contenteditable]') !== null
  );
}

/** Atajos: barra espaciadora o P para pausar y reanudar, R para reiniciar. No actúan mientras se escribe un valor. */
function useAtajos(sim: Simulacion): void {
  useEffect(() => {
    const alPulsar = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      // Un deslizador no recibe texto: después de moverlo, la barra espaciadora sigue pausando.
      const escribiendo =
        e.target instanceof HTMLElement &&
        e.target.closest('input:not([type="range"]), textarea, select, [contenteditable]') !== null;
      if (escribiendo) return;
      if ((e.code === 'Space' && !teclaOcupada(e.target)) || e.key === 'p' || e.key === 'P') {
        e.preventDefault();
        alternar(sim);
      } else if ((e.key === 'r' || e.key === 'R') && sim.estado.t > 0) {
        e.preventDefault();
        sim.reiniciar();
      }
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [sim]);
}

function BarraControl({ sim }: { readonly sim: Simulacion }) {
  const texto = sim.corriendo ? 'Pausar' : sim.estado.t > 0 ? 'Reanudar' : 'Iniciar';
  return (
    <div className="controles" role="group" aria-label="Control de la simulación">
      <span className={`estado-corrida ${sim.corriendo ? 'en-marcha' : 'detenida'}`} aria-live="polite">
        {sim.corriendo ? 'En marcha' : sim.estado.t > 0 ? 'En pausa' : 'Lista'}
      </span>
      <button
        type="button"
        className="primario alternar"
        onClick={() => alternar(sim)}
        disabled={sim.terminada}
        aria-keyshortcuts="Space P"
        title="Atajo: barra espaciadora o P"
      >
        {texto}
      </button>
      <button type="button" onClick={sim.reiniciar} disabled={sim.estado.t === 0} aria-keyshortcuts="R" title="Atajo: R">
        Reiniciar
      </button>
      <button type="button" onClick={() => descargarCsv(sim)} disabled={sim.estado.t === 0}>
        Exportar CSV
      </button>
      <label className="factor">
        <span>Tiempo</span>
        <select value={sim.factorTiempo} onChange={(e) => sim.setFactorTiempo(Number(e.target.value))}>
          {FACTORES_TIEMPO.map((f) => (
            <option key={f} value={f}>
              {f}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function Operaciones({ sim }: { readonly sim: Simulacion }) {
  const { config } = sim.estado;
  const enAro = sim.estado.r_a >= config.R;
  const enHub = sim.estado.r_a <= config.r_hub;
  const ayuda = sim.puedeMoverAscensor
    ? 'Elegí el destino: la simulación sigue y el panel certifica todo el trayecto.'
    : 'Disponible cuando inicie la simulación.';
  return (
    <section className="panel" aria-labelledby="titulo-op">
      <h2 id="titulo-op">Operaciones</h2>
      <details className="grupo-op" open>
        <summary>Ascensor</summary>
      <p className="dato-linea">
        Masa a mover <strong>{masa(config.m_a)}</strong> · posición{' '}
        <strong>{fijo(sim.estado.r_a, 0)} m</strong> del eje
      </p>
      <div className="botones-op">
        <button type="button" onClick={() => sim.moverAscensor('aro')} disabled={!sim.puedeMoverAscensor || enAro}>
          Mover al aro
        </button>
        <button type="button" onClick={() => sim.moverAscensor('hub')} disabled={!sim.puedeMoverAscensor || enHub}>
          Mover al hub
        </button>
      </div>
      <p className="ayuda">{ayuda}</p>
      </details>

      <details className="grupo-op" open>
        <summary>Propulsores</summary>
      <p className="dato-linea">
        Torque aplicado <strong>{cientificoCompacto(sim.tau, 2)} N·m</strong> ·{' '}
        <strong>{sim.tau > 0 ? 'acelerando' : sim.tau < 0 ? 'frenando' : 'apagados'}</strong>
      </p>
      <div className="botones-op">
        <button type="button" onClick={() => sim.propulsores('acelerar')} disabled={!sim.puedeMoverAscensor || sim.tau > 0}>
          Acelerar (+τ)
        </button>
        <button type="button" onClick={() => sim.propulsores('frenar')} disabled={!sim.puedeMoverAscensor || sim.tau < 0}>
          Frenar (−τ)
        </button>
        <button type="button" onClick={() => sim.propulsores('apagar')} disabled={!sim.puedeMoverAscensor || sim.tau === 0}>
          Apagar
        </button>
      </div>
      <p className="ayuda">Aplican el torque τ de la configuración: L cambia en τ·Δt y ω = L / I.</p>
      </details>

      <details className="grupo-op" open>
        <summary>Camión de carga</summary>
      <p className="dato-linea">
        <strong>{masa(Math.min(config.m_c, config.M_aro))}</strong> · <strong>{estadoCamion(sim)}</strong>
      </p>
      <div className="botones-op">
        <button type="button" onClick={() => sim.rodarCarga('a favor')} disabled={!sim.puedeRodarCarga || sim.estado.u_c > 0}>
          Rodar a favor del giro
        </button>
        <button type="button" onClick={() => sim.rodarCarga('en contra')} disabled={!sim.puedeRodarCarga || sim.estado.u_c < 0}>
          Rodar en contra
        </button>
        <button type="button" onClick={() => sim.rodarCarga('detener')} disabled={sim.estado.u_c === 0}>
          Detener
        </button>
      </div>
      <p className="ayuda">
        Rueda por el piso del aro a {fijo(RAPIDEZ_CARGA, 0)} m/s, como el tripulante pero mucho más pesado. Sin torque externo L
        no cambia: si el camión avanza a favor del giro, la estación gira más lento.
      </p>
      </details>

      <details className="grupo-op" open>
        <summary>Tripulante</summary>
      <p className="dato-linea">
        <strong>{fijo(config.m_t, 0)} kg</strong> ·{' '}
        <strong>
          {sim.estado.u === 0 ? 'quieto' : `caminando a ${fijo(Math.abs(sim.estado.u), 1)} m/s ${sim.estado.u > 0 ? 'a favor del giro' : 'en contra'}`}
        </strong>
      </p>
      <div className="botones-op">
        <button type="button" onClick={() => sim.caminar('a favor')} disabled={!sim.puedeMoverAscensor || sim.estado.u > 0 || config.u === 0}>
          Caminar a favor
        </button>
        <button type="button" onClick={() => sim.caminar('en contra')} disabled={!sim.puedeMoverAscensor || sim.estado.u < 0 || config.u === 0}>
          Caminar en contra
        </button>
        <button type="button" onClick={() => sim.caminar('detener')} disabled={sim.estado.u === 0}>
          Detenerse
        </button>
      </div>
      </details>

      <details className="grupo-op" open>
        <summary>Efectos medidos</summary>
        <LecturasMovimiento sim={sim} />
      </details>
    </section>
  );
}

function estadoCamion(sim: Simulacion): string {
  const { estado } = sim;
  if (estado.config.m_c <= 0) return 'sin camión (m_c = 0)';
  const recorrido = `${fijo(Math.abs(estado.phi_c * estado.config.R), 0)} m recorridos`;
  if (estado.u_c !== 0) return `rodando ${estado.u_c > 0 ? 'a favor del giro' : 'en contra'} · ${recorrido}`;
  return estado.phi_c === 0 ? 'estacionado' : `detenido · ${recorrido}`;
}

/** Porcentaje con signo explícito: +6,4 % o −1,1 %. */
function conSigno(x: number, d = 1): string {
  if (!Number.isFinite(x)) return '—';
  const texto = fijo(Math.abs(x), d);
  if (Number(texto.replace(',', '.')) === 0) return fijo(0, d);
  return `${x > 0 ? '+' : '−'}${texto}`;
}

/**
 * Lo que producen los cuerpos que se mueven sobre la estación, separado término a término:
 * el cambio de ω por conservación de L (camión y tripulante), y la aceleración del tripulante
 * descompuesta en gravedad aparente ω²R, Coriolis 2ωu y centrípeta relativa u²/R.
 */
function LecturasMovimiento({ sim }: { readonly sim: Simulacion }) {
  const e = sim.estado;
  const omegaQuieto = e.L / e.I; // ω si nadie se moviera sobre la estación
  const pctOmega = omegaQuieto > 0 ? (100 * e.d_omega_mov) / omegaQuieto : NaN;
  const pctPeso = e.a_piso > 0 ? (100 * (e.a_t - e.a_piso)) / e.a_piso : NaN;
  return (
    <div className="lecturas" aria-label="Efectos de lo que se mueve sobre la estación">
      <div className="lectura">
        <span className="lectura-k" title="Cambio de ω porque L se conserva mientras el camión y el tripulante se mueven">Efecto en ω</span>
        <span className="lectura-v">
          {conSigno(pctOmega, 2)} % <small>{conSigno(aRpm(e.d_omega_mov), 4)} rpm</small>
        </span>
      </div>
      <div className="lectura">
        <span className="lectura-k">Peso del tripulante</span>
        <span className="lectura-v">
          {fijo(e.peso_t, 0)} N <small>{conSigno(pctPeso, 1)} % vs quieto</small>
        </span>
      </div>
      <div className="lectura">
        <span className="lectura-k" title="Coriolis sobre el tripulante al caminar: radial, lo aprieta contra el piso (+) o lo aliviana (−)">Coriolis 2ωu</span>
        <span className="lectura-v">
          {conSigno(e.a_cor_t, 3)} m/s² <small>{fijo((100 * Math.abs(e.a_cor_t)) / g0, 1)} % de g</small>
        </span>
      </div>
      <div className="lectura">
        <span className="lectura-k" title="Fuerza lateral que los rieles le hacen a la cabina mientras sube o baja: 2·m_a·ω·v_a">Coriolis en rieles</span>
        <span className="lectura-v">
          {fijo(Math.abs(e.F_cor_a) / 1000, 1)} kN <small>{e.v_a === 0 ? 'ascensor quieto' : 'ascensor en marcha'}</small>
        </span>
      </div>
      <p className="lectura-formula">
        <span>a = ω²R + 2ωu + u²/R</span>
        <br />= {fijo(e.a_piso, 3)} {e.a_cor_t < 0 ? '−' : '+'} {fijo(Math.abs(e.a_cor_t), 3)} + {fijo(e.a_rel_t, 3)} ={' '}
        <strong>{fijo(e.a_t, 3)} m/s²</strong>
      </p>
    </div>
  );
}

/** Qué es cada cosa del corte transversal. Los colores son las mismas variables CSS que lee el lienzo. */
function Leyenda({ conCamion }: { readonly conCamion: boolean }) {
  const elementos: Array<{ clase: string; nombre: string; detalle: string }> = [
    { clase: 'hub', nombre: 'Hub', detalle: 'núcleo sobre el eje (⊙)' },
    { clase: 'aro', nombre: 'Aro y radios', detalle: 'hábitat y brazos' },
    { clase: 'ascensor', nombre: 'Ascensor', detalle: 'sube y baja por un radio' },
    { clase: 'tripulante', nombre: 'Tripulante', detalle: 'sobre el piso del aro' },
    ...(conCamion ? [{ clase: 'camion', nombre: 'Camión', detalle: 'rueda por el piso' }] : []),
    { clase: 'flecha', nombre: 'Aceleración', detalle: 'ω²R, hacia el eje' },
    { clase: 'giro', nombre: 'Giro', detalle: 'sentido de ω' },
    { clase: 'propulsor', nombre: 'Propulsores', detalle: 'llama = torque activo' },
  ];
  return (
    <ul className="leyenda corte-colores" aria-label="Leyenda del corte transversal">
      {elementos.map((el) => (
        <li key={el.clase}>
          <span className={`muestra muestra-${el.clase}`} aria-hidden="true" />
          <strong>{el.nombre}</strong> <span>{el.detalle}</span>
        </li>
      ))}
    </ul>
  );
}

export function App() {
  const [config, setConfig] = useState<ConfigEstacion>(CONFIG_REFERENCIA);
  const sim = useSimulacion(config);
  useAtajos(sim);
  const { estado } = sim;
  const resumen = useMemo(
    () =>
      `${sim.estable ? 'Estable' : NOMBRE_FASE[estado.fase]} · t = ${fijo(estado.t, 1)} s · ω = ${fijo(aRpm(estado.omega), 3)} rpm`,
    [estado, sim.estable],
  );

  return (
    <div className="consola">
      <header className="encabezado">
        <h1>Sala de control de gravedad artificial</h1>
        <BarraControl sim={sim} />
      </header>

      <main className="zonas">
        <div className="columna izquierda">
          <Operaciones sim={sim} />
          <PanelControles
            config={config}
            I={estado.I}
            bloqueado={false}
            onCambiar={setConfig}
            onRestablecer={() => setConfig(CONFIG_REFERENCIA)}
          />
        </div>

        <section className="panel visualizacion" aria-labelledby="titulo-vis">
          <div className="cabeza-vis">
            <h2 id="titulo-vis">Visualización</h2>
            <p className="fase" aria-live="off">
              {resumen}
            </p>
          </div>
          <CorteTransversal estado={estado} />
          <Leyenda conCamion={config.m_c > 0} />
        </section>

        <div className="columna derecha">
          <PanelCertificacion estado={estado} historial={sim.historial} />
          <PanelGraficas serie={sim.serie} version={sim.version} />
        </div>
      </main>
    </div>
  );
}
