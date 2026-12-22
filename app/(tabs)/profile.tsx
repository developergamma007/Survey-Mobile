import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import { decodeUsernameFromToken } from '../../helpers/auth';
import { isResponsesAdmin } from '../../helpers/adminUsers';
import { adminRoleLabel, profileAdminMenuItems } from '../../helpers/adminMenu';
import type { AdminTab } from '../../components/admin/AdminTabBar';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import PulseSyncLoginScreen from '../../components/PulseSyncLoginScreen';

const L = premium.login;

export default function AdminProfile() {
  const router = useRouter();
  const { refreshAdminAuth, clearAuth, profile } = useAdminAuth();
  const [username, setUsername] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const refreshAuth = useCallback(async () => {
    const token = await SecureStore.getItemAsync('token');
    if (token) {
      setIsAuthenticated(true);
      setUsername(await decodeUsernameFromToken(token));
    } else {
      setIsAuthenticated(false);
      setUsername('');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshAuth();
    }, [refreshAuth])
  );

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const handleLoggedIn = async () => {
    await refreshAuth();
    await refreshAdminAuth();
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Sign out of your account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await clearAuth();
          await refreshAuth();
          await refreshAdminAuth();
          router.replace('/(tabs)/home');
        },
      },
    ]);
  };

  if (!isAuthenticated) {
    return (
      <PulseSyncLoginScreen
        onLoggedIn={handleLoggedIn}
        initialMode="admin"
        showBackLink
      />
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(profile?.display_name || username).charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.heroTitle}>{profile?.display_name || username}</Text>
        <Text style={styles.heroSub}>{adminRoleLabel(profile)}</Text>
      </View>

      {isResponsesAdmin(profile) ? (
      <View style={styles.card}>
        {profileAdminMenuItems(profile).map((item) => (
          <TouchableOpacity
            key={item.id}
            style={styles.menuItem}
            onPress={() => {
              if (item.id === 'dashboard') {
                router.push('/admin');
                return;
              }
              router.push(`/admin?tab=${item.id as AdminTab}`);
            }}
          >
            <Ionicons name={item.icon as keyof typeof Ionicons.glyphMap} size={22} color={L.emeraldDark} />
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>{item.title}</Text>
              <Text style={styles.menuSub}>{item.subtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#ccc" />
          </TouchableOpacity>
        ))}
      </View>
      ) : (
        <View style={styles.card}>
          <TouchableOpacity style={styles.menuItem} onPress={() => router.push('/(tabs)/home')}>
            <Ionicons name="clipboard-outline" size={22} color={L.emeraldDark} />
            <View style={styles.menuTextWrap}>
              <Text style={styles.menuTitle}>Continue Survey</Text>
              <Text style={styles.menuSub}>Return to the field survey form</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#ccc" />
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={20} color="#FF3B30" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#e8eef5' },
  content: { padding: SCREEN_PADDING, paddingBottom: 40 },
  hero: { alignItems: 'center', marginBottom: 24, marginTop: 12 },
  heroTitle: { fontSize: 22, fontWeight: '700', color: premium.text, marginTop: 12 },
  heroSub: {
    fontSize: 14,
    color: premium.textMuted,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  card: {
    backgroundColor: premium.bgCard,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: L.emeraldDark,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 28, fontWeight: '700' },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    gap: 12,
  },
  menuTextWrap: { flex: 1 },
  menuTitle: { fontSize: 16, fontWeight: '600', color: premium.text },
  menuSub: { fontSize: 12, color: premium.textMuted, marginTop: 2 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 24,
    padding: 14,
    backgroundColor: premium.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#fecaca',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  logoutText: { color: '#FF3B30', fontWeight: '600', fontSize: 16 },
});
