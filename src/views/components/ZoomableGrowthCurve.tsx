import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { useThemedStyles } from '../theme/ThemeProvider';
import type { KidoLogTheme } from '../theme/tokens';
import {
  constrainChart,
  initialTransform,
  MAX_ZOOM,
  MIN_ZOOM,
  scaleChart,
  type ChartTransform,
} from '../utils/graphZoom';
import { GrowthCurveSvg } from './GrowthCurveSvg';
import { KidoLogIcon } from './KidoLogIcon';

type GrowthCurveProps = Omit<Parameters<typeof GrowthCurveSvg>[0], 'zoomLevel'>;
export interface ZoomableGrowthCurveHandle {
  zoomBy: (delta: number) => void;
  resetZoom: () => void;
}
interface Props extends GrowthCurveProps {
  onAbrirPantallaCompleta?: () => void;
  fillViewport?: boolean;
  ocultarSugerencia?: boolean;
  ocultarBarra?: boolean;
  compacto?: boolean;
  onStageResize?: (size: { width: number; height: number }) => void;
  onScaleChange?: (scale: number) => void;
}
type Pinch = { distance: number; x: number; y: number };

function readPinch(event: GestureResponderEvent): Pinch | null {
  const touches = event.nativeEvent.touches;
  if (!touches || touches.length < 2) return null;
  const [a, b] = touches;
  const distance = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
  return distance > 0 ? { distance, x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 } : null;
}

export const ZoomableGrowthCurve = forwardRef<ZoomableGrowthCurveHandle, Props>(
  function ZoomableGrowthCurve(
    {
      onAbrirPantallaCompleta,
      fillViewport = false,
      ocultarSugerencia = false,
      ocultarBarra = false,
      compacto = false,
      onStageResize,
      onScaleChange,
      ...svgProps
    },
    ref,
  ) {
    const styles = useThemedStyles(createStyles);
    const size = useRef({ width: 0, height: 0 });
    const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
    const current = useRef(initialTransform);
    const [reportedScale, setReportedScale] = useState(MIN_ZOOM);
    const lastBucket = useRef(10);
    const [values] = useState(() => ({
      scale: new Animated.Value(MIN_ZOOM),
      x: new Animated.Value(0),
      y: new Animated.Value(0),
    }));
    const gesture = useRef({ start: initialTransform, pinch: null as Pinch | null, dx: 0, dy: 0 });

    const notifyScale = useMemo(
      () => (scale: number, force = false) => {
        const bucket = Math.round(scale * 5);
        if (force || bucket !== lastBucket.current) {
          lastBucket.current = bucket;
          setReportedScale(scale);
          onScaleChange?.(scale);
        }
      },
      [onScaleChange],
    );

    const apply = useMemo(
      () => (next: ChartTransform, sync = false) => {
        current.current = constrainChart(next, size.current);
        values.x.setValue(current.current.x);
        values.y.setValue(current.current.y);
        values.scale.setValue(current.current.scale);
        notifyScale(current.current.scale, sync);
      },
      [notifyScale, values],
    );

    const responder = useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onStartShouldSetPanResponderCapture: (event) => event.nativeEvent.touches.length >= 2,
          onMoveShouldSetPanResponder: (event, state) =>
            event.nativeEvent.touches.length >= 2 ||
            (current.current.scale > MIN_ZOOM && Math.hypot(state.dx, state.dy) > 3),
          onMoveShouldSetPanResponderCapture: (event, state) =>
            event.nativeEvent.touches.length >= 2 ||
            (current.current.scale > MIN_ZOOM && Math.hypot(state.dx, state.dy) > 4),
          onPanResponderTerminationRequest: () => false,
          onShouldBlockNativeResponder: () => true,
          onPanResponderGrant: (event, state) => {
            gesture.current = {
              start: current.current,
              pinch: readPinch(event),
              dx: state.dx,
              dy: state.dy,
            };
          },
          onPanResponderMove: (event, state) => {
            const now = readPinch(event);
            const { pinch, start, dx, dy } = gesture.current;
            if (now && pinch) {
              const baseDist = Math.max(12, pinch.distance);
              apply(
                scaleChart(start, (start.scale * now.distance) / baseDist, size.current, {
                  x: now.x - pinch.x,
                  y: now.y - pinch.y,
                }),
              );
            } else if (Boolean(now) !== Boolean(pinch)) {
              gesture.current = { start: current.current, pinch: now, dx: state.dx, dy: state.dy };
            } else if (!now && start.scale > MIN_ZOOM) {
              apply({ scale: start.scale, x: start.x + state.dx - dx, y: start.y + state.dy - dy });
            }
          },
          onPanResponderRelease: () => {
            gesture.current.pinch = null;
            notifyScale(current.current.scale, true);
          },
          onPanResponderTerminate: () => {
            gesture.current.pinch = null;
            notifyScale(current.current.scale, true);
          },
        }),
      [apply, notifyScale],
    );

    const zoom = useMemo(
      () => (scale: number) => {
        apply(scaleChart(current.current, scale, size.current), true);
      },
      [apply],
    );

    useImperativeHandle(
      ref,
      () => ({
        zoomBy: (delta: number) => zoom(current.current.scale + delta),
        resetZoom: () => zoom(MIN_ZOOM),
      }),
      [zoom],
    );

    const aspect = svgProps.geometria.ancho / svgProps.geometria.alto;
    const fittedSize =
      fillViewport && stageSize.width > 0 && stageSize.height > 0
        ? {
            width: Math.floor(Math.min(stageSize.width, stageSize.height * aspect)),
            height: Math.floor(Math.min(stageSize.height, stageSize.width / aspect)),
          }
        : null;

    const viewportElement = (
      <View
        {...(!fillViewport ? responder.panHandlers : {})}
        style={[
          styles.viewport,
          fillViewport && fittedSize
            ? { width: fittedSize.width, height: fittedSize.height }
            : { aspectRatio: aspect },
        ]}
        onLayout={(event) => {
          size.current = event.nativeEvent.layout;
          apply(current.current, true);
        }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { translateX: values.x },
                { translateY: values.y },
                { scale: values.scale },
              ],
            },
          ]}
        >
          <GrowthCurveSvg {...svgProps} zoomLevel={reportedScale} />
        </Animated.View>
      </View>
    );

    return (
      <View style={[styles.widget, fillViewport && styles.widgetFill]}>
        {!ocultarBarra ? (
          <View style={styles.toolbar}>
            <Text style={[styles.title, compacto && styles.compactTitle]}>Ampliación</Text>
            <View style={styles.controls}>
              <ZoomButton
                label="Reducir gráfica"
                text="−"
                disabled={reportedScale <= MIN_ZOOM}
                compacto={compacto}
                onPress={() => zoom(reportedScale - 0.5)}
              />
              <Text
                accessibilityLabel={`Ampliación al ${Math.round(reportedScale * 100)} por ciento`}
                style={[styles.level, compacto && styles.compactLevel]}
              >
                {Math.round(reportedScale * 100)} %
              </Text>
              <ZoomButton
                label="Ampliar gráfica"
                text="+"
                disabled={reportedScale >= MAX_ZOOM}
                compacto={compacto}
                onPress={() => zoom(reportedScale + 0.5)}
              />
              <ZoomButton
                label="Restablecer ampliación"
                text="Restablecer"
                disabled={reportedScale <= MIN_ZOOM}
                compacto={compacto}
                onPress={() => zoom(MIN_ZOOM)}
              />
              {onAbrirPantallaCompleta ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ampliar gráfica en pantalla completa"
                  hitSlop={6}
                  onPress={onAbrirPantallaCompleta}
                  style={({ pressed }) => [
                    styles.button,
                    styles.fullscreenButton,
                    compacto && styles.compactSquareButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <KidoLogIcon name="fullscreen" size={compacto ? 16 : 18} />
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
        {fillViewport ? (
          <View
            {...responder.panHandlers}
            style={styles.stage}
            onLayout={(event) => {
              const w = Math.floor(event.nativeEvent.layout.width);
              const h = Math.floor(event.nativeEvent.layout.height);
              setStageSize((prev) => {
                if (prev.width === w && prev.height === h) return prev;
                return { width: w, height: h };
              });
              onStageResize?.({ width: w, height: h });
            }}
          >
            {viewportElement}
          </View>
        ) : (
          viewportElement
        )}
        {!ocultarSugerencia ? (
          <Text style={styles.hint}>
            {reportedScale > MIN_ZOOM
              ? 'Arrastra la gráfica para recorrerla.'
              : 'Pellizca la gráfica o usa los botones para ampliarla.'}
          </Text>
        ) : null}
      </View>
    );
  },
);

function ZoomButton({
  text,
  label,
  onPress,
  disabled,
  compacto = false,
}: {
  text: string;
  label: string;
  onPress: () => void;
  disabled: boolean;
  compacto?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={compacto ? 6 : undefined}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compacto && styles.compactButton,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, compacto && styles.compactButtonText]}>{text}</Text>
    </Pressable>
  );
}

const createStyles = (theme: KidoLogTheme) =>
  StyleSheet.create({
    widget: { gap: theme.spacing.sm },
    widgetFill: { flex: 1, gap: 0 },
    stage: {
      flex: 1,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    fullscreenButton: {
      width: 40,
      minWidth: 40,
      paddingHorizontal: 0,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: theme.spacing.xs,
    },
    title: { ...theme.typography.label, color: theme.colors.text, flexGrow: 1 },
    compactTitle: { fontSize: 12 },
    controls: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
    },
    level: {
      color: theme.colors.textMuted,
      ...theme.typography.caption,
      textAlign: 'center',
      minWidth: 38,
    },
    compactLevel: {
      fontSize: 11,
      minWidth: 34,
    },
    button: {
      minWidth: 40,
      minHeight: 40,
      paddingHorizontal: 8,
      borderRadius: theme.radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryLight,
    },
    compactButton: {
      minWidth: 32,
      minHeight: 32,
      paddingHorizontal: 8,
      borderRadius: theme.radius.sm,
    },
    compactSquareButton: {
      width: 32,
      minWidth: 32,
      minHeight: 32,
    },
    buttonText: { ...theme.typography.label, color: theme.colors.primaryInk },
    compactButtonText: { fontSize: 12 },
    pressed: { opacity: 0.65 },
    disabled: { opacity: 0.44 },
    viewport: {
      width: '100%',
      overflow: 'hidden',
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surface,
    },
    hint: { color: theme.colors.textMuted, ...theme.typography.caption },
  });
