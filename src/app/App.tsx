// Consola de operación (Avance 1, Figura 1). Organiza las zonas y conecta todo con el bucle.
//
// La configuración vive aquí como estado de React, en SI. El panel de parámetros editable
// la cambia con `setConfig`, y cambiar la configuración reinicia la corrida.
import { useMemo, useState } from 'react';
import { CONFIG_REFERENCIA } from '../fisica/constantes';
import type { ConfigEstacion, Fase } from '../fisica/tipos';
import { PanelCertificacion } from './certificacion/PanelCertificacion';
import { PanelControles } from './controles/PanelControles';
import { PanelGraficas } from './graficas/PanelGraficas';
import { corridaACsv } from './simulacion/csv';
import { FACTORES_TIEMPO, RAPIDEZ_CARGA, useSimulacion, type Simulacion } from './simulacion/useSimulacion';
import { aRpm, aToneladas, cientifico, fijo } from './unidades';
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

function BarraControl({ sim }: { readonly sim: Simulacion }) {
  return (
    <div className="controles" role="group" aria-label="Control de la simulación">
      <button type="button" className="primario" onClick={sim.iniciar} disabled={sim.corriendo || sim.terminada}>
        {sim.corriendo ? 'En marcha' : sim.estado.t > 0 && !sim.terminada ? 'Continuar' : 'Iniciar'}
      </button>
      <button type="button" onClick={sim.pausar} disabled={!sim.corriendo}>
        Pausa
      </button>
      <button type="button" onClick={sim.reiniciar} disabled={sim.estado.t === 0}>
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
      <h3>Ascensor</h3>
      <p className="dato-linea">
        Masa a mover <strong>{fijo(aToneladas(config.m_a), 0)} t</strong> · posición{' '}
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

      <h3>Propulsores</h3>
      <p className="dato-linea">
        Torque aplicado <strong>{cientifico(sim.tau, 2)} N·m</strong> ·{' '}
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

      <h3>Camión de carga</h3>
      <p className="dato-linea">
        Carga <strong>{fijo(aToneladas(config.m_a), 0)} t</strong> · <strong>{estadoCamion(sim)}</strong>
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
        Con el ascensor en el aro, la cabina se engancha al riel y rueda con su carga a {fijo(RAPIDEZ_CARGA, 0)} m/s. Sin torque
        externo L no cambia: si el camión avanza a favor del giro, la estación gira más lento.
      </p>

      <h3>Tripulante</h3>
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

      <LecturasMovimiento sim={sim} />
    </section>
  );
}

function estadoCamion(sim: Simulacion): string {
  const { estado } = sim;
  if (estado.fase === 'maniobra' && estado.v_a === 0) return 'volviendo al radio para bajar';
  const posicion = `${fijo(Math.abs((estado.phi_c * 180) / Math.PI) % 360, 0)}° del radio del ascensor`;
  if (estado.u_c !== 0) return `rodando ${estado.u_c > 0 ? 'a favor del giro' : 'en contra'} · ${posicion}`;
  if (sim.puedeRodarCarga) return 'detenido en el aro';
  return 'esperando al ascensor en el aro';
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

export function App() {
  const [config, setConfig] = useState<ConfigEstacion>(CONFIG_REFERENCIA);
  const sim = useSimulacion(config);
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
          <p className="pie">Corte transversal en tiempo real</p>
        </section>

        <div className="columna derecha">
          <PanelCertificacion estado={estado} historial={sim.historial} />
          <PanelGraficas serie={sim.serie} version={sim.version} />
        </div>
      </main>
    </div>
  );
}
