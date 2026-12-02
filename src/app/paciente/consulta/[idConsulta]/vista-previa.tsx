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
import { KidoLogIcon, type KidoLogIconName } from '../../../../views/components/KidoLogIcon';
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
  const { mode, theme } = useAppearance();
  const backdropColor = mode === 'dark' ? theme.colors.background : '#EAE6F3';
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
      backdropColor,
    );
  }, [backdropColor, detalle, historialConsultas, paciente]);

  const volver = () =>
    router.canGoBack() ? router.back() : router.replace(`/paciente/consulta/${idConsulta}/reporte`);

  if (!listo || errorInicializacion) {
    return (
      <ScreenFrame
        masthead={<Masthead title="Vista previa PDF" onBack={volver} compact singleLineTitle />}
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
        masthead={<Masthead title="Vista previa PDF" onBack={volver} compact singleLineTitle />}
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
          feedback(`PDF guardado en "${res.carpetaNombre}": ${res.nombreArchivo}`);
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

  const renderHeroAction = (
    tipo: Exclude<AccionPdf, null>,
    icon: KidoLogIconName,
    label: string,
    hint: string,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{
        disabled: accionActiva !== null,
        busy: accionActiva === tipo,
      }}
      disabled={accionActiva !== null}
      onPress={() => void ejecutarAccion(tipo)}
      style={({ pressed }) => [
        styles.heroActionButton,
        accionActiva !== null && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      {accionActiva === tipo ? (
        <ActivityIndicator size="small" color={theme.colors.onHero} />
      ) : (
        <KidoLogIcon name={icon} size={21} color={theme.colors.onHero} />
      )}
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <Masthead
        title="Vista previa PDF"
        description={filename}
        onBack={volver}
        compact
        singleLineTitle
        actions={
          <>
            {renderHeroAction(
              'guardar',
              'save',
              'Guardar PDF en el dispositivo',
              'Guarda automáticamente el reporte PDF en la carpeta KidoLog Descargas del dispositivo',
            )}
            {renderHeroAction(
              'compartir',
              'share',
              'Compartir PDF en otras aplicaciones',
              'Abre la hoja del sistema para compartir el reporte PDF',
            )}
          </>
        }
      />
      {error || actionError ? (
        <View style={styles.noticeWrap}>
          <Notice tone="error">{actionError ?? error ?? ''}</Notice>
        </View>
      ) : null}
      <SafeAreaView
        edges={['bottom', 'left', 'right']}
        style={[styles.previewArea, { backgroundColor: backdropColor }]}
      >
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
            style={[styles.webview, { backgroundColor: backdropColor }]}
            containerStyle={[styles.webviewContainer, { backgroundColor: backdropColor }]}
            scrollEnabled
            nestedScrollEnabled
            overScrollMode="content"
            showsVerticalScrollIndicator
          />
        )}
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
    webviewContainer: {
      flex: 1,
      backgroundColor: '#EAE6F3',
    },
    webview: {
      flex: 1,
      backgroundColor: '#EAE6F3',
    },
    noticeWrap: {
      paddingHorizontal: theme.spacing.page,
      paddingVertical: theme.spacing.xs,
      backgroundColor: theme.colors.background,
    },
    heroActionButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: theme.radius.md,
      borderWidth: 1,
      borderColor: theme.colors.mastheadBorder,
      backgroundColor: theme.colors.mastheadWash,
    },
    disabled: { opacity: 0.55 },
    pressed: { opacity: 0.65 },
  });
