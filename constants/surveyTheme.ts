import { Platform, type ViewStyle } from 'react-native';

export const surveyTheme = {
  pageBg: '#e8eef5',
  cardBg: '#ffffff',
  headerStart: '#0b1220',
  headerMid: '#111827',
  headerEnd: '#064e3b',
  accent: '#34d399',
  text: '#0f172a',
  muted: '#64748b',
  label: '#64748b',
  border: 'rgba(15, 23, 42, 0.08)',
  sectionBg: '#f8fafc',
  sectionBorder: 'rgba(148, 163, 184, 0.28)',
  inputBorder: 'rgba(203, 213, 225, 0.95)',
  readonlyBg: '#f1f5f9',
  readonlyText: '#475569',
};

export const cardShadow: ViewStyle = {
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 14 },
  shadowOpacity: Platform.OS === 'android' ? 0.22 : 0.18,
  shadowRadius: 24,
  elevation: 14,
};

export const sectionShadow: ViewStyle = {
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.1,
  shadowRadius: 12,
  elevation: 5,
};

export const boxShadow: ViewStyle = {
  shadowColor: '#0f172a',
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.08,
  shadowRadius: 8,
  elevation: 3,
};
