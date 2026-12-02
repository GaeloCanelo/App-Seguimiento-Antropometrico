import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { GeometriaCurvaOMS, PuntoPacienteSvg } from '../../services/growthChartBuilder';
import { useAppearance, useThemedStyles } from '../theme/ThemeProvider';
import type { KidoLogTheme } from '../theme/tokens';
import { indicatorDesign } from '../utils/indicators';

interface GrowthCurveSvgProps {
  geometria: GeometriaCurvaOMS;
  idConsultaSeleccionada?: string | null;
  onSeleccionarPunto?: (punto: PuntoPacienteSvg) => void;
  zoomLevel?: number;
}

/**
 * Componente vectorial interactivo para visualizar curvas OMS (Z / Percentiles)
 * y la trayectoria cronológica de consultas del paciente (CU-18).
 */
export function GrowthCurveSvg({
  geometria,
  idConsultaSeleccionada,
  onSeleccionarPunto,
  zoomLevel = 1,
}: GrowthCurveSvgProps) {
  const styles = useThemedStyles(createStyles);
  const { theme, mode } = useAppearance();
  const tone = indicatorDesign[geometria.indicador][mode];
  const xFin = geometria.ancho - geometria.padRight;
  const yFin = geometria.alto - geometria.padBottom;
  const first = geometria.curvasReferencia[0];
  const last = geometria.curvasReferencia.at(-1);
  const band =
    first && last
      ? first.puntosStr + ' ' + last.puntosStr.trim().split(/\s+/).reverse().join(' ')
      : null;
  const aspectRatio = geometria.ancho / geometria.alto;
  const viewZoom = Math.max(1, Math.min(3, zoomLevel));
  const invScale = 1 / viewZoom;
  const majorFont = Math.max(6.4, 9.6 * invScale);
  const minorFont = Math.max(5.5, 8.0 * invScale);
  const pillFont = Math.max(5.8, 8.4 * invScale);

  const selectedPoint = idConsultaSeleccionada
    ? (geometria.puntosPaciente.find((p) => p.id_consulta === idConsultaSeleccionada) ?? null)
    : null;

  // Geometría exacta de las etiquetas de intersección (X/Y) para centrar texto y suprimir marcas cercanas.
  const yPill = selectedPoint
    ? (() => {
        const text = selectedPoint.valorObservado.toFixed(2);
        const height = pillFont * 1.58;
        const padX = Math.max(2.5, 4 * invScale);
        const width = Math.min(
          geometria.padLeft - 18,
          Math.max(pillFont * 3.0, text.length * pillFont * 0.6 + padX * 2),
        );
        const right = geometria.padLeft - 3;
        const x = right - width;
        const y = Math.max(
          geometria.padTop - height / 2,
          Math.min(yFin - height / 2, selectedPoint.svgY - height / 2),
        );
        const centerY = y + height / 2;
        return {
          text,
          x,
          y,
          width,
          height,
          centerY,
          textX: right - padX,
          textY: centerY + pillFont * 0.34,
        };
      })()
    : null;

  const xPill = selectedPoint
    ? (() => {
        const text =
          geometria.indicador === 'P_T'
            ? `${selectedPoint.ejeXValor.toFixed(1)}`
            : `${(selectedPoint.ejeXValor / 30.4375).toFixed(1)}m`;
        const height = pillFont * 1.58;
        const padX = Math.max(3, 4.5 * invScale);
        const width = Math.max(pillFont * 3.2, text.length * pillFont * 0.6 + padX * 2);
        const centerX = Math.max(
          geometria.padLeft + width / 2 - 4,
          Math.min(xFin - width / 2 + 4, selectedPoint.svgX),
        );
        const y = yFin + 3;
        return {
          text,
          x: centerX - width / 2,
          y,
          width,
          height,
          centerX,
          textY: y + height * 0.5 + pillFont * 0.34,
        };
      })()
    : null;

  const yClearanceMajor = yPill ? yPill.height / 2 + majorFont * 0.65 + 1.5 * invScale : 0;
  const yClearanceMinor = yPill ? yPill.height / 2 + minorFont * 0.65 + 1.5 * invScale : 0;

  // Subdivisión dinámica de ejes cuando el usuario amplía la gráfica (>= 1.4x).
  const subDivY = zoomLevel >= 2.2 ? 4 : zoomLevel >= 1.4 ? 2 : 1;
  const minorY: Array<{ pos: number; label: string; showLabel: boolean }> = [];
  if (subDivY > 1) {
    for (let i = 0; i < geometria.marcasY.length - 1; i++) {
      const a = geometria.marcasY[i];
      const b = geometria.marcasY[i + 1];
      for (let s = 1; s < subDivY; s++) {
        const frac = s / subDivY;
        const val = a.valor + (b.valor - a.valor) * frac;
        const pos = a.pos + (b.pos - a.pos) * frac;
        const clearOfMajor = geometria.marcasY.every(
          (mj) => Math.abs(mj.pos - pos) >= minorFont * 1.35,
        );
        const clearOfPill = !yPill || Math.abs(pos - yPill.centerY) >= yClearanceMinor;
        minorY.push({
          pos,
          label: val >= 100 ? val.toFixed(1) : val.toFixed(2),
          showLabel: clearOfMajor && clearOfPill,
        });
      }
    }
  }

  const subDivX = zoomLevel >= 1.8 ? 2 : 1;
  const minorX: Array<{ pos: number }> = [];
  if (subDivX > 1) {
    for (let i = 0; i < geometria.marcasX.length - 1; i++) {
      const a = geometria.marcasX[i];
      const b = geometria.marcasX[i + 1];
      for (let s = 1; s < subDivX; s++) {
        minorX.push({ pos: a.pos + ((b.pos - a.pos) * s) / subDivX });
      }
    }
  }

  return (
    <View
      style={[
        styles.wrapper,
        { aspectRatio, backgroundColor: tone.surface, borderColor: tone.surface },
      ]}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${geometria.ancho} ${geometria.alto}`}>
        <Rect
          x={0}
          y={0}
          width={geometria.ancho}
          height={geometria.alto}
          fill={tone.surface}
          rx={8}
        />

        {/* Rejilla horizontal (eje Y) + subdivisiones al ampliar */}
        {minorY.map((m, idx) => (
          <G key={`my-${idx}`}>
            <Line
              x1={geometria.padLeft}
              y1={m.pos}
              x2={xFin}
              y2={m.pos}
              stroke={tone.ink}
              strokeOpacity={0.09}
              strokeWidth={0.75 * invScale}
              strokeDasharray="2,2"
            />
            {m.showLabel ? (
              <SvgText
                x={geometria.padLeft - 5}
                y={m.pos + minorFont * 0.34}
                textAnchor="end"
                fontSize={minorFont}
                fill={theme.colors.textMuted}
                fillOpacity={0.85}
              >
                {m.label}
              </SvgText>
            ) : null}
          </G>
        ))}
        {geometria.marcasY.map((m, idx) => {
          const showLabel = !yPill || Math.abs(m.pos - yPill.centerY) >= yClearanceMajor;
          return (
            <G key={`y-${idx}`}>
              <Line
                x1={geometria.padLeft}
                y1={m.pos}
                x2={xFin}
                y2={m.pos}
                stroke={tone.ink}
                strokeOpacity={0.14}
                strokeWidth={Math.max(0.55, invScale)}
              />
              {showLabel ? (
                <SvgText
                  x={geometria.padLeft - 6}
                  y={m.pos + majorFont * 0.34}
                  textAnchor="end"
                  fontSize={majorFont}
                  fill={theme.colors.textMuted}
                >
                  {m.etiqueta}
                </SvgText>
              ) : null}
            </G>
          );
        })}

        {/* Rejilla vertical (eje X) + subdivisiones al ampliar */}
        {minorX.map((m, idx) => (
          <Line
            key={`mx-${idx}`}
            x1={m.pos}
            y1={geometria.padTop}
            x2={m.pos}
            y2={yFin}
            stroke={tone.ink}
            strokeOpacity={0.08}
            strokeWidth={0.75 * invScale}
            strokeDasharray="2,2"
          />
        ))}
        {geometria.marcasX.map((m, idx) => {
          const tickHalfW = (m.etiqueta.length * majorFont * 0.62) / 2;
          const showLabel =
            !xPill ||
            Math.abs(m.pos - xPill.centerX) >= xPill.width / 2 + tickHalfW + 3 * invScale;
          return (
            <G key={`x-${idx}`}>
              <Line
                x1={m.pos}
                y1={geometria.padTop}
                x2={m.pos}
                y2={yFin}
                stroke={tone.ink}
                strokeOpacity={0.14}
                strokeWidth={Math.max(0.55, invScale)}
              />
              {showLabel ? (
                <SvgText
                  x={m.pos}
                  y={yFin + 3 + majorFont * 1.15}
                  textAnchor="middle"
                  fontSize={majorFont}
                  fill={theme.colors.textMuted}
                >
                  {m.etiqueta}
                </SvgText>
              ) : null}
            </G>
          );
        })}

        {/* Ejes principales */}
        <Line
          x1={geometria.padLeft}
          y1={geometria.padTop}
          x2={geometria.padLeft}
          y2={yFin}
          stroke={tone.ink}
          strokeOpacity={0.5}
          strokeWidth={1.2}
        />
        <Line
          x1={geometria.padLeft}
          y1={yFin}
          x2={xFin}
          y2={yFin}
          stroke={tone.ink}
          strokeOpacity={0.5}
          strokeWidth={1.2}
        />

        {/* Curvas de referencia OMS */}
        {band ? <Polygon points={band} fill={tone.ink} fillOpacity={0.08} /> : null}
        {geometria.curvasReferencia.map((curva) => {
          const median = curva.etiqueta === '0' || curva.etiqueta === 'P50';
          const limit = curva === first || curva === last;
          return (
            <G key={curva.id}>
              <Polyline
                fill="none"
                stroke={tone.ink}
                strokeOpacity={median || limit ? 0.76 : 0.42}
                strokeWidth={median ? 1.7 : 1.25}
                strokeDasharray={limit || curva.punteada ? '4,3' : undefined}
                points={curva.puntosStr}
              />
              <SvgText
                x={xFin + 4}
                y={curva.etiquetaY + 3}
                fontSize={9}
                fontWeight="bold"
                fill={tone.ink}
              >
                {curva.etiqueta}
              </SvgText>
            </G>
          );
        })}

        {/* Guías de intersección exacta hacia ambos ejes para el punto seleccionado */}
        {selectedPoint && yPill && xPill ? (
          <G>
            <Line
              x1={geometria.padLeft}
              y1={selectedPoint.svgY}
              x2={selectedPoint.svgX}
              y2={selectedPoint.svgY}
              stroke={tone.ink}
              strokeOpacity={0.72}
              strokeWidth={Math.max(0.75, 1.25 * invScale)}
              strokeDasharray="3,3"
            />
            <Line
              x1={selectedPoint.svgX}
              y1={selectedPoint.svgY}
              x2={selectedPoint.svgX}
              y2={yFin}
              stroke={tone.ink}
              strokeOpacity={0.72}
              strokeWidth={Math.max(0.75, 1.25 * invScale)}
              strokeDasharray="3,3"
            />
            <Rect
              x={yPill.x}
              y={yPill.y}
              width={yPill.width}
              height={yPill.height}
              rx={4 * invScale}
              fill={tone.ink}
            />
            <SvgText
              x={yPill.textX}
              y={yPill.textY}
              textAnchor="end"
              fontSize={pillFont}
              fontWeight="bold"
              fill={tone.onInk}
            >
              {yPill.text}
            </SvgText>
            <Rect
              x={xPill.x}
              y={xPill.y}
              width={xPill.width}
              height={xPill.height}
              rx={4 * invScale}
              fill={tone.ink}
            />
            <SvgText
              x={xPill.centerX}
              y={xPill.textY}
              textAnchor="middle"
              fontSize={pillFont}
              fontWeight="bold"
              fill={tone.onInk}
            >
              {xPill.text}
            </SvgText>
          </G>
        ) : null}

        {/* Trayectoria cronológica del paciente (solo si hay >= 2 puntos) */}
        {geometria.trayectoriaStr ? (
          <Polyline
            fill="none"
            stroke={tone.ink}
            strokeWidth={2.4}
            points={geometria.trayectoriaStr}
          />
        ) : null}

        {/* Puntos de consultas con área táctil amplia */}
        {geometria.puntosPaciente.map((punto) => {
          const seleccionado = punto.id_consulta === idConsultaSeleccionada;
          return (
            <G key={punto.id_consulta}>
              {punto.esAtipico ? (
                <Circle
                  cx={punto.svgX}
                  cy={punto.svgY}
                  r={8}
                  fill="none"
                  stroke={theme.colors.danger}
                  strokeWidth={2}
                />
              ) : null}
              {seleccionado ? (
                <Circle cx={punto.svgX} cy={punto.svgY} r={10} fill={tone.ink} fillOpacity={0.2} />
              ) : null}
              <Circle
                cx={punto.svgX}
                cy={punto.svgY}
                r={seleccionado ? 5.5 : 4.2}
                fill={tone.ink}
                stroke={tone.surface}
                strokeWidth={1.6}
              />
              {onSeleccionarPunto ? (
                <Circle
                  cx={punto.svgX}
                  cy={punto.svgY}
                  r={18}
                  fill="transparent"
                  onPress={() => onSeleccionarPunto(punto)}
                />
              ) : null}
            </G>
          );
        })}

        {/* Títulos de ejes */}
        <SvgText
          x={(geometria.padLeft + xFin) / 2}
          y={geometria.alto - 6}
          textAnchor="middle"
          fontSize={10.5}
          fontWeight="bold"
          fill={tone.ink}
        >
          {geometria.tituloEjeX}
        </SvgText>
        <SvgText
          x={10}
          y={(geometria.padTop + yFin) / 2}
          textAnchor="middle"
          fontSize={10}
          fontWeight="bold"
          fill={tone.ink}
          rotation={-90}
          originX={10}
          originY={(geometria.padTop + yFin) / 2}
        >
          {geometria.unidadY}
        </SvgText>
      </Svg>
    </View>
  );
}

const createStyles = (theme: KidoLogTheme) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      borderRadius: theme.radius.md,
      borderWidth: 1,
      overflow: 'hidden',
    },
  });
