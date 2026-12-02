import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { createElement, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import {
  compartirReportePdf,
  construirHtmlPrevisualizacionPdf,
  construirHtmlReporteClinico,
  construirNombreArchivoPdf,
  guardarReportePdfEnDispositivo,
} from '../../../../services/pdfReportService';
import { useApp } from '../../../../viewmodels/AppProvider';
import { useResultsViewModel } from '../../../../viewmodels/useResultsViewModel';
import { useDialog, useFeedback } from '../../../../views/components/DialogProvider';
import { KidoLogIcon } from '../../../../views/components/KidoLogIcon';
import { Notice, ScreenFeedback, ScreenFrame } from '../../../../views/components/KidoLogUI';
import { Masthead } from '../../../../views/components/Masthead';
import { useAppearance, useThemedStyles } from '../../../../views/theme/ThemeProvider';
import type { KidoLogTheme } from '../../../../views/theme/tokens';
import { mensajeEnEspanol } from '../../../../views/utils/formErrors';

type AccionPdf = 'guardar' | 'compartir' | null;

export default function VistaPreviaPdfScreen() {
  const dialog = useDialog();
  const feedback = useFeedback();
  const styles = useThemedStyles(createStyles);
  const { theme, reduceMotion } = useAppearance();
  const { medico, listo, errorInicializacion } = useApp();
  const { idConsulta } = useLocalSearchParams<{ idConsulta: string }>();
  const { detalle, paciente, historialConsultas, cargando, error } = useResultsViewModel(
    idConsulta,
    undefined,
    true,
  );
  const [accionActiva, setAccionActiva] = useState<AccionPdf>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const working = useRef(false);

  const htmlPreview = useMemo(() => {
    if (!paciente || !detalle) return '';
    return construirHtmlPrevisualizacionPdf(
      construirHtmlReporteClinico({
        paciente,
        detalle,
        historialConsultas,
      }),
    );
  }, [detalle, historialConsultas, paciente]);

  const volver = () =>
    router.canGoBack() ? router.back() : router.replace(`/paciente/consulta/${idConsulta}/reporte`);

  if (!listo || errorInicializacion) {
    return (
      <ScreenFrame
        masthead={<Masthead title="Vista previa PDF" onBack={volver} compact />}
        bottom
      >
        <ScreenFeedback loading={!listo} error={errorInicializacion} empty="" />
      </ScreenFrame>
    );
  }
  if (!medico) return <Redirect href="/" />;

  if (!detalle || !paciente || !htmlPreview) {
    return (
      <ScreenFrame
        masthead={<Masthead title="Vista previa PDF" onBack={volver} compact />}
        bottom
      >
        <ScreenFeedback loading={cargando} error={error} empty="Consulta no encontrada." />
      </ScreenFrame>
    );
  }

  const filename = construirNombreArchivoPdf(paciente.folio_clinico, detalle.consulta.fecha_consulta);

  const ejecutarAccion = async (tipo: Exclude<AccionPdf, null>) => {
    if (working.current) return;
    working.current = true;
    setAccionActiva(tipo);
    setActionError(null);
    try {
      const payload = { paciente, detalle, historialConsultas };
      if (tipo === 'guardar') {
        const res = await guardarReportePdfEnDispositivo(payload);
        if (res.guardado) {
          feedback(`PDF guardado en el dispositivo (${res.nombreArchivo}).`);
        }
      } else {
        await compartirReportePdf(payload);
      }
    } catch (reason) {
      const msg = mensajeEnEspanol(
        reason,
        tipo === 'guardar'
          ? 'No se pudo guardar el PDF en el dispositivo. Puedes reintentar.'
          : 'No se pudo compartir el PDF. Puedes reintentar.',
      );
      setActionError(msg);
      dialog(
        tipo === 'guardar' ? 'Error al guardar PDF' : 'Error al compartir PDF',
        msg,
        [
          { text: 'Cerrar', style: 'cancel' },
          { text: 'Reintentar', onPress: () => void ejecutarAccion(tipo) },
        ],
      );
    } finally {
      working.current = false;
      setAccionActiva(null);
    }
  };

  return (
    <View style={styles.screen}>
      <Masthead
        title="Vista previa PDF"
        description={filename}
        onBack={volver}
        compact
      />
      <View style={styles.previewArea}>
        {Platform.OS === 'web' ? (
          createElement('iframe', {
            srcDoc: htmlPreview,
            title: filename,
            style: { width: '100%', height: '100%', border: 'none' },
          })
        ) : (
          <WebView
            originWhitelist={['*']}
            source={{ html: htmlPreview }}
            style={styles.webview}
            scalesPageToFit
            showsVerticalScrollIndicator
          />
        )}
      </View>
      {error || actionError ? (
        <View style={styles.noticeWrap}>
          <Notice tone="error">{actionError ?? error ?? ''}</Notice>
        </View>
      ) : null}
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footerShell}>
        <View style={styles.footerBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Guardar PDF en el dispositivo"
            accessibilityHint="Elige una carpeta del dispositivo para exportar y guardar el archivo PDF"
            accessibilityState={{
              disabled: accionActiva !== null,
              busy: accionActiva === 'guardar',
            }}
            disabled={accionActiva !== null}
            onPress={() => void ejecutarAccion('guardar')}
            style={({ pressed }) => [
              styles.iconButton,
              styles.saveButton,
              accionActiva !== null && styles.disabled,
              pressed && styles.pressed,
              pressed && !reduceMotion && styles.pressedMotion,
            ]}
          >
            {accionActiva === 'guardar' ? (
              <ActivityIndicator color={theme.colors.onPrimary} />
            ) : (
              <KidoLogIcon name="save" size={24} color={theme.colors.onPrimary} />
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Compartir PDF en otras aplicaciones"
            accessibilityHint="Abre la hoja del sistema para compartir el reporte PDF"
            accessibilityState={{
              disabled: accionActiva !== null,
              busy: accionActiva === 'compartir',
            }}
            disabled={accionActiva !== null}
            onPress={() => void ejecutarAccion('compartir')}
            style={({ pressed }) => [
              styles.iconButton,
              styles.shareButton,
              accionActiva !== null && styles.disabled,
              pressed && styles.pressed,
              pressed && !reduceMotion && styles.pressedMotion,
            ]}
          >
            {accionActiva === 'compartir' ? (
              <ActivityIndicator color={theme.colors.primaryInk} />
            ) : (
              <KidoLogIcon name="share" size={24} color={theme.colors.primaryInk} />
            )}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const createStyles = (theme: KidoLogTheme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    previewArea: {
      flex: 1,
      backgroundColor: '#EAE6F3',
    },
    webview: {
      flex: 1,
      backgroundColor: '#EAE6F3',
    },
    noticeWrap: {
      paddingHorizontal: theme.spacing.page,
      paddingTop: theme.spacing.sm,
      backgroundColor: theme.colors.background,
    },
    footerShell: {
      backgroundColor: theme.colors.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.border,
    },
    footerBar: {
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.page,
      paddingVertical: theme.spacing.compact,
    },
    iconButton: {
      flex: 1,
      height: 54,
      borderRadius: theme.radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveButton: {
      backgroundColor: theme.colors.primary,
    },
    shareButton: {
      backgroundColor: theme.colors.primaryLight,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    disabled: { opacity: 0.55 },
    pressed: { opacity: 0.82 },
    pressedMotion: { transform: [{ scale: 0.985 }] },
  });
