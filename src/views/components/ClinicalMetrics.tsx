import { StyleSheet, Text, View } from 'react-native';
import type { Consulta } from '../../domain';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider';
import type { KidoLogTheme } from '../theme/tokens';
import { KidoLogIcon, type KidoLogIconName } from './KidoLogIcon';

type Measurements = Pick<Consulta, 'peso_kg' | 'longitud_talla_cm' | 'perimetro_cefalico_cm'>;

export function ClinicalMetrics({ consulta }: { consulta: Measurements }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useTheme();
  const metrics: Array<{
    label: string;
    value: string;
    unit: string;
    surface: string;
    ink: string;
    icon: KidoLogIconName;
  }> = [
    {
      label: 'Peso',
      value: consulta.peso_kg.toFixed(2),
      unit: 'kg',
      surface: colors.primaryLight,
      ink: colors.primaryInk,
      icon: 'weight',
    },
    {
      label: 'Longitud o talla',
      value: consulta.longitud_talla_cm.toFixed(1),
      unit: 'cm',
      surface: colors.indigoSurface,
      ink: colors.indigoInk,
      icon: 'stature',
    },
    {
      label: 'Perímetro cefálico',
      value: consulta.perimetro_cefalico_cm.toFixed(1),
      unit: 'cm',
      surface: colors.blueSurface,
      ink: colors.blueInk,
      icon: 'tape',
    },
  ];

  return (
    <View style={styles.row}>
      {metrics.map(({ label, value, unit, surface, ink, icon }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}, ${value} ${unit}`}
          style={[styles.tile, { backgroundColor: surface }]}
        >
          <View style={styles.labelRow}>
            <KidoLogIcon name={icon} size={15} color={ink} />
            <Text style={[styles.label, { color: ink }]}>{label}</Text>
          </View>
          <Text style={[styles.value, { color: ink }]}>
            {value} <Text style={styles.unit}>{unit}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

const createStyles = (theme: KidoLogTheme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: theme.spacing.sm },
    tile: {
      flex: 1,
      minWidth: 88,
      flexBasis: 88,
      padding: theme.spacing.compact,
      borderRadius: theme.radius.lg,
      gap: theme.spacing.sm,
      justifyContent: 'space-between',
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    label: { ...theme.typography.label, fontSize: 11, flex: 1 },
    value: { ...theme.typography.sectionTitle },
    unit: { ...theme.typography.caption },
  });
