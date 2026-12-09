import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { API_URL } from '../../constants/config';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import type { SurveyorProfile } from '../../helpers/surveyorSession';
import {
  filterAssembliesForAdmin,
  isAssemblyScopedAdmin,
  lockedAssemblyNo,
} from '../../helpers/adminAssemblyScope';
import TablePagination from './TablePagination';

type SurveyAdminRow = {
  id: number;
  username: string;
  display_name: string;
  mobile: string;
  created_at: string;
  disabled: boolean;
  assembly_no: number | null;
  assembly_name: string | null;
  assembly_nos?: number[];
  admin_role?: string;
  is_protected: boolean;
};

type AssemblyOption = { assembly_no: number; assembly_name_en: string | null };

type SortMode = 'latest' | 'oldest' | 'name-asc' | 'name-desc';

function formatDate(value: string) {
  try {
    return new Date(value).toLocaleString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export default function AdminsPanel({ adminProfile }: { adminProfile?: SurveyorProfile | null }) {
  const [admins, setAdmins] = useState<SurveyAdminRow[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [contextAssembly, setContextAssembly] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('latest');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<SurveyAdminRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [mobile, setMobile] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [assemblyNos, setAssemblyNos] = useState<number[]>([]);
  const [adminRole, setAdminRole] = useState<'assembly_admin' | 'field_supervisor'>('assembly_admin');
  const [actionId, setActionId] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [pageSize] = useState(25);
  const [statsRows, setStatsRows] = useState<SurveyAdminRow[]>([]);

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await SecureStore.getItemAsync('token');
      if (!token) {
        setError('Not signed in');
        return;
      }
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset),
        sort: sortMode,
      });
      if (query.trim()) params.set('q', query.trim());
      if (contextAssembly) params.set('context_assembly', contextAssembly);
      const res = await axios.get(`${API_URL}/api/survey-admins?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = res.data as { items: SurveyAdminRow[]; total: number };
      setAdmins(Array.isArray(data.items) ? data.items : []);
      setTotal(typeof data.total === 'number' ? data.total : 0);
    } catch {
      setError('Could not load admins');
    } finally {
      setLoading(false);
    }
  }, [contextAssembly, offset, pageSize, query, sortMode]);

  const loadStats = useCallback(async () => {
    const token = await SecureStore.getItemAsync('token');
    if (!token) return;
    try {
      const params = new URLSearchParams({ all: '1', sort: sortMode });
      if (query.trim()) params.set('q', query.trim());
      if (contextAssembly) params.set('context_assembly', contextAssembly);
      const res = await axios.get(`${API_URL}/api/survey-admins?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = res.data as { items: SurveyAdminRow[] };
      setStatsRows(Array.isArray(data.items) ? data.items : []);
    } catch {
      setStatsRows([]);
    }
  }, [contextAssembly, query, sortMode]);

  useEffect(() => {
    setOffset(0);
  }, [query, contextAssembly, sortMode]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    axios
      .get(`${API_URL}/api/assemblies`)
      .then((res) => {
        const rows = Array.isArray(res.data) ? res.data : [];
        setAssemblies(filterAssembliesForAdmin(rows, adminProfile));
      })
      .catch(() => setAssemblies([]));
  }, [loadAdmins, adminProfile]);

  useEffect(() => {
    const lock = lockedAssemblyNo(adminProfile);
    if (lock != null) setContextAssembly(String(lock));
  }, [adminProfile]);

  useEffect(() => {
    if (!modalOpen) return;
    if (editingAdmin) {
      setDisplayName(editingAdmin.display_name);
      setMobile(editingAdmin.mobile || '');
      setUsername(editingAdmin.username);
      setPassword('');
      const nos =
        editingAdmin.assembly_nos?.length
          ? [...editingAdmin.assembly_nos]
          : editingAdmin.assembly_no != null
            ? [editingAdmin.assembly_no]
            : [];
      setAssemblyNos(nos);
      setAdminRole(editingAdmin.admin_role === 'field_supervisor' ? 'field_supervisor' : 'assembly_admin');
    } else {
      setDisplayName('');
      setMobile('');
      setUsername('');
      setPassword('');
      setAssemblyNos(contextAssembly ? [Number(contextAssembly)] : []);
      setAdminRole('assembly_admin');
    }
  }, [modalOpen, editingAdmin, contextAssembly]);

  const stats = useMemo(
    () => ({
      total: statsRows.length,
      active: statsRows.filter((a) => !a.disabled).length,
      blocked: statsRows.filter((a) => a.disabled).length,
    }),
    [statsRows]
  );

  const saveAdmin = async () => {
    setSaving(true);
    const isEdit = editingAdmin != null && editingAdmin.id > 0;
    try {
      const token = await SecureStore.getItemAsync('token');
      if (!token) throw new Error('Not signed in');
      const payload: Record<string, unknown> = {
        display_name: displayName.trim(),
        mobile: mobile.trim(),
        username: username.trim().toLowerCase(),
        assembly_nos: assemblyNos,
        admin_role: adminRole,
      };
      if (isEdit) {
        if (password.trim()) payload.password = password;
        await axios.patch(`${API_URL}/api/survey-admins/${editingAdmin!.id}`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
      } else {
        payload.password = password;
        await axios.post(`${API_URL}/api/survey-admins`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      setModalOpen(false);
      setEditingAdmin(null);
      await loadAdmins();
      await loadStats();
    } catch (e: unknown) {
      const message = axios.isAxiosError(e)
        ? String(e.response?.data?.detail || (isEdit ? 'Could not update admin' : 'Could not create admin'))
        : isEdit
          ? 'Could not update admin'
          : 'Could not create admin';
      Alert.alert(isEdit ? 'Edit admin' : 'Add admin', message);
    } finally {
      setSaving(false);
    }
  };

  const toggleAssemblyNo = (asmNo: number) => {
    setAssemblyNos((prev) =>
      prev.includes(asmNo) ? prev.filter((n) => n !== asmNo) : [...prev, asmNo],
    );
  };

  const toggleBlocked = async (row: SurveyAdminRow) => {
    if (row.is_protected || row.id <= 0) return;
    setActionId(row.id);
    try {
      const token = await SecureStore.getItemAsync('token');
      if (!token) return;
      await axios.patch(
        `${API_URL}/api/survey-admins/${row.id}`,
        { disabled: !row.disabled },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      await loadAdmins();
      await loadStats();
    } catch {
      Alert.alert('Admin', 'Could not update status');
    } finally {
      setActionId(null);
    }
  };

  if (loading && admins.length === 0) {
    return (
      <View style={styles.contentLoader}>
        <ActivityIndicator size="large" color={premium.login.emeraldDark} />
        <Text style={styles.loadingText}>Loading admins…</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <Ionicons name="shield-outline" size={18} color="#0D9488" />
        <View style={styles.headText}>
          <Text style={styles.title}>Manage Admins</Text>
          <Text style={styles.sub}>Responses dashboard logins and assembly scope.</Text>
        </View>
      </View>

      <View style={styles.contextRow}>
        <Text style={styles.contextLabel}>CONTEXT</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.contextChips}>
          <TouchableOpacity
            style={[styles.chip, !contextAssembly && styles.chipActive]}
            onPress={() => setContextAssembly('')}
          >
            <Text style={[styles.chipText, !contextAssembly && styles.chipTextActive]}>All</Text>
          </TouchableOpacity>
          {assemblies.map((a) => {
            const key = String(a.assembly_no);
            const selected = contextAssembly === key;
            return (
              <TouchableOpacity
                key={a.assembly_no}
                style={[styles.chip, selected && styles.chipActive]}
                onPress={() => setContextAssembly(key)}
              >
                <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                  {a.assembly_name_en || `Assembly ${a.assembly_no}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => {
            setEditingAdmin(null);
            setModalOpen(true);
          }}
        >
          <Ionicons name="add" size={16} color="#fff" />
          <Text style={styles.addBtnText}>Add admin</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        placeholder="Search by name / phone"
        placeholderTextColor="#94A3B8"
      />

      <View style={styles.stats}>
        <Text style={[styles.stat, styles.statTotal]}>Total: {stats.total}</Text>
        <Text style={[styles.stat, styles.statActive]}>Active: {stats.active}</Text>
        <Text style={[styles.stat, styles.statBlocked]}>Blocked: {stats.blocked}</Text>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {loading && admins.length === 0 ? (
        <View style={styles.loadingInline}>
          <ActivityIndicator color={premium.login.emeraldDark} />
          <Text style={styles.loadingInlineText}>Loading admins…</Text>
        </View>
      ) : null}

      {admins.map((row) => (
        <View key={`${row.id}-${row.username}`} style={styles.card}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(row.display_name)}</Text>
          </View>
          <View style={styles.cardBody}>
            <View style={styles.cardTop}>
              <Text style={styles.cardName}>{row.display_name}</Text>
              <Text style={styles.badge}>{row.assembly_name || 'All assemblies'}</Text>
              {row.admin_role === 'field_supervisor' ? (
                <Text style={styles.badge}>Field supervisor</Text>
              ) : null}
              <Text style={[styles.badge, row.disabled ? styles.badgeBlocked : styles.badgeActive]}>
                {row.disabled ? 'BLOCKED' : 'ACTIVE'}
              </Text>
            </View>
            <Text style={styles.meta}>
              {row.mobile || '—'} · {row.username} · {formatDate(row.created_at)}
            </Text>
          </View>
          {!row.is_protected && row.id > 0 ? (
            <View style={styles.cardActions}>
              <TouchableOpacity
                style={styles.actionBtn}
                onPress={() => {
                  setEditingAdmin(row);
                  setModalOpen(true);
                }}
              >
                <Text style={styles.actionBtnText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtn}
                disabled={actionId === row.id}
                onPress={() => toggleBlocked(row)}
              >
                <Text style={styles.actionBtnText}>
                  {actionId === row.id ? '…' : row.disabled ? 'Unblock' : 'Block'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ))}

      <TablePagination total={total} offset={offset} pageSize={pageSize} onPageChange={setOffset} />

      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setModalOpen(false);
          setEditingAdmin(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{editingAdmin ? 'Edit admin' : 'Add admin'}</Text>
            <Text style={styles.modalSub}>
              {editingAdmin ? 'Update login, role, and assemblies.' : 'Create a responses dashboard login.'}
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Name"
              placeholderTextColor="#94A3B8"
              value={displayName}
              onChangeText={setDisplayName}
            />
            <TextInput
              style={styles.input}
              placeholder="Mobile (10 digits)"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              value={mobile}
              onChangeText={(v) => setMobile(v.replace(/\D/g, '').slice(0, 10))}
            />
            <TextInput
              style={styles.input}
              placeholder="Login email"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
            />
            <TextInput
              style={styles.input}
              placeholder="Password (min 6)"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <Text style={styles.roleLabel}>Role</Text>
            <View style={styles.roleRow}>
              {(['assembly_admin', 'field_supervisor'] as const).map((role) => (
                <TouchableOpacity
                  key={role}
                  style={[styles.chip, adminRole === role && styles.chipActive]}
                  onPress={() => setAdminRole(role)}
                >
                  <Text style={[styles.chipText, adminRole === role && styles.chipTextActive]}>
                    {role === 'field_supervisor' ? 'Field supervisor' : 'Assembly admin'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.roleLabel}>Assemblies (multi-select)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.formAsmRow}>
              {assemblies.map((a) => {
                const selected = assemblyNos.includes(a.assembly_no);
                return (
                  <TouchableOpacity
                    key={a.assembly_no}
                    style={[styles.chip, selected && styles.chipActive]}
                    onPress={() => toggleAssemblyNo(a.assembly_no)}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {a.assembly_name_en || `Assembly ${a.assembly_no}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {editingAdmin ? (
              <TextInput
                style={styles.input}
                placeholder="New password (optional)"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            ) : null}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => {
                  setModalOpen(false);
                  setEditingAdmin(null);
                }}
                disabled={saving}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalSave} onPress={() => void saveAdmin()} disabled={saving}>
                <Text style={styles.modalSaveText}>
                  {saving ? 'Saving…' : editingAdmin ? 'Save changes' : 'Add admin'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: SCREEN_PADDING, paddingBottom: 28, gap: 10 },
  contentLoader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SCREEN_PADDING,
    gap: 10,
  },
  loadingText: { color: premium.textMuted, fontSize: 14 },
  errorText: { color: '#DC2626', fontSize: 13, fontWeight: '600' },
  loadingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  loadingInlineText: { color: premium.textMuted, fontSize: 13 },
  head: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  headText: { flex: 1 },
  title: { fontSize: 16, fontWeight: '800', color: premium.text },
  sub: { fontSize: 12, color: premium.textMuted, marginTop: 2 },
  contextRow: { gap: 8 },
  contextLabel: { fontSize: 10, fontWeight: '800', color: '#64748B', letterSpacing: 0.6 },
  contextChips: { maxHeight: 40 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#CCFBF1', borderColor: '#5EEAD4' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  chipTextActive: { color: '#0F766E' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    backgroundColor: '#0D9488',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  addBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  search: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
    color: premium.text,
    backgroundColor: '#fff',
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: '800',
    overflow: 'hidden',
  },
  statTotal: { backgroundColor: '#DBEAFE', color: '#1D4ED8' },
  statActive: { backgroundColor: '#DCFCE7', color: '#15803D' },
  statBlocked: { backgroundColor: '#FEE2E2', color: '#B91C1C' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#ECFEFF',
    borderWidth: 1,
    borderColor: '#A5F3FC',
    borderRadius: 14,
    padding: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  cardBody: { flex: 1, minWidth: 0 },
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  cardName: { fontSize: 14, fontWeight: '800', color: premium.text },
  badge: {
    fontSize: 9,
    fontWeight: '800',
    color: '#0369A1',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeActive: { color: '#15803D', backgroundColor: '#DCFCE7' },
  badgeBlocked: { color: '#B91C1C', backgroundColor: '#FEE2E2' },
  meta: { fontSize: 11, color: premium.textMuted, marginTop: 4 },
  cardActions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  roleLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', marginTop: 8, marginBottom: 4 },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  actionBtn: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  actionBtnText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: SCREEN_PADDING,
    paddingBottom: 28,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: premium.text },
  modalSub: { fontSize: 12, color: premium.textMuted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: premium.text,
  },
  formAsmRow: { maxHeight: 44 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
  modalCancel: { paddingHorizontal: 14, paddingVertical: 10 },
  modalCancelText: { fontWeight: '700', color: '#64748B' },
  modalSave: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalSaveText: { color: '#fff', fontWeight: '800' },
});