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
import { FACTORES_TIEMPO, useSimulacion, type Simulacion } from './simulacion/useSimulacion';
import { aRpm, aToneladas, cientifico, fijo } from './unidades';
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
    </section>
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
