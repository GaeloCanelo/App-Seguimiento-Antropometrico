import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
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
  const wideHeader = width >= 540;

  const [indicador, setIndicador] = useState<CodigoIndicador>(indicadorInicial);
  const [vista, setVista] = useState<VistaCurva>(vistaInicial);
  const [tipoTablaPT, setTipoTablaPT] = useState<'LONGITUD' | 'TALLA'>(tipoTablaPTInicial);
  const [selectedId, setSelectedId] = useState<string | null>(idConsultaInicial ?? null);
  const [menuAbierto, setMenuAbierto] = useState(false);

  // Sincroniza el estado inicial al abrir la vista en pantalla completa.
  useEffect(() => {
    if (!visible) return;
    setIndicador(indicadorInicial);
    setVista(vistaInicial);
    setTipoTablaPT(tipoTablaPTInicial);
    setSelectedId(idConsultaInicial ?? null);
    setMenuAbierto(false);
  }, [idConsultaInicial, indicadorInicial, tipoTablaPTInicial, visible, vistaInicial]);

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

  const chart = useMemo(
    () =>
      construirGeometriaCurvaOMS({
        indicador,
        sexo: paciente.sexo,
        vista,
        fechaNacimiento: paciente.fecha_nacimiento,
        consultas,
        tipoTablaPT,
      }),
    [consultas, indicador, paciente.fecha_nacimiento, paciente.sexo, tipoTablaPT, vista],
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

  const bubbleNearBottom = point ? point.svgY < chart.alto * 0.48 : false;

  const bubbleCard = point ? (
    <View
      style={[
        styles.bubble,
        {
          borderColor: tone.ink,
          backgroundColor: theme.colors.surface,
        },
        isLandscape
          ? styles.bubbleLandscape
          : bubbleNearBottom
            ? styles.bubblePortraitBottom
            : styles.bubblePortraitTop,
      ]}
    >
      <View style={styles.bubbleHeader}>
        <Text style={styles.bubbleTitle} numberOfLines={1}>
          Consulta seleccionada · {displayDate(point.fecha_consulta)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar detalle de consulta"
          hitSlop={8}
          onPress={() => setSelectedId(null)}
          style={({ pressed }) => [styles.bubbleClose, pressed && styles.pressed]}
        >
          <KidoLogIcon name="close" size={14} color={theme.colors.textMuted} />
        </Pressable>
      </View>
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
    </View>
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
                {wideHeader ? `${design.label} · ${metaActual?.nombre ?? ''}` : design.label}
              </Text>
              <KidoLogIcon name="chevronDown" size={16} color={theme.colors.text} />
            </Pressable>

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
              onPress={cerrar}
              style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            >
              <KidoLogIcon name="close" size={20} color={theme.colors.text} />
            </Pressable>
          </View>
        </SafeAreaView>

        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[styles.body, isLandscape && styles.bodyLandscape]}
        >
          <View style={styles.chartStage}>
            <ZoomableGrowthCurve
              key={`${indicador}-${vista}-${tipoTablaPT}`}
              geometria={chart}
              idConsultaSeleccionada={point?.id_consulta}
              onSeleccionarPunto={(item) =>
                setSelectedId((prev) => (prev === item.id_consulta ? null : item.id_consulta))
              }
              fillViewport
              ocultarSugerencia
            />
            {!isLandscape ? bubbleCard : null}
          </View>
          {isLandscape ? bubbleCard : null}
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
                          <Text
                            style={[
                              styles.menuCode,
                              active && { color: itemTone.ink },
                            ]}
                          >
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
                            <Text
                              style={[
                                styles.ptChipText,
                                active && { color: tone.onInk },
                              ]}
                            >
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
      gap: theme.spacing.xs,
      paddingHorizontal: theme.spacing.compact,
      paddingVertical: theme.spacing.xs,
    },
    dropdownButton: {
      flex: 1,
      minWidth: 0,
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingHorizontal: theme.spacing.sm,
      borderRadius: theme.radius.md,
      borderWidth: 1,
      backgroundColor: theme.colors.surface,
    },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      flexShrink: 0,
    },
    dropdownText: {
      ...theme.typography.label,
      color: theme.colors.text,
      flex: 1,
      minWidth: 0,
    },
    viewToggle: {
      minHeight: 40,
      paddingHorizontal: theme.spacing.compact,
      borderRadius: theme.radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    viewToggleText: {
      ...theme.typography.label,
      fontSize: 12,
    },
    closeButton: {
      width: 40,
      height: 40,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    body: {
      flex: 1,
      paddingHorizontal: theme.spacing.compact,
      paddingVertical: theme.spacing.sm,
      gap: theme.spacing.sm,
    },
    bodyLandscape: {
      flexDirection: 'row',
      alignItems: 'stretch',
    },
    chartStage: {
      flex: 1,
      minWidth: 0,
      minHeight: 0,
      position: 'relative',
    },
    bubble: {
      borderRadius: theme.radius.card,
      borderWidth: 1.5,
      paddingHorizontal: theme.spacing.compact,
      paddingVertical: theme.spacing.sm,
      gap: 3,
      shadowColor: '#201A44',
      shadowOpacity: 0.14,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 5,
    },
    bubblePortraitTop: {
      position: 'absolute',
      top: 52,
      right: 4,
      maxWidth: 310,
    },
    bubblePortraitBottom: {
      position: 'absolute',
      bottom: 6,
      right: 4,
      maxWidth: 310,
    },
    bubbleLandscape: {
      width: 224,
      alignSelf: 'center',
      flexShrink: 0,
    },
    bubbleHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing.xs,
    },
    bubbleTitle: {
      ...theme.typography.label,
      color: theme.colors.text,
      fontSize: 12,
      flex: 1,
    },
    bubbleClose: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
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
    menuOverlay: {
      zIndex: 20,
      backgroundColor: 'rgba(20, 16, 40, 0.25)',
    },
    menuCard: {
      marginTop: 58,
      marginHorizontal: theme.spacing.compact,
      maxWidth: 360,
      maxHeight: 380,
      borderRadius: theme.radius.card,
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
      borderRadius: theme.radius.md,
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
      borderRadius: theme.radius.pill,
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
