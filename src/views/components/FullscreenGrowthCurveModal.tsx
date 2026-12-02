import { router } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ConsultaConResultados } from '../../data';
import {
  CATALOGO_INDICADORES,
  clasificarIndicador,
  type CodigoIndicador,
  type Paciente,
} from '../../domain';
import { construirGeometriaCurvaOMS, type VistaCurva } from '../../services/growthChartBuilder';
import { useAppearance, useThemedStyles } from '../theme/ThemeProvider';
import type { KidoLogTheme } from '../theme/tokens';
import { displayDate } from '../utils/clinicalDisplay';
import { classificationInk, indicatorDesign } from '../utils/indicators';
import { KidoLogIcon } from './KidoLogIcon';
import { ZoomableGrowthCurve } from './ZoomableGrowthCurve';

export interface FullscreenGrowthCurveState {
  indicador: CodigoIndicador;
  vista: VistaCurva;
  tipoTablaPT: 'LONGITUD' | 'TALLA';
  idConsulta?: string;
}

interface FullscreenGrowthCurveModalProps {
  visible: boolean;
  onClose: (estadoFinal?: FullscreenGrowthCurveState) => void;
  paciente: Paciente;
  consultas: ConsultaConResultados[];
  indicadorInicial: CodigoIndicador;
  vistaInicial?: VistaCurva;
  tipoTablaPTInicial?: 'LONGITUD' | 'TALLA';
  idConsultaInicial?: string;
}

const pTTables = [
  { value: 'LONGITUD', label: 'Longitud · 45–110 cm' },
  { value: 'TALLA', label: 'Talla · 65–120 cm' },
] as const;

const indicadorCorto: Record<CodigoIndicador, string> = {
  P_E: 'Peso/edad',
  T_E: 'Talla/edad',
  P_T: 'Peso/talla',
  PC_E: 'PC/edad',
  IMC_E: 'IMC/edad',
};

export function FullscreenGrowthCurveModal({
  visible,
  onClose,
  paciente,
  consultas,
  indicadorInicial,
  vistaInicial = 'Z',
  tipoTablaPTInicial = 'LONGITUD',
  idConsultaInicial,
}: FullscreenGrowthCurveModalProps) {
  const styles = useThemedStyles(createStyles);
  const { mode, theme } = useAppearance();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [indicador, setIndicador] = useState<CodigoIndicador>(indicadorInicial);
  const [vista, setVista] = useState<VistaCurva>(vistaInicial);
  const [tipoTablaPT, setTipoTablaPT] = useState<'LONGITUD' | 'TALLA'>(tipoTablaPTInicial);
  const [selectedId, setSelectedId] = useState<string | null>(idConsultaInicial ?? null);
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [translucido, setTranslucido] = useState(false);
  const [draggingBubble, setDraggingBubble] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [bodySize, setBodySize] = useState({ width: 0, height: 0 });
  const [bubbleSize, setBubbleSize] = useState({ width: 236, height: 146 });

  const bubblePos = useRef(new Animated.ValueXY({ x: 10, y: 56 })).current;
  const bubbleCoord = useRef({ x: 10, y: 56 });
  const dragOrigin = useRef({ x: 10, y: 56 });
  const initializedBubblePos = useRef(false);

  const clampBubble = useMemo(
    () => (x: number, y: number, bSize = bodySize, cardSize = bubbleSize) => {
      const maxX = Math.max(8, bSize.width - cardSize.width - 8);
      const maxY = Math.max(8, bSize.height - cardSize.height - 8);
      return {
        x: Math.max(8, Math.min(maxX, x)),
        y: Math.max(8, Math.min(maxY, y)),
      };
    },
    [bodySize, bubbleSize],
  );

  // Sincroniza el estado inicial al abrir la vista en pantalla completa.
  useEffect(() => {
    if (!visible) return;
    setIndicador(indicadorInicial);
    setVista(vistaInicial);
    setTipoTablaPT(tipoTablaPTInicial);
    setSelectedId(idConsultaInicial ?? null);
    setMenuAbierto(false);
    setTranslucido(false);
    initializedBubblePos.current = false;
  }, [idConsultaInicial, indicadorInicial, tipoTablaPTInicial, visible, vistaInicial]);

  // Posiciona la ventana flotante sin tapar el encabezado ni salir de pantalla al rotar.
  useEffect(() => {
    if (bodySize.width <= 0 || bodySize.height <= 0) return;
    if (!initializedBubblePos.current) {
      const init = clampBubble(bodySize.width - bubbleSize.width - 10, bodySize.height - bubbleSize.height - 10);
      bubbleCoord.current = init;
      bubblePos.setValue(init);
      initializedBubblePos.current = true;
      return;
    }
    const clamped = clampBubble(bubbleCoord.current.x, bubbleCoord.current.y);
    bubbleCoord.current = clamped;
    bubblePos.setValue(clamped);
  }, [bodySize, bubblePos, bubbleSize, clampBubble]);

  // Desbloquea la rotación (vertical u horizontal) solo mientras la pantalla completa está abierta.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      try {
        const supportsAll = await ScreenOrientation.supportsOrientationLockAsync(
          ScreenOrientation.OrientationLock.ALL,
        );
        if (cancelled) return;
        await ScreenOrientation.lockAsync(
          supportsAll
            ? ScreenOrientation.OrientationLock.ALL
            : ScreenOrientation.OrientationLock.DEFAULT,
        );
      } catch {
        // Ignorar en entornos sin soporte nativo de orientación (p. ej. web o pruebas).
      }
    })();

    return () => {
      cancelled = true;
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [visible]);

  const bubblePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) => Math.hypot(gesture.dx, gesture.dy) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragOrigin.current = bubbleCoord.current;
          setDraggingBubble(true);
        },
        onPanResponderMove: (_, gesture) => {
          const next = clampBubble(
            dragOrigin.current.x + gesture.dx,
            dragOrigin.current.y + gesture.dy,
          );
          bubbleCoord.current = next;
          bubblePos.setValue(next);
        },
        onPanResponderRelease: () => setDraggingBubble(false),
        onPanResponderTerminate: () => setDraggingBubble(false),
      }),
    [bubblePos, clampBubble],
  );

  // Calcula proporciones SVG nativas que llenan toda el área disponible tanto en vertical como en horizontal.
  const chartDims = useMemo(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) {
      return isLandscape ? { ancho: 680, alto: 320 } : { ancho: 380, alto: 580 };
    }
    if (stageSize.height >= stageSize.width) {
      const ancho = 380;
      const alto = Math.max(380, Math.round((ancho * stageSize.height) / stageSize.width));
      return { ancho, alto };
    }
    const alto = 320;
    const ancho = Math.max(460, Math.round((alto * stageSize.width) / stageSize.height));
    return { ancho, alto };
  }, [isLandscape, stageSize.height, stageSize.width]);

  const chart = useMemo(
    () =>
      construirGeometriaCurvaOMS({
        indicador,
        sexo: paciente.sexo,
        vista,
        fechaNacimiento: paciente.fecha_nacimiento,
        consultas,
        tipoTablaPT,
        ancho: chartDims.ancho,
        alto: chartDims.alto,
      }),
    [
      chartDims.alto,
      chartDims.ancho,
      consultas,
      indicador,
      paciente.fecha_nacimiento,
      paciente.sexo,
      tipoTablaPT,
      vista,
    ],
  );

  const tone = indicatorDesign[indicador][mode];
  const design = indicatorDesign[indicador];
  const metaActual = CATALOGO_INDICADORES.find((item) => item.codigo_indicador === indicador);
  const point = selectedId
    ? (chart.puntosPaciente.find((item) => item.id_consulta === selectedId) ?? null)
    : null;

  const cerrar = () => {
    setMenuAbierto(false);
    onClose({
      indicador,
      vista,
      tipoTablaPT,
      idConsulta: point?.id_consulta ?? undefined,
    });
  };

  const abrirConsulta = () => {
    if (!point) return;
    const targetId = point.id_consulta;
    cerrar();
    router.push(`/paciente/consulta/${targetId}`);
  };

  const bubbleOpacity = draggingBubble ? 0.55 : translucido ? 0.44 : 0.92;
  const bubbleBg =
    mode === 'dark'
      ? `rgba(29, 25, 43, ${bubbleOpacity})`
      : `rgba(255, 255, 255, ${bubbleOpacity})`;

  const floatingConsultation = point ? (
    <Animated.View
      {...bubblePanResponder.panHandlers}
      onLayout={(event) => {
        const w = Math.ceil(event.nativeEvent.layout.width);
        const h = Math.ceil(event.nativeEvent.layout.height);
        setBubbleSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }}
      style={[
        styles.bubble,
        {
          borderColor: tone.ink,
          backgroundColor: bubbleBg,
          transform: [{ translateX: bubblePos.x }, { translateY: bubblePos.y }],
        },
      ]}
    >
      <View style={styles.bubbleHeader}>
        <Text style={styles.bubbleHeaderLabel}>Consulta seleccionada</Text>
        <View style={styles.bubbleHeaderActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              translucido ? 'Hacer ventana más sólida' : 'Hacer ventana translúcida'
            }
            hitSlop={8}
            onPress={() => setTranslucido((prev) => !prev)}
            style={({ pressed }) => [
              styles.bubbleMiniBtn,
              translucido && { backgroundColor: tone.surface },
              pressed && styles.pressed,
            ]}
          >
            <KidoLogIcon
              name="eye"
              size={13}
              color={translucido ? tone.ink : theme.colors.textMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar detalle de consulta"
            hitSlop={8}
            onPress={() => setSelectedId(null)}
            style={({ pressed }) => [styles.bubbleMiniBtn, pressed && styles.pressed]}
          >
            <KidoLogIcon name="close" size={13} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      </View>

      <Text style={styles.bubbleDate}>{displayDate(point.fecha_consulta)}</Text>
      <Text style={styles.bubbleMetrics}>
        {point.valorObservado.toFixed(2)} {chart.unidadY} · Z {point.puntajeZ.toFixed(2)} · P
        {point.percentil.toFixed(1)}
      </Text>
      <Text
        style={[
          styles.bubbleStatus,
          {
            color: classificationInk(
              clasificarIndicador(indicador, point.puntajeZ).severidad,
              theme,
              tone.ink,
            ),
          },
        ]}
      >
        {point.clasificacionEtiqueta}
        {point.esAtipico ? ' · Atípico' : ''}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ver consulta"
        onPress={abrirConsulta}
        style={({ pressed }) => [
          styles.bubbleActionBtn,
          { backgroundColor: tone.surface, borderColor: tone.ink },
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.bubbleActionText, { color: tone.ink }]}>Ver consulta</Text>
      </Pressable>
    </Animated.View>
  ) : null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape',
        'landscape-left',
        'landscape-right',
      ]}
      onRequestClose={cerrar}
    >
      <View style={[styles.container, { backgroundColor: tone.surface }]}>
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={[styles.headerShell, { backgroundColor: theme.colors.surface }]}
        >
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Indicador ${design.label}: ${metaActual?.nombre ?? ''}. Toca para cambiar`}
              accessibilityState={{ expanded: menuAbierto }}
              onPress={() => setMenuAbierto((prev) => !prev)}
              style={({ pressed }) => [
                styles.dropdownButton,
                { borderColor: tone.ink },
                pressed && styles.pressed,
              ]}
            >
              <View style={[styles.dot, { backgroundColor: tone.ink }]} />
              <Text style={styles.dropdownText} numberOfLines={1}>
                {isLandscape
                  ? `${design.label} · ${metaActual?.nombre ?? ''}`
                  : `${design.label} · ${indicadorCorto[indicador]}`}
              </Text>
              <KidoLogIcon name="chevronDown" size={14} color={theme.colors.text} />
            </Pressable>

            <View style={styles.rightControls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  vista === 'Z'
                    ? 'Mostrando Puntaje Z. Toca para cambiar a Percentiles'
                    : 'Mostrando Percentiles. Toca para cambiar a Puntaje Z'
                }
                onPress={() => setVista((prev) => (prev === 'Z' ? 'PERCENTIL' : 'Z'))}
                style={({ pressed }) => [
                  styles.viewToggle,
                  { backgroundColor: tone.ink },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.viewToggleText, { color: tone.onInk }]} numberOfLines={1}>
                  {vista === 'Z' ? 'Puntaje Z' : 'Percentiles'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Salir de pantalla completa"
                hitSlop={8}
                onPress={cerrar}
                style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
              >
                <KidoLogIcon name="close" size={16} color={theme.colors.text} />
              </Pressable>
            </View>
          </View>
        </SafeAreaView>

        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.body}>
          <View
            style={styles.chartStage}
            onLayout={(event) => {
              const w = Math.floor(event.nativeEvent.layout.width);
              const h = Math.floor(event.nativeEvent.layout.height);
              setBodySize((prev) =>
                prev.width === w && prev.height === h ? prev : { width: w, height: h },
              );
            }}
          >
            <ZoomableGrowthCurve
              key={`${indicador}-${vista}-${tipoTablaPT}`}
              geometria={chart}
              idConsultaSeleccionada={point?.id_consulta}
              onSeleccionarPunto={(item) =>
                setSelectedId((prev) => (prev === item.id_consulta ? null : item.id_consulta))
              }
              fillViewport
              ocultarSugerencia
              compacto
              onStageResize={(next) =>
                setStageSize((prev) =>
                  prev.width === next.width && prev.height === next.height ? prev : next,
                )
              }
            />
            {floatingConsultation}
          </View>
        </SafeAreaView>

        {menuAbierto ? (
          <View style={[StyleSheet.absoluteFill, styles.menuOverlay]} pointerEvents="box-none">
            <Pressable
              accessibilityLabel="Cerrar menú de indicadores"
              style={StyleSheet.absoluteFill}
              onPress={() => setMenuAbierto(false)}
            />
            <SafeAreaView edges={['top', 'left', 'right']} pointerEvents="box-none">
              <View style={styles.menuCard}>
                <ScrollView bounces={false}>
                  {CATALOGO_INDICADORES.map((meta) => {
                    const code = meta.codigo_indicador;
                    const itemDesign = indicatorDesign[code];
                    const itemTone = itemDesign[mode];
                    const active = code === indicador;
                    return (
                      <Pressable
                        key={code}
                        accessibilityRole="menuitem"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          setIndicador(code);
                          setMenuAbierto(false);
                        }}
                        style={({ pressed }) => [
                          styles.menuItem,
                          active && { backgroundColor: itemTone.surface },
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={[styles.dot, { backgroundColor: itemTone.ink }]} />
                        <View style={styles.menuCopy}>
                          <Text style={[styles.menuCode, active && { color: itemTone.ink }]}>
                            {itemDesign.label}
                          </Text>
                          <Text style={styles.menuName} numberOfLines={1}>
                            {meta.nombre}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  {indicador === 'P_T' ? (
                    <View style={styles.ptRow}>
                      {pTTables.map((opt) => {
                        const active = tipoTablaPT === opt.value;
                        return (
                          <Pressable
                            key={opt.value}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => {
                              setTipoTablaPT(opt.value);
                              setMenuAbierto(false);
                            }}
                            style={({ pressed }) => [
                              styles.ptChip,
                              active && { backgroundColor: tone.ink },
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text style={[styles.ptChipText, active && { color: tone.onInk }]}>
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </ScrollView>
              </View>
            </SafeAreaView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const createStyles = (theme: KidoLogTheme) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    headerShell: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.border,
      zIndex: 5,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      paddingHorizontal: theme.spacing.compact,
      paddingVertical: 6,
    },
    dropdownButton: {
      flexShrink: 1,
      minHeight: 34,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      backgroundColor: theme.colors.surface,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      flexShrink: 0,
    },
    dropdownText: {
      ...theme.typography.label,
      fontSize: 12,
      color: theme.colors.text,
      flexShrink: 1,
    },
    rightControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    viewToggle: {
      minHeight: 34,
      paddingHorizontal: 12,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    viewToggleText: {
      ...theme.typography.label,
      fontSize: 12,
    },
    closeButton: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: theme.colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flex: 1,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
    },
    chartStage: {
      flex: 1,
      minWidth: 0,
      minHeight: 0,
      position: 'relative',
    },
    bubble: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: 242,
      borderRadius: 10,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 8,
      gap: 4,
      shadowColor: '#201A44',
      shadowOpacity: 0.16,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 6,
      zIndex: 15,
    },
    bubbleHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    bubbleHeaderLabel: {
      ...theme.typography.caption,
      color: theme.colors.textMuted,
      fontWeight: '600',
      flex: 1,
    },
    bubbleHeaderActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    bubbleMiniBtn: {
      width: 24,
      height: 24,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bubbleDate: {
      ...theme.typography.label,
      color: theme.colors.text,
      fontSize: 13,
    },
    bubbleMetrics: {
      ...theme.typography.bodySmall,
      color: theme.colors.textMuted,
      fontSize: 12,
      fontVariant: ['tabular-nums'],
    },
    bubbleStatus: {
      ...theme.typography.label,
      fontSize: 12,
    },
    bubbleActionBtn: {
      marginTop: 2,
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 7,
      borderWidth: 1,
      alignItems: 'center',
    },
    bubbleActionText: {
      ...theme.typography.label,
      fontSize: 12,
    },
    menuOverlay: {
      zIndex: 25,
      backgroundColor: 'rgba(20, 16, 40, 0.25)',
    },
    menuCard: {
      marginTop: 48,
      marginHorizontal: theme.spacing.compact,
      maxWidth: 340,
      maxHeight: 380,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
      padding: theme.spacing.xs,
      shadowColor: '#201A44',
      shadowOpacity: 0.2,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.compact,
      paddingVertical: theme.spacing.sm,
      borderRadius: 8,
    },
    menuCopy: {
      flex: 1,
      minWidth: 0,
    },
    menuCode: {
      ...theme.typography.label,
      color: theme.colors.text,
    },
    menuName: {
      ...theme.typography.caption,
      color: theme.colors.textMuted,
    },
    ptRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.xs,
      paddingTop: theme.spacing.xs,
      paddingHorizontal: theme.spacing.xs,
      paddingBottom: theme.spacing.xs,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
      marginTop: theme.spacing.xs,
    },
    ptChip: {
      flex: 1,
      minWidth: 130,
      paddingVertical: theme.spacing.xs,
      paddingHorizontal: theme.spacing.sm,
      borderRadius: 8,
      backgroundColor: theme.colors.primaryLight,
      alignItems: 'center',
    },
    ptChipText: {
      ...theme.typography.caption,
      color: theme.colors.primaryInk,
      fontWeight: '600',
    },
    pressed: { opacity: 0.68 },
  });
