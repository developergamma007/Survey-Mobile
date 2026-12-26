import { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Share,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { ADMIN_WEB_URL, API_URL } from '../../constants/config';
import { SCREEN_PADDING } from '../../constants/layout';
import { premium } from '../../constants/premiumTheme';
import {
  parseQuestionConfig,
  serializeQuestionConfig,
  sortQuestionsByGivenOrder,
  questionHasChoice,
  questionHasText,
  questionChoiceOptions,
  questionTextFields,
} from '../../helpers/surveyText';
import type { SurveyorProfile } from '../../helpers/surveyorSession';
import { filterAssembliesForAdmin, filterWardsForAdmin } from '../../helpers/adminAssemblyScope';
import * as SecureStore from 'expo-secure-store';

interface Ward {
  id: number;
  ward_name_en: string;
  assembly_no?: number | null;
  is_active?: boolean;
  form_link_enabled?: boolean;
}

interface AssemblyRow {
  assembly_no: number;
  assembly_name_en: string | null;
  is_active?: boolean;
}

interface Question {
  text: string;
  useChoice: boolean;
  useText: boolean;
  options: string[];
  fieldLabels: string[];
}

export default function SurveyFlowPanel({ adminProfile }: { adminProfile?: SurveyorProfile | null }) {
  const [wards, setWards] = useState<Ward[]>([]);
  const [assemblies, setAssemblies] = useState<AssemblyRow[]>([]);
  const [selectedAssemblyNo, setSelectedAssemblyNo] = useState<number | null>(null);
  const [boothImporting, setBoothImporting] = useState(false);
  const [selectedWard, setSelectedWard] = useState<Ward | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [newWardName, setNewWardName] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  useEffect(() => {
    fetchWards();
    fetchAssemblies();
  }, [showInactive]);

  const inactiveQuery = showInactive ? '?include_inactive=true' : '';

  const authHeaders = async () => {
    const token = await SecureStore.getItemAsync('token');
    if (!token) throw new Error('Not signed in');
    return { Authorization: `Bearer ${token}` };
  };

  const apiError = (e: unknown, fallback: string) =>
    axios.isAxiosError(e) ? String(e.response?.data?.detail || fallback) : fallback;

  const fetchAssemblies = async (includeInactive = showInactive) => {
    try {
      const res = await axios.get(`${API_URL}/api/assemblies${includeInactive ? '?include_inactive=true' : ''}`);
      if (Array.isArray(res.data)) setAssemblies(filterAssembliesForAdmin(res.data, adminProfile));
    } catch {
      setAssemblies([]);
    }
  };

  const deleteSelectedAssembly = () => {
    if (selectedAssemblyNo == null) {
      Alert.alert('Delete assembly', 'Select an assembly first.');
      return;
    }
    const assembly = assemblies.find((row) => row.assembly_no === selectedAssemblyNo);
    const label = assembly?.assembly_name_en?.trim() || `Assembly ${selectedAssemblyNo}`;
    Alert.alert(
      'Delete assembly',
      `Delete "${label}" (${selectedAssemblyNo})? Its wards, booths, and questions will be removed. Linked survey responses will move to Unassigned.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Re-confirm delete',
              `This permanently deletes assembly ${selectedAssemblyNo}. Tap Delete again to confirm.`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      const token = await SecureStore.getItemAsync('token');
                      if (!token) throw new Error('Not signed in');
                      await axios.delete(`${API_URL}/api/assemblies/${selectedAssemblyNo}`, {
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      setSelectedAssemblyNo(null);
                      await fetchAssemblies();
                      await fetchWards();
                      Alert.alert('Delete assembly', 'Assembly deleted.');
                    } catch (e: unknown) {
                      const message = axios.isAxiosError(e)
                        ? String(e.response?.data?.detail || 'Could not delete assembly')
                        : 'Could not delete assembly';
                      Alert.alert('Delete assembly', message);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  const deleteSelectedAssemblyAudio = () => {
    if (selectedAssemblyNo == null) {
      Alert.alert('Delete audio', 'Select an assembly first.');
      return;
    }
    const assembly = assemblies.find((row) => row.assembly_no === selectedAssemblyNo);
    const label = assembly?.assembly_name_en?.trim() || `Assembly ${selectedAssemblyNo}`;
    Alert.alert(
      'Delete audio',
      `Delete survey audio for "${label}"? Answers stay. Do this after the report is submitted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Re-confirm',
              `This removes audio for assembly ${selectedAssemblyNo}. Tap Delete again to confirm.`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      const token = await SecureStore.getItemAsync('token');
                      if (!token) throw new Error('Not signed in');
                      const preview = await axios.get(
                        `${API_URL}/api/assemblies/${selectedAssemblyNo}/audio-delete-preview`,
                        { headers: { Authorization: `Bearer ${token}` } },
                      );
                      const count = Number(preview.data?.audio_count || 0);
                      if (count === 0) {
                        Alert.alert('Delete audio', 'No survey audio left for this assembly.');
                        return;
                      }
                      const res = await axios.delete(`${API_URL}/api/assemblies/${selectedAssemblyNo}/audio`, {
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      Alert.alert(
                        'Delete audio',
                        `Deleted audio for ${res.data?.audio_deleted ?? count} survey(s). Answers were kept.`,
                      );
                    } catch (e: unknown) {
                      const message = axios.isAxiosError(e)
                        ? String(e.response?.data?.detail || 'Could not delete audio')
                        : 'Could not delete audio';
                      Alert.alert('Delete audio', message);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  const fetchWards = async (includeInactive = showInactive) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/api/wards${includeInactive ? '?include_inactive=true' : ''}`);
      if (Array.isArray(res.data)) setWards(res.data);
    } catch {
      Alert.alert('Error', 'Failed to fetch wards');
    } finally {
      setLoading(false);
    }
  };

  const selectedAssembly = assemblies.find((row) => row.assembly_no === selectedAssemblyNo) ?? null;

  const deactivateSelectedAssembly = () => {
    if (selectedAssemblyNo == null) {
      Alert.alert('Deactivate assembly', 'Select an assembly first.');
      return;
    }
    const label = selectedAssembly?.assembly_name_en?.trim() || `Assembly ${selectedAssemblyNo}`;
    Alert.alert('Deactivate assembly', `Deactivate "${label}"? Its wards will also be deactivated.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Deactivate',
        style: 'destructive',
        onPress: async () => {
          try {
            await axios.patch(`${API_URL}/api/assemblies/${selectedAssemblyNo}/deactivate`, null, {
              headers: await authHeaders(),
            });
            setShowInactive(true);
            setSelectedWard(null);
            await fetchAssemblies(true);
            await fetchWards(true);
            Alert.alert('Deactivate assembly', 'Assembly deactivated.');
          } catch (e: unknown) {
            Alert.alert('Deactivate assembly', apiError(e, 'Could not deactivate assembly'));
          }
        },
      },
    ]);
  };

  const reactivateSelectedAssembly = () => {
    if (selectedAssemblyNo == null) {
      Alert.alert('Re-activate assembly', 'Select an assembly first.');
      return;
    }
    Alert.alert('Re-activate assembly', `Re-activate assembly ${selectedAssemblyNo}? Its wards and booths will be active again.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Re-activate',
        onPress: async () => {
          try {
            await axios.patch(`${API_URL}/api/assemblies/${selectedAssemblyNo}/activate`, null, {
              headers: await authHeaders(),
            });
            await fetchAssemblies();
            await fetchWards();
            Alert.alert('Re-activate assembly', 'Assembly re-activated.');
          } catch (e: unknown) {
            Alert.alert('Re-activate assembly', apiError(e, 'Could not re-activate assembly'));
          }
        },
      },
    ]);
  };

  const deactivateSelectedWard = () => {
    if (!selectedWard) return;
    Alert.alert('Deactivate ward', `Deactivate "${selectedWard.ward_name_en}"? New surveys for this ward will be blocked.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Deactivate',
        style: 'destructive',
        onPress: async () => {
          try {
            await axios.patch(`${API_URL}/api/wards/${selectedWard.id}/deactivate`, null, {
              headers: await authHeaders(),
            });
            setShowInactive(true);
            setSelectedWard({ ...selectedWard, is_active: false });
            await fetchWards(true);
            Alert.alert('Deactivate ward', 'Ward deactivated.');
          } catch (e: unknown) {
            Alert.alert('Deactivate ward', apiError(e, 'Could not deactivate ward'));
          }
        },
      },
    ]);
  };

  const reactivateSelectedWard = () => {
    if (!selectedWard) return;
    Alert.alert('Re-activate ward', `Re-activate "${selectedWard.ward_name_en}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Re-activate',
        onPress: async () => {
          try {
            await axios.patch(`${API_URL}/api/wards/${selectedWard.id}/activate`, null, {
              headers: await authHeaders(),
            });
            setSelectedWard({ ...selectedWard, is_active: true });
            await fetchAssemblies();
            await fetchWards();
            Alert.alert('Re-activate ward', 'Ward re-activated.');
          } catch (e: unknown) {
            Alert.alert('Re-activate ward', apiError(e, 'Could not re-activate ward'));
          }
        },
      },
    ]);
  };

  const setWardFormLink = (ward: Ward, enabled: boolean) => {
    Alert.alert(
      enabled ? 'Enable form link' : 'Disable form link',
      `${enabled ? 'Enable' : 'Disable'} the survey form link for "${ward.ward_name_en}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: enabled ? 'Enable' : 'Disable',
          style: enabled ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await axios.patch(
                `${API_URL}/api/wards/${ward.id}/form-link`,
                { enabled },
                { headers: await authHeaders() },
              );
              if (selectedWard?.id === ward.id) setSelectedWard({ ...ward, form_link_enabled: enabled });
              await fetchWards();
            } catch (e: unknown) {
              Alert.alert('Form link', apiError(e, 'Could not update form link'));
            }
          },
        },
      ],
    );
  };

  const copyWardLink = async (wardName: string) => {
    const url = `${ADMIN_WEB_URL}/w/${encodeURIComponent(wardName)}`;
    try {
      await Share.share({ message: url });
    } catch {
      Alert.alert('Copy Link', url);
    }
  };

  const fetchQuestions = async (wardName: string) => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/api/wards/${encodeURIComponent(wardName)}/questions`);
      if (Array.isArray(res.data)) {
        setQuestions(
          sortQuestionsByGivenOrder(res.data as Array<{ id?: number; sort_order?: number | null; text: string; options?: string }>).map((q) => {
            const config = parseQuestionConfig(q.options);
            const useChoice = questionHasChoice(config);
            const useText = questionHasText(config);
            return {
              text: q.text,
              useChoice,
              useText,
              options: useChoice ? (questionChoiceOptions(config).length ? questionChoiceOptions(config) : ['']) : [],
              fieldLabels: useText ? questionTextFields(config) : [],
            };
          })
        );
      } else {
        setQuestions([]);
      }
    } catch {
      Alert.alert('Error', 'Failed to fetch questions');
    } finally {
      setLoading(false);
    }
  };

  const createWard = async () => {
    if (!newWardName.trim()) return;
    try {
      await axios.post(`${API_URL}/api/wards`, { ward_name_en: newWardName.trim() });
      setNewWardName('');
      fetchWards();
      Alert.alert('Success', 'Ward created successfully');
    } catch {
      Alert.alert('Error', 'Failed to create ward');
    }
  };

  const scopedWards = filterWardsForAdmin(wards, adminProfile).filter((ward) => {
    if (selectedAssemblyNo != null && ward.assembly_no !== selectedAssemblyNo) return false;
    if (!showInactive && ward.is_active === false) return false;
    return true;
  });

  const importBoothsExcel = async () => {
    if (!selectedWard) return;
    try {
      const DocumentPicker = await import('expo-document-picker');
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
        ],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      setBoothImporting(true);
      const token = await SecureStore.getItemAsync('token');
      if (!token) throw new Error('Not signed in');
      const FormDataCtor = (global as typeof globalThis & { FormData: typeof FormData }).FormData;
      const form = new FormDataCtor();
      form.append('file', {
        uri: picked.assets[0].uri,
        name: picked.assets[0].name || 'booths.xlsx',
        type: picked.assets[0].mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      } as unknown as Blob);
      await axios.post(
        `${API_URL}/api/wards/${selectedWard.id}/booths/import?mode=replace`,
        form,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'multipart/form-data',
          },
        },
      );
      Alert.alert('Booth import', 'Booths imported successfully.');
    } catch (e: unknown) {
      const message = axios.isAxiosError(e)
        ? String(e.response?.data?.detail || 'Import failed')
        : 'Import failed';
      Alert.alert('Booth import', message);
    } finally {
      setBoothImporting(false);
    }
  };

  const saveQuestions = async () => {
    if (!selectedWard) return;
    setSaving(true);
    try {
      await axios.post(
        `${API_URL}/api/wards/${encodeURIComponent(selectedWard.ward_name_en)}/questions`,
        questions.map((question) => ({
          text: question.text,
          options: serializeQuestionConfig(
            question.useChoice,
            question.useText,
            question.options,
            question.fieldLabels,
          ),
        }))
      );
      Alert.alert('Success', 'Questions saved successfully');
      fetchQuestions(selectedWard.ward_name_en);
    } catch {
      Alert.alert('Error', 'Failed to save questions');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !selectedWard && wards.length === 0) {
    return (
      <View style={styles.contentLoader}>
        <ActivityIndicator size="large" color={premium.login.emeraldDark} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {!selectedWard ? (
          <>
            <View style={styles.addCard}>
              <Text style={styles.sectionTitle}>Add New Ward Inside Selected Assembly</Text>
              <TextInput
                style={styles.input}
                placeholder="Ward Name (e.g. KR Puram)"
                placeholderTextColor={premium.textLight}
                value={newWardName}
                onChangeText={setNewWardName}
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={createWard}>
                <Text style={styles.primaryBtnText}>Create Ward</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inactiveRow}>
              <Text style={styles.boothHint}>Show inactive assemblies & wards</Text>
              <Switch value={showInactive} onValueChange={setShowInactive} />
            </View>
            <Text style={styles.sectionTitle}>Delete assembly</Text>
            <Text style={styles.boothHint}>Select one assembly, then confirm twice before it is removed.</Text>
            {assemblies
              .filter((assembly) => showInactive || assembly.is_active !== false)
              .map((assembly) => {
              const active = selectedAssemblyNo === assembly.assembly_no;
              return (
                <TouchableOpacity
                  key={assembly.assembly_no}
                  style={[styles.wardCard, active && styles.assemblyCardActive]}
                  onPress={() => setSelectedAssemblyNo(assembly.assembly_no)}
                >
                  <Text style={styles.wardName}>
                    {assembly.assembly_name_en || `Assembly ${assembly.assembly_no}`} ({assembly.assembly_no})
                    {assembly.is_active === false ? ' · inactive' : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {selectedAssembly?.is_active === false ? (
              <TouchableOpacity style={styles.reactivateBtn} onPress={reactivateSelectedAssembly}>
                <Text style={styles.reactivateBtnText}>
                  {selectedAssemblyNo != null ? `Re-activate assembly ${selectedAssemblyNo}` : 'Re-activate assembly'}
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.deactivateBtn} onPress={deactivateSelectedAssembly}>
                <Text style={styles.deactivateBtnText}>
                  {selectedAssemblyNo != null ? `Deactivate assembly ${selectedAssemblyNo}` : 'Deactivate assembly'}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.deleteAssemblyBtn} onPress={deleteSelectedAssembly}>
              <Text style={styles.deleteAssemblyBtnText}>
                {selectedAssemblyNo != null ? `Delete assembly ${selectedAssemblyNo}` : 'Delete assembly'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.deleteAudioBtn} onPress={deleteSelectedAssemblyAudio}>
              <Text style={styles.deleteAudioBtnText}>
                {selectedAssemblyNo != null
                  ? `Delete audio for assembly ${selectedAssemblyNo}`
                  : 'Delete audio for assembly'}
              </Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>Select Ward to Manage Questions</Text>
            {scopedWards.map((ward) => (
              <TouchableOpacity
                key={ward.id}
                style={styles.wardCard}
                onPress={() => {
                  setSelectedWard(ward);
                  fetchQuestions(ward.ward_name_en);
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.wardName}>
                    {ward.ward_name_en}
                    {ward.is_active === false ? ' · inactive' : ''}
                    {ward.form_link_enabled === false ? ' · link off' : ''}
                  </Text>
                  <View style={styles.linkRow}>
                    <TouchableOpacity onPress={() => void copyWardLink(ward.ward_name_en)}>
                      <Text style={styles.linkAction}>Copy Link</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setWardFormLink(ward, ward.form_link_enabled === false)}>
                      <Text style={styles.linkAction}>
                        {ward.form_link_enabled === false ? 'Enable link' : 'Disable link'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={20} color={premium.textLight} />
              </TouchableOpacity>
            ))}
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.backBtn} onPress={() => setSelectedWard(null)}>
              <Ionicons name="arrow-back" size={20} color="#007AFF" />
              <Text style={styles.backBtnText}>Back to Wards</Text>
            </TouchableOpacity>
            <Text style={styles.wardHighlight}>{selectedWard.ward_name_en}</Text>

            <View style={styles.boothCard}>
              <Text style={styles.sectionTitle}>Import booths (Excel)</Text>
              <Text style={styles.boothHint}>Column A: PART NO, column B: BOOTH_NAME (.xlsx)</Text>
              <TouchableOpacity
                style={[styles.primaryBtn, boothImporting && styles.saveBtnDisabled]}
                onPress={() => void importBoothsExcel()}
                disabled={boothImporting}
              >
                {boothImporting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Choose Excel file</Text>
                )}
              </TouchableOpacity>
              {selectedWard.is_active === false ? (
                <TouchableOpacity style={styles.reactivateBtn} onPress={reactivateSelectedWard}>
                  <Text style={styles.reactivateBtnText}>Re-activate ward</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.deactivateBtn} onPress={deactivateSelectedWard}>
                  <Text style={styles.deactivateBtnText}>Deactivate ward</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.deleteAudioBtn}
                onPress={() => setWardFormLink(selectedWard, selectedWard.form_link_enabled === false)}
              >
                <Text style={styles.deleteAudioBtnText}>
                  {selectedWard.form_link_enabled === false ? 'Enable form link' : 'Disable form link'}
                </Text>
              </TouchableOpacity>
            </View>

            {questions.map((q, qIndex) => (
              <View key={qIndex} style={styles.questionCard}>
                <View style={styles.qHeader}>
                  <Text style={styles.qLabel}>Question {qIndex + 1}</Text>
                  <TouchableOpacity onPress={() => setQuestions(questions.filter((_, i) => i !== qIndex))}>
                    <Ionicons name="trash-outline" size={20} color="#FF3B30" />
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={styles.qInput}
                  value={q.text}
                  onChangeText={(text) => {
                    const next = [...questions];
                    next[qIndex] = { ...next[qIndex], text };
                    setQuestions(next);
                  }}
                  placeholder="Type your question here..."
                  placeholderTextColor={premium.textLight}
                  multiline
                />
                <View style={styles.typeRow}>
                  <TouchableOpacity
                    style={[styles.typePill, q.useChoice && styles.typePillActive]}
                    onPress={() => {
                      const nextChoice = !q.useChoice;
                      if (!nextChoice && !q.useText) return;
                      const next = [...questions];
                      next[qIndex] = {
                        ...q,
                        useChoice: nextChoice,
                        options: nextChoice ? (q.options.length ? q.options : ['']) : q.options,
                      };
                      setQuestions(next);
                    }}
                  >
                    <Text style={[styles.typePillText, q.useChoice && styles.typePillTextActive]}>Multiple Choice</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.typePill, q.useText && styles.typePillActive]}
                    onPress={() => {
                      const nextText = !q.useText;
                      if (!q.useChoice && !nextText) return;
                      const next = [...questions];
                      next[qIndex] = { ...q, useText: nextText };
                      setQuestions(next);
                    }}
                  >
                    <Text style={[styles.typePillText, q.useText && styles.typePillTextActive]}>Input Fields</Text>
                  </TouchableOpacity>
                </View>
                {q.useText ? (
                  <>
                    <Text style={styles.optionsLabel}>Field labels (leave empty for a single input)</Text>
                    {q.fieldLabels.map((label, fIndex) => (
                      <View key={fIndex} style={styles.optionRow}>
                        <TextInput
                          style={styles.optionInput}
                          value={label}
                          onChangeText={(text) => {
                            const next = [...questions];
                            const labels = [...next[qIndex].fieldLabels];
                            labels[fIndex] = text;
                            next[qIndex] = { ...next[qIndex], fieldLabels: labels };
                            setQuestions(next);
                          }}
                          placeholder={`Field ${fIndex + 1}`}
                          placeholderTextColor={premium.textLight}
                        />
                        <TouchableOpacity
                          onPress={() => {
                            const next = [...questions];
                            next[qIndex] = {
                              ...next[qIndex],
                              fieldLabels: next[qIndex].fieldLabels.filter((_, i) => i !== fIndex),
                            };
                            setQuestions(next);
                          }}
                        >
                          <Ionicons name="close-circle" size={20} color="#D1D1D6" />
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={() => {
                        const next = [...questions];
                        next[qIndex] = { ...next[qIndex], fieldLabels: [...next[qIndex].fieldLabels, ''] };
                        setQuestions(next);
                      }}
                    >
                      <Ionicons name="add" size={18} color="#007AFF" />
                      <Text style={styles.linkBtnText}>Add Field</Text>
                    </TouchableOpacity>
                  </>
                ) : null}
                {q.useChoice ? (
                  <>
                    <Text style={styles.optionsLabel}>Options</Text>
                    {q.options.map((opt, oIndex) => (
                      <View key={oIndex} style={styles.optionRow}>
                        <TextInput
                          style={styles.optionInput}
                          value={opt}
                          onChangeText={(text) => {
                            const next = [...questions];
                            const options = [...next[qIndex].options];
                            options[oIndex] = text;
                            next[qIndex] = { ...next[qIndex], options };
                            setQuestions(next);
                          }}
                          placeholder={`Option ${oIndex + 1}`}
                          placeholderTextColor={premium.textLight}
                        />
                        <TouchableOpacity
                          onPress={() => {
                            const next = [...questions];
                            next[qIndex] = {
                              ...next[qIndex],
                              options: next[qIndex].options.filter((_, i) => i !== oIndex),
                            };
                            setQuestions(next);
                          }}
                        >
                          <Ionicons name="close-circle" size={20} color="#D1D1D6" />
                        </TouchableOpacity>
                      </View>
                    ))}
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={() => {
                        const next = [...questions];
                        next[qIndex] = { ...next[qIndex], options: [...next[qIndex].options, ''] };
                        setQuestions(next);
                      }}
                    >
                      <Ionicons name="add" size={18} color="#007AFF" />
                      <Text style={styles.linkBtnText}>Add Option</Text>
                    </TouchableOpacity>
                  </>
                ) : null}
              </View>
            ))}

            <TouchableOpacity
              style={styles.dashedBtn}
              onPress={() => setQuestions([...questions, { text: '', useChoice: true, useText: false, options: [''], fieldLabels: [] }])}
            >
              <Ionicons name="add-circle-outline" size={22} color={premium.textLight} />
              <Text style={styles.dashedBtnText}>Add New Question</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={saveQuestions}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  contentLoader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { paddingHorizontal: SCREEN_PADDING, paddingBottom: 32 },
  addCard: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 14,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: premium.text, marginBottom: 10 },
  boothCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 16,
  },
  boothHint: { fontSize: 12, color: premium.textMuted, marginBottom: 10, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: premium.border,
    borderRadius: premium.radius.sm,
    padding: 12,
    marginBottom: 10,
    backgroundColor: '#F8FAFC',
    fontSize: 15,
    color: premium.text,
  },
  primaryBtn: {
    backgroundColor: '#1e293b',
    padding: 12,
    borderRadius: premium.radius.sm,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800' },
  wardCard: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  wardName: { fontSize: 16, fontWeight: '700', color: premium.text, flex: 1 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  backBtnText: { color: '#007AFF', fontSize: 15, fontWeight: '600' },
  wardHighlight: { fontSize: 22, fontWeight: '900', color: '#007AFF', marginBottom: 16 },
  questionCard: {
    backgroundColor: premium.bgCard,
    borderRadius: premium.radius.md,
    borderWidth: 1,
    borderColor: premium.border,
    padding: 14,
    marginBottom: 12,
  },
  qHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  qLabel: { fontSize: 11, fontWeight: '800', color: premium.textLight, textTransform: 'uppercase' },
  qInput: { fontSize: 16, fontWeight: '700', color: premium.text, marginBottom: 12, padding: 0 },
  optionsLabel: { fontSize: 11, fontWeight: '800', color: premium.textLight, marginBottom: 8, marginTop: 8, textTransform: 'uppercase' },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  typePill: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  typePillActive: { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' },
  typePillText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  typePillTextActive: { color: '#4338CA' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  optionInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: premium.border,
    borderRadius: premium.radius.sm,
    padding: 10,
    fontSize: 14,
    color: premium.text,
  },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  linkBtnText: { color: '#007AFF', fontWeight: '700' },
  dashedBtn: {
    borderWidth: 2,
    borderColor: '#D1D1D6',
    borderStyle: 'dashed',
    borderRadius: premium.radius.md,
    padding: 20,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 16,
  },
  dashedBtnText: { color: premium.textLight, fontWeight: '700' },
  saveBtn: {
    backgroundColor: '#007AFF',
    padding: 14,
    borderRadius: premium.radius.md,
    alignItems: 'center',
    marginBottom: 8,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  assemblyCardActive: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  deleteAssemblyBtn: {
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: premium.radius.md,
    padding: 12,
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: '#FEF2F2',
  },
  deleteAssemblyBtnText: { color: '#B91C1C', fontWeight: '800', fontSize: 13 },
  deleteAudioBtn: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: premium.radius.md,
    padding: 12,
    alignItems: 'center',
    marginBottom: 16,
    backgroundColor: '#F8FAFC',
  },
  deleteAudioBtnText: { color: '#334155', fontWeight: '800', fontSize: 13 },
  deactivateBtn: {
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: premium.radius.md,
    padding: 12,
    alignItems: 'center',
    marginBottom: 12,
    backgroundColor: '#FFFBEB',
  },
  deactivateBtnText: { color: '#92400E', fontWeight: '800', fontSize: 13 },
  reactivateBtn: {
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: premium.radius.md,
    padding: 12,
    alignItems: 'center',
    marginBottom: 12,
    backgroundColor: '#ECFDF5',
  },
  reactivateBtnText: { color: '#047857', fontWeight: '800', fontSize: 13 },
  inactiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  linkRow: { flexDirection: 'row', gap: 12, marginTop: 4 },
  linkAction: { color: '#4338CA', fontWeight: '800', fontSize: 11 },
});
