import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Svg, { G, Path, Line, Text as SvgText } from 'react-native-svg';
import { legendNameWithPercent, type DistributionSlice } from '../helpers/surveyAnalytics';
import { premium } from '../constants/premiumTheme';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'];

const SIZE = 220;
const CX = SIZE / 2;
const CY = SIZE / 2 - 6;
const INNER_R = 38;
const OUTER_R = 72;
const LABEL_MIN_PCT = 0.055;

function sliceAngles(total: number, values: number[], index: number) {
  const before = values.slice(0, index).reduce((s, v) => s + v, 0);
  const value = values[index];
  const start = (before / total) * 2 * Math.PI - Math.PI / 2;
  const end = ((before + value) / total) * 2 * Math.PI - Math.PI / 2;
  return { start, end, mid: (start + end) / 2, pct: value / total };
}

function arcPath(start: number, end: number, innerR: number, outerR: number) {
  const x1 = CX + outerR * Math.cos(start);
  const y1 = CY + outerR * Math.sin(start);
  const x2 = CX + outerR * Math.cos(end);
  const y2 = CY + outerR * Math.sin(end);
  const x3 = CX + innerR * Math.cos(end);
  const y3 = CY + innerR * Math.sin(end);
  const x4 = CX + innerR * Math.cos(start);
  const y4 = CY + innerR * Math.sin(start);
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 ${large} 0 ${x4} ${y4} Z`;
}

type Props = {
  title: string;
  data: DistributionSlice[];
};

export default function PieDonutChart({ title, data }: Props) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  if (total === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.empty}>No data</Text>
      </View>
    );
  }

  const values = data.map((d) => d.value);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <G>
          {data.map((item, index) => {
            const { start, end, mid, pct } = sliceAngles(total, values, index);
            const color = COLORS[index % COLORS.length];
            const showLabel = pct >= LABEL_MIN_PCT;
            const lx0 = CX + OUTER_R * Math.cos(mid);
            const ly0 = CY + OUTER_R * Math.sin(mid);
            const lx1 = CX + (OUTER_R + 14) * Math.cos(mid);
            const ly1 = CY + (OUTER_R + 14) * Math.sin(mid);
            const anchor = lx1 > CX ? 'start' : 'end';
            return (
              <G key={`${item.name}-${index}`}>
                <Path d={arcPath(start, end, INNER_R, OUTER_R)} fill={color} />
                {showLabel ? (
                  <>
                    <Line
                      x1={lx0}
                      y1={ly0}
                      x2={lx1}
                      y2={ly1}
                      stroke="#94a3b8"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                    />
                    <SvgText
                      x={lx1}
                      y={ly1}
                      fill="#475569"
                      fontSize={8}
                      fontWeight="600"
                      textAnchor={anchor}
                      alignmentBaseline="middle"
                    >
                      {`${Math.round(pct * 100)}%`}
                    </SvgText>
                  </>
                ) : null}
              </G>
            );
          })}
        </G>
      </Svg>
      <ScrollView style={styles.legendScroll} nestedScrollEnabled showsVerticalScrollIndicator={false}>
        {data.map((item, index) => (
          <View key={`${item.name}-leg-${index}`} style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: COLORS[index % COLORS.length] }]} />
            <Text style={styles.legendText} numberOfLines={2}>
              {legendNameWithPercent(item.name, item.value, total)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    color: premium.text,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  empty: {
    paddingVertical: 28,
    color: premium.textMuted,
    fontSize: 13,
  },
  legendScroll: {
    maxHeight: 88,
    width: '100%',
    marginTop: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginBottom: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 2,
  },
  legendText: {
    flex: 1,
    fontSize: 9,
    lineHeight: 12,
    color: '#475569',
    fontWeight: '600',
  },
});