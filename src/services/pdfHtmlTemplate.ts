import { ConsultaConResultados } from '../data';
import {
  CATALOGO_INDICADORES,
  CodigoIndicador,
  DIAS_CORTE_24_MESES,
  Paciente,
  ResultadoIndicador,
  clasificarIndicador,
  formatearEdadMesesYDias,
} from '../domain';
import { artwork } from '../views/components/kidologArtwork';
import { lightTheme } from '../views/theme/tokens';
import { displayDate } from '../views/utils/clinicalDisplay';
import { classificationInk, indicatorDesign } from '../views/utils/indicators';
import { folioVisible } from '../views/utils/patientDisplay';
import { construirGeometriaCurvaOMS, renderizarCurvaOmsSvgString } from './growthChartBuilder';

// El PDF siempre usa el tema claro de KidoLog: se imprime sobre papel blanco.
const c = lightTheme.colors;

function escapeHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Construye el nombre anonimizado exigido por CU-19 / PA-05: `[Folio]_[Fecha].pdf` */
export function construirNombreArchivoPdf(folioClinico: string, fechaConsulta: string): string {
  const folioSeguro = folioClinico.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${folioSeguro}_${fechaConsulta}.pdf`;
}

/** Ícono de Figma de la app, con el mismo teñido que `DesignSvg`. */
function icono(nombre: keyof typeof artwork, tamano: number, tinte?: string): string {
  let svg = artwork[nombre].replace(
    /width="[\d.]+" height="[\d.]+"/,
    `width="${tamano}" height="${tamano}"`,
  );
  if (tinte) svg = svg.replace(/(stroke|fill)="#[a-f0-9]{6}"/gi, `$1="${tinte}"`);
  return svg;
}

function resultadoCalculado(r: ResultadoIndicador | undefined): r is ResultadoIndicador & {
  puntaje_z: number;
  percentil: number;
} {
  return Boolean(r && r.estado === 'CALCULADO' && r.puntaje_z !== null && r.percentil !== null);
}

/** Encabezado de indicador como en Resultados OMS: ícono, nombre, Z, percentil y clasificación. */
function encabezadoIndicador(
  codigo: CodigoIndicador,
  nombre: string,
  r: ResultadoIndicador | undefined,
): string {
  const diseno = indicatorDesign[codigo];
  const tono = diseno.light;
  const detalle = resultadoCalculado(r)
    ? (() => {
        const clasif = clasificarIndicador(codigo, r.puntaje_z);
        return `
        <div class="metrics" style="color:${tono.ink}">
          <span><span class="muted">Z </span>${r.puntaje_z.toFixed(2)}</span>
          <span><span class="muted">Percentil </span>${r.percentil.toFixed(1)}</span>
        </div>
        <div class="muted" style="color:${classificationInk(clasif.severidad, lightTheme, tono.ink)}">${escapeHtml(clasif.etiqueta)}${r.es_atipico ? ' · Atípico' : ''}</div>`;
      })()
    : `<div class="muted">No aplica${r?.motivo_no_aplica ? ` · ${escapeHtml(r.motivo_no_aplica)}` : ''}</div>`;

  return `
      <div class="ind-icon" style="background:${tono.ink}">${icono(diseno.icon, 20, tono.onInk)}</div>
      <div class="ind-copy">
        <div class="card-title" style="color:${tono.ink}">${escapeHtml(nombre)}</div>
        ${detalle}
      </div>`;
}

/**
 * Genera el documento HTML completo del reporte PDF (CU-19) con el diseño de KidoLog:
 * datos de la consulta, los cinco indicadores y las cinco curvas OMS con la trayectoria
 * del paciente hasta la fecha de esta consulta.
 */
export function construirHtmlReporteClinico(params: {
  paciente: Paciente;
  detalle: ConsultaConResultados;
  historialConsultas?: ConsultaConResultados[];
}): string {
  const { paciente, detalle } = params;
  const { consulta, resultados } = detalle;
  const edadTexto = formatearEdadMesesYDias(
    paciente.fecha_nacimiento,
    consulta.fecha_consulta,
  ).texto;
  const fechaConsulta = displayDate(consulta.fecha_consulta);
  const folio = folioVisible(paciente.folio_clinico);
  const ajustada = consulta.longitud_talla_cm !== consulta.longitud_talla_ajustada_cm;

  // Solo consultas hasta la fecha del reporte, para no mostrar mediciones "del futuro".
  const historial = (params.historialConsultas ?? [detalle]).filter(
    (h) => h.consulta.fecha_consulta <= consulta.fecha_consulta,
  );
  const consultasParaGrafica = historial.some(
    (h) => h.consulta.id_consulta === consulta.id_consulta,
  )
    ? historial
    : [...historial, detalle];

  const mediciones = [
    {
      etiqueta: 'Peso',
      valor: consulta.peso_kg.toFixed(2),
      unidad: 'kg',
      fondo: c.primaryLight,
      tinta: c.primaryInk,
    },
    {
      etiqueta: 'Longitud o talla',
      valor: consulta.longitud_talla_cm.toFixed(1),
      unidad: 'cm',
      fondo: c.indigoSurface,
      tinta: c.indigoInk,
    },
    {
      etiqueta: 'Perímetro cefálico',
      valor: consulta.perimetro_cefalico_cm.toFixed(1),
      unidad: 'cm',
      fondo: c.blueSurface,
      tinta: c.blueInk,
    },
  ]
    .map(
      (m) => `
      <div class="tile" style="background:${m.fondo}; color:${m.tinta}">
        <div class="tile-label">${m.etiqueta}</div>
        <div class="tile-value">${m.valor} <span class="tile-unit">${m.unidad}</span></div>
      </div>`,
    )
    .join('');

  const indicadores = CATALOGO_INDICADORES.map((meta) => {
    const r = resultados.find((x) => x.codigo_indicador === meta.codigo_indicador);
    const tono = indicatorDesign[meta.codigo_indicador].light;
    return `
    <div class="ind-card" style="background:${tono.surface}">
      ${encabezadoIndicador(meta.codigo_indicador, meta.nombre, r)}
    </div>`;
  }).join('');

  const graficas = CATALOGO_INDICADORES.map((meta) => {
    const codigo = meta.codigo_indicador;
    const tono = indicatorDesign[codigo].light;
    const geo = construirGeometriaCurvaOMS({
      indicador: codigo,
      sexo: paciente.sexo,
      vista: 'Z',
      fechaNacimiento: paciente.fecha_nacimiento,
      consultas: consultasParaGrafica,
      // P/T: usar la tabla (longitud o talla) que corresponde a esta consulta.
      tipoTablaPT: consulta.edad_dias < DIAS_CORTE_24_MESES ? 'LONGITUD' : 'TALLA',
    });
    const r = resultados.find((x) => x.codigo_indicador === codigo);
    const n = geo.puntosPaciente.length;
    const notaPuntos =
      n === 0
        ? 'Sin mediciones graficables para este indicador.'
        : `${n} ${n === 1 ? 'consulta graficada' : 'consultas graficadas'} hasta el ${fechaConsulta}.`;
    const omitidos = geo.puntosOmitidos.length
      ? `<ul class="omitidos">${geo.puntosOmitidos
          .map((o) => {
            // El PDF no tiene el selector de tabla de la pantalla de curvas: se quita esa indicación.
            const motivo = o.motivo.replace(/\s*\(cambia el selector[^)]*\)/, '');
            return `<li>${displayDate(o.fecha_consulta)} · ${escapeHtml(motivo)}</li>`;
          })
          .join('')}</ul>`
      : '';

    return `
    <section class="card chart">
      <div class="chart-head">${encabezadoIndicador(codigo, meta.nombre, r)}</div>
      <div class="chart-svg" style="background:${tono.surface}">${renderizarCurvaOmsSvgString(geo)}</div>
      <div class="muted chart-foot">${notaPuntos}${omitidos}</div>
    </section>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; background: ${c.surface}; color: ${c.text}; font-family: 'Inter', Roboto, 'Helvetica Neue', Arial, sans-serif; font-size: 12px; line-height: 1.4; }
    .heading, .card-title, .section, .tile-label, .tile-value, .brand, .masthead h1 { font-family: 'Plus Jakarta Sans', 'Inter', Roboto, 'Helvetica Neue', Arial, sans-serif; font-weight: 700; }
    .muted { color: ${c.textMuted}; font-size: 12px; }

    .masthead { position: relative; overflow: hidden; border-radius: 0 0 ${lightTheme.radius.hero}px ${lightTheme.radius.hero}px; padding: 18px 22px 22px; color: ${c.onHero}; background: linear-gradient(135deg, ${c.mastheadGradient.join(', ')}); }
    .orbit { position: absolute; border-radius: 50%; border: 1.5px solid ${c.mastheadBorder}; background: ${c.mastheadWash}; }
    .orbit.big { width: 148px; height: 148px; right: -34px; top: -52px; }
    .orbit.small { width: 78px; height: 78px; right: 96px; bottom: -40px; }
    .wordmark { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
    .brand { font-size: 17px; }
    .masthead h1 { font-size: 25px; line-height: 30px; margin: 0; }
    .masthead p { margin: 4px 0 0; color: ${c.heroAccent}; font-size: 12px; }

    main { padding: 16px 4px 0; }
    .disclaimer { background: ${c.primaryLight}; border-left: 4px solid ${c.primary}; border-radius: ${lightTheme.radius.sm}px; padding: 8px 16px; color: ${c.primary}; font-size: 13px; font-weight: 600; margin-bottom: 14px; }
    .gradient-card { display: flex; gap: 12px; align-items: flex-start; border-radius: ${lightTheme.radius.card}px; padding: 12px; background: linear-gradient(120deg, ${c.softGradient.join(', ')}); margin-bottom: 8px; }
    .card-title { font-size: 14px; color: ${c.text}; }
    .tiles { display: flex; gap: 8px; margin-bottom: 18px; }
    .tile { flex: 1; border-radius: ${lightTheme.radius.lg}px; padding: 12px; }
    .tile-label { font-size: 11px; margin-bottom: 8px; }
    .tile-value { font-size: 17px; }
    .tile-unit { font-family: 'Inter', Roboto, Arial, sans-serif; font-weight: 400; font-size: 11px; }

    .section { font-size: 17px; color: ${c.text}; margin: 0 0 2px; }
    .section-intro { margin-bottom: 8px; }
    .ind-card { display: flex; align-items: center; gap: 12px; border-radius: ${lightTheme.radius.card}px; padding: 12px; margin-bottom: 8px; page-break-inside: avoid; break-inside: avoid; }
    .ind-icon { width: 40px; height: 40px; flex: 0 0 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
    .ind-copy { flex: 1; min-width: 0; }
    .ind-copy > * + * { margin-top: 3px; }
    .metrics { display: flex; gap: 12px; font-family: 'Plus Jakarta Sans', 'Inter', Roboto, Arial, sans-serif; font-weight: 700; font-size: 12px; font-variant-numeric: tabular-nums; }
    .metrics .muted { font-family: 'Inter', Roboto, Arial, sans-serif; font-weight: 400; }

    .charts { page-break-before: always; break-before: page; }
    .card { background: ${c.surface}; border: 1px solid ${c.cardBorder}; border-radius: ${lightTheme.radius.card}px; padding: 12px; margin-bottom: 12px; box-shadow: 0 5px 7px rgba(71, 43, 110, 0.09); }
    .chart { page-break-inside: avoid; break-inside: avoid; }
    .chart-head { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .chart-svg { border-radius: ${lightTheme.radius.lg}px; overflow: hidden; }
    .chart-svg svg { display: block; max-height: 250px; }
    .chart-foot { margin-top: 8px; font-size: 11px; }
    .omitidos { margin: 4px 0 0; padding-left: 16px; }

    footer { margin-top: 6px; padding: 10px 4px 0; border-top: 1px solid ${c.border}; font-size: 11px; }
  </style>
</head>
<body>
  <header class="masthead">
    <div class="orbit big"></div>
    <div class="orbit small"></div>
    <div class="wordmark">${icono('lotus-white', 24)}<span class="brand">KidoLog</span></div>
    <h1>Reporte de consulta</h1>
    <p>Seguimiento antropométrico · Patrones de crecimiento OMS 2006</p>
  </header>

  <main>
    <div class="disclaimer">Clasificación referencial, no diagnóstica.</div>

    <div class="gradient-card">
      ${icono('record-calendar', 20)}
      <div>
        <div class="card-title">${fechaConsulta} · ${escapeHtml(folio)}</div>
        <div class="muted">${escapeHtml(paciente.nombre)} · ${escapeHtml(edadTexto)}</div>
        <div class="muted">${paciente.sexo === 'M' ? 'Masculino' : 'Femenino'} · Nacimiento ${displayDate(paciente.fecha_nacimiento)}</div>
        <div class="muted">${consulta.posicion_medicion === 'ACOSTADO' ? 'Medido acostado' : 'Medido de pie'} · ${ajustada ? `talla ajustada ${consulta.longitud_talla_ajustada_cm.toFixed(1)} cm` : 'sin corrección de talla'} · IMC ${consulta.imc.toFixed(2)} kg/m²</div>
        ${
          consulta.atipico_confirmado
            ? `<div class="muted" style="color:${c.warning}">Valores atípicos confirmados: consulta registrada con valor(es) atípico(s) confirmado(s) por el médico.</div>`
            : ''
        }
      </div>
    </div>

    <div class="tiles">${mediciones}</div>

    <div class="section-intro">
      <div class="section">Indicadores antropométricos</div>
    </div>
    ${indicadores}

    <div class="charts">
      <div class="section-intro">
        <div class="section">Curvas de crecimiento</div>
        <div class="muted">Puntaje Z de −3 a +3; la línea central es la mediana. Los puntos son las consultas del paciente hasta esta fecha, unidos en orden cronológico; un círculo rojo marca un valor atípico.</div>
      </div>
      ${graficas}
    </div>

    <footer class="muted">
      Referencias: Patrones de Crecimiento Infantil de la OMS (2006) · Motor ${escapeHtml(consulta.version_motor)} · Conjunto ${escapeHtml(consulta.id_conjunto)}<br />
      Archivo: ${escapeHtml(construirNombreArchivoPdf(paciente.folio_clinico, consulta.fecha_consulta))}
    </footer>
  </main>
</body>
</html>`;
}

/**
 * Adapta el HTML del reporte clínico para mostrarlo en la pantalla de vista previa
 * (viewport adaptable con zoom táctil y formato visual tipo hoja de papel).
 */
export function construirHtmlPrevisualizacionPdf(
  htmlReporte: string,
  fondoPantalla = '#EAE6F3',
): string {
  const previewHead = `  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
  <style>
    @media screen {
      html { background: ${fondoPantalla}; height: auto; overflow-x: hidden; overflow-y: auto; }
      body { max-width: 760px; margin: 0 auto; background: transparent; padding: 12px 12px 28px; overflow-y: auto; -webkit-overflow-scrolling: touch; }
      .preview-sheet { background: ${c.surface}; border-radius: 18px; overflow: hidden; box-shadow: 0 10px 26px rgba(32, 26, 68, 0.14); padding-bottom: 18px; }
      main { padding: 16px 14px 0; }
      .charts { margin-top: 18px; padding-top: 16px; border-top: 2px dashed ${c.border}; }
    }
  </style>
</head>`;
  return htmlReporte
    .replace('</head>', previewHead)
    .replace('<body>', '<body>\n  <div class="preview-sheet">')
    .replace('</body>', '  </div>\n</body>');
}
