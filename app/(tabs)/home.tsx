import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { surveyTheme, cardShadow, sectionShadow, boxShadow } from '../../constants/surveyTheme';
import { useAudioRecorder, AudioModule, setAudioModeAsync, useAudioRecorderState } from 'expo-audio';
import { SURVEY_FIELD_RECORDING_OPTIONS } from '../../helpers/surveyRecordingOptions';
import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';
import { API_URL } from '../../constants/config';
import { resolveCurrentLocation } from '../../helpers/location';
import { RadioButtonGroup } from '../../components/RadioButton';
import CustomDropdown from '../../components/CustomDropdown';
import { digitsOnly, validateMobileOptional, resolveOthersValue, isOthersSelection } from '../../helpers/validation';
import {
    fetchFieldConfig,
    uploadSurveyAudio,
    DEFAULT_FIELD_CONFIG,
    mergeFieldConfig,
    type SurveyFieldConfig,
} from '../../helpers/surveyApi';
import { fetchSurveyBootstrap } from '../../helpers/surveyBootstrapApi';
import { buildStructuredDynamicAnswers } from '../../helpers/surveyFieldKeys';
import { buildVoterFormPatch, buildVoterSubtitle, pickVoterValue, type VoterSuggestion } from '../../helpers/voterSearch';
import * as Linking from 'expo-linking';
import {
    parseWardFromUrl,
    resolveInitialWardName,
    validateSurveyorWardScope,
    validateSurveyorBoothScope,
} from '../../helpers/wardContext';
import { boothToDropdownOption, normalizeBoothNo } from '../../helpers/boothDisplay';
import { surveyorDefaults, type SurveyorProfile } from '../../helpers/surveyorSession';
import {
    loadSurveyorFieldScope,
    saveSurveyorFieldScope,
    type SurveyorFieldScope,
} from '../../helpers/surveyorScope';
import SurveyorScopePicker from '../../components/SurveyorScopePicker';
import PulseSyncLoginScreen from '../../components/PulseSyncLoginScreen';
import { MAX_SURVEY_AUDIO_MS } from '../../helpers/audioLimits';
import {
    parseQuestionConfig,
    questionAnswerKey,
    readTextAnswerMap,
    splitQuestionText,
    writeTextAnswer,
    sortQuestionsByGivenOrder,
    questionHasChoice,
    questionHasText,
    questionChoiceOptions,
    questionTextFields,
    readMixedChoice,
    writeMixedAnswer,
} from '../../helpers/surveyText';
import {
    enqueueOfflineSubmission,
    isLikelyOfflineError,
    persistSurveyRecording,
    processOfflineQueue,
    recordSyncedSubmission,
    releasePersistedSurveyRecording,
} from '../../helpers/offlineQueue';
import {
    cacheAssemblies,
    cacheBooths,
    cacheEntryProgress,
    cacheFieldConfig,
    cacheQuestions,
    cacheWards,
    loadCachedAssemblies,
    loadCachedBooths,
    loadCachedEntryProgress,
    loadCachedQuestions,
    loadCachedWards,
} from '../../helpers/surveyScopeCache';

const INCOME_OPTIONS = [
    { id: 'Below 10,000', label: 'Below ₹10,000' },
    { id: '10,000 - 20,000', label: '₹10,000 - ₹20,000' },
    { id: '20,000 - 50,000', label: '₹20,000 - ₹50,000' },
    { id: '50,000 - 1,00,000', label: '₹50,000 - ₹1,00,000' },
    { id: 'Above 1,00,000', label: 'Above ₹1,00,000' },
];

interface Ward {
    id: number;
    ward_name_en: string;
    ward_name_local: string;
    assembly_no?: number | null;
}

interface DynamicQuestion {
    id: number;
    text: string;
    options: string;
    sort_order?: number | null;
}

interface Booth {
    id: number;
    booth_no: string;
    booth_add_en: string;
    booth_add_local?: string | null;
    ward_id: number;
}

type EntrySummaryRow = {
    sno: number;
    booth_no: string;
    booth_name: string;
    entries: number;
    last_entry_at?: string | null;
};

function sortEntrySummaryRows(rows: EntrySummaryRow[]): EntrySummaryRow[] {
    return [...rows]
        .sort((a, b) => String(b.last_entry_at || '').localeCompare(String(a.last_entry_at || '')))
        .map((row, index) => ({ ...row, sno: index + 1 }));
}

const OTHER_FIELDS = {
    interviewerCaste: 'interviewerCasteOther',
    interviewerCommunity: 'interviewerCommunityOther',
    interviewerEducation: 'interviewerEducationOther',
    interviewerGender: 'interviewerGenderOther',
} as const;

function SurveyCardShell({
    children,
    displayName,
    onSignOut,
    onOpenLogs,
    onRefresh,
}: {
    children: ReactNode;
    displayName?: string;
    onSignOut?: () => void;
    onOpenLogs?: () => void;
    onRefresh?: () => void;
}) {
    const initial = (displayName || '?').charAt(0).toUpperCase();
    return (
        <SafeAreaView style={styles.page} edges={['top']}>
            <View style={styles.cardShadow}>
                <View style={styles.card}>
                    <View style={styles.header}>
                        <View style={styles.headerBrand}>
                            <Text style={styles.headerTitle}>
                                PulseSync <Text style={styles.headerAccent}>Intelligence</Text>
                            </Text>
                            <Text style={styles.headerTagline}>Real-time Field Survey Portal</Text>
                        </View>
                        {displayName ? (
                            <View style={styles.headerUser}>
                                <View style={{ alignItems: 'flex-end' }}>
                                    <Text style={styles.headerHello}>Hello, {displayName}</Text>
                                    <View style={styles.headerActions}>
                                        {onRefresh ? (
                                            <TouchableOpacity onPress={onRefresh}>
                                                <Text style={styles.headerLink}>Refresh</Text>
                                            </TouchableOpacity>
                                        ) : null}
                                        {onOpenLogs ? (
                                            <TouchableOpacity onPress={onOpenLogs}>
                                                <Text style={styles.headerLink}>Logs</Text>
                                            </TouchableOpacity>
                                        ) : null}
                                        {onSignOut ? (
                                            <TouchableOpacity onPress={onSignOut}>
                                                <Text style={styles.headerLink}>Sign Out</Text>
                                            </TouchableOpacity>
                                        ) : null}
                                    </View>
                                </View>
                                <View style={styles.headerAvatar}>
                                    <Text style={styles.headerAvatarText}>{initial}</Text>
                                </View>
                            </View>
                        ) : null}
                    </View>
                    {children}
                </View>
            </View>
        </SafeAreaView>
    );
}

export default function Home() {
    const { isAdminAuthenticated, isSurveyorLoggedIn, isAuthLoading, profile, refreshAdminAuth } = useAdminAuth();

    if (isAuthLoading) {
        return (
            <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color="#059669" />
            </View>
        );
    }

    if (isAdminAuthenticated) {
        return <Redirect href="/(tabs)/profile" />;
    }

    if (!isSurveyorLoggedIn) {
        return (
            <View style={{ flex: 1 }}>
                <PulseSyncLoginScreen onLoggedIn={refreshAdminAuth} initialMode="surveyor" />
            </View>
        );
    }

    return <SurveyFormScreen profile={profile} />;
}

function SurveyFormScreen({ profile }: { profile: SurveyorProfile | null }) {
    const router = useRouter();
    const { clearAuth, refreshAdminAuth } = useAdminAuth();
    const [form, setForm] = useState({
        assembly: '',
        assemblyNo: 0,
        gbaWard: '',
        pollingStationName: '',
        pollingStationNumber: '',
        surveyorName: '',
        surveyorMobile: '',
        interviewerName: '',
        interviewerAge: '',
        interviewerGender: '',
        interviewerGenderOther: '',
        interviewerCaste: '',
        interviewerCasteOther: '',
        interviewerCommunity: '',
        interviewerCommunityOther: '',
        interviewerMobile: '',
        interviewerEducation: '',
        interviewerEducationOther: '',
        interviewerWork: '',
        interviewerHouseholdIncome: '',
        interviewerCurrentAddress: '',
        voterOfConstituency: '',
        q1: '',
        q2: '',
        q3: '',
        q4: '',
        candidatePriority1: '',
        candidatePriority2: '',
        candidatePriority3: '',
        gbaWardId: 0,
        pollingStationId: 0,
        dynamicAnswers: {} as Record<string, string>,
    });
    const [mySurveyEntryCount, setMySurveyEntryCount] = useState<number | null>(null);
    const [entrySummaryRows, setEntrySummaryRows] = useState<EntrySummaryRow[]>([]);

    const [fieldConfig, setFieldConfig] = useState<SurveyFieldConfig>(DEFAULT_FIELD_CONFIG);
    const [linkedWardName, setLinkedWardName] = useState('');
    const [wardLinkResolved, setWardLinkResolved] = useState(false);
    const [scopeLoading, setScopeLoading] = useState(true);
    const [wardResolveError, setWardResolveError] = useState<string | null>(null);
    const [wards, setWards] = useState<Ward[]>([]);
    const [assemblies, setAssemblies] = useState<Array<{ assembly_no: number; assembly_name_en: string | null }>>([]);
    const [booths, setBooths] = useState<Booth[]>([]);
    const [boothsLoading, setBoothsLoading] = useState(false);
    const [dynamicQuestions, setDynamicQuestions] = useState<DynamicQuestion[]>([]);
    const audioRecorder = useAudioRecorder(SURVEY_FIELD_RECORDING_OPTIONS);
    const recorderState = useAudioRecorderState(audioRecorder);
    const recordingLimitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const isSurveyStartedRef = useRef(false);
    const [location, setLocation] = useState<Location.LocationObject | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const submitAttemptRef = useRef(false);
    const [surveySubmitted, setSurveySubmitted] = useState(false);
    const [isSurveyStarted, setIsSurveyStarted] = useState(false);
    const [surveyStartedAt, setSurveyStartedAt] = useState<string | null>(null);
    const [clientSubmissionId, setClientSubmissionId] = useState<string | null>(null);
    const [isStarting, setIsStarting] = useState(false);
    const [selectedVoter, setSelectedVoter] = useState<VoterSuggestion | null>(null);
    const [voterSearchQuery, setVoterSearchQuery] = useState('');
    const [voterSuggestions, setVoterSuggestions] = useState<VoterSuggestion[]>([]);
    const [voterSearchLoading, setVoterSearchLoading] = useState(false);
    const [voterSearchAttempted, setVoterSearchAttempted] = useState(false);
    const [sessionScope, setSessionScope] = useState<SurveyorFieldScope | null>(null);
    const [sessionScopeReady, setSessionScopeReady] = useState(false);
    const [pendingScope, setPendingScope] = useState<SurveyorFieldScope | null>(null);

    const useManualBooth = fieldConfig.manualEntryWhenApiEmpty && booths.length === 0;

    const sf = fieldConfig.surveyorFields;
    const vf = fieldConfig.voterFields;
    const wardFieldEnabled = sf.ward ?? true;
    const showLockedWardScope =
        wardFieldEnabled ||
        Boolean(linkedWardName) ||
        form.gbaWardId > 0 ||
        Boolean(form.gbaWard.trim());
    const linkedScopeBooting = useMemo(
        () => Boolean(linkedWardName) && scopeLoading,
        [linkedWardName, scopeLoading],
    );
    const showVoterSearch = fieldConfig.enableVoterSearch && form.gbaWardId > 0;

    const scopeError = useMemo(() => {
        if (linkedScopeBooting) return null;
        return showLockedWardScope ? validateSurveyorWardScope(form, { wardFieldEnabled: showLockedWardScope }) : null;
    }, [form, showLockedWardScope, linkedScopeBooting]);

    const boothError = useMemo(
        () =>
            validateSurveyorBoothScope(form, {
                pollingStationEnabled: sf.pollingStation ?? true,
                boothsAvailable: booths.length,
                allowManualWhenNoBooths: useManualBooth,
                boothsLoading,
            }),
        [form.pollingStationId, form.pollingStationName, sf.pollingStation, booths.length, useManualBooth, boothsLoading],
    );

    const preStartBlockError = scopeError || wardResolveError;
    const submitBlockError = scopeError || boothError || wardResolveError;

    const assemblyOptions = useMemo(
        () =>
            assemblies
                .slice()
                .sort((a, b) => a.assembly_no - b.assembly_no)
                .map((a) => ({
                    id: a.assembly_no,
                    label: a.assembly_name_en?.trim() || `Assembly ${a.assembly_no}`,
                })),
        [assemblies],
    );

    const wardsInAssembly = useMemo(() => {
        if (!form.assemblyNo) return [];
        return wards.filter((w) => w.assembly_no === form.assemblyNo);
    }, [wards, form.assemblyNo]);

    const onAssemblyChange = useCallback(
        (val: string | number) => {
            const assemblyNo = Number(val);
            const assemblyRow = assemblies.find((item) => item.assembly_no === assemblyNo);
            const assemblyName =
                assemblyRow?.assembly_name_en?.trim() || (assemblyNo ? `Assembly ${assemblyNo}` : '');
            setForm((prev) => ({
                ...prev,
                assemblyNo,
                assembly: assemblyName,
                gbaWard: '',
                gbaWardId: 0,
                pollingStationName: '',
                pollingStationId: 0,
                pollingStationNumber: '',
                dynamicAnswers: {},
            }));
            setSelectedVoter(null);
            setVoterSearchQuery('');
            setVoterSuggestions([]);
            setVoterSearchAttempted(false);
        },
        [assemblies],
    );

    const selectWardById = useCallback(
        (val: string | number) => {
            const ward = wardsInAssembly.find((w) => w.id === Number(val));
            if (!ward) return;
            const assemblyRow = assemblies.find((item) => item.assembly_no === ward.assembly_no);
            const assemblyName =
                assemblyRow?.assembly_name_en?.trim() ||
                (ward.assembly_no ? `Assembly ${ward.assembly_no}` : '');
            setForm((prev) => ({
                ...prev,
                gbaWard: ward.ward_name_en,
                gbaWardId: ward.id,
                assembly: assemblyName,
                assemblyNo: ward.assembly_no ?? prev.assemblyNo,
                pollingStationName: '',
                pollingStationId: 0,
                pollingStationNumber: '',
                dynamicAnswers: {},
            }));
            setSelectedVoter(null);
            setVoterSearchQuery('');
            setVoterSuggestions([]);
            setVoterSearchAttempted(false);
        },
        [wardsInAssembly, assemblies],
    );

    useEffect(() => {
        const defaults = surveyorDefaults(profile);
        if (!defaults.surveyorName && !defaults.surveyorMobile) return;
        setForm((prev) => ({
            ...prev,
            surveyorName: prev.surveyorName.trim() || defaults.surveyorName,
            surveyorMobile: prev.surveyorMobile.trim() || defaults.surveyorMobile,
        }));
    }, [profile]);

    useEffect(() => {
        let cancelled = false;
        loadSurveyorFieldScope()
            .then((scope) => {
                if (!cancelled) setSessionScope(scope);
            })
            .finally(() => {
                if (!cancelled) setSessionScopeReady(true);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (!sessionScope || linkedWardName) return;
        setForm((prev) => ({
            ...prev,
            assemblyNo: sessionScope.assemblyNo,
            assembly: sessionScope.assemblyName,
            gbaWard: sessionScope.wardName,
            gbaWardId: sessionScope.wardId,
        }));
    }, [sessionScope, linkedWardName]);

    useEffect(() => {
        const query = voterSearchQuery.trim();
        if (!showVoterSearch || !query) {
            setVoterSuggestions([]);
            setVoterSearchAttempted(false);
            setVoterSearchLoading(false);
            return;
        }

        const timer = setTimeout(async () => {
            try {
                setVoterSearchLoading(true);
                const params = new URLSearchParams({ q: query });
                if (form.gbaWardId > 0) params.set('ward_id', String(form.gbaWardId));
                const res = await axios.get(`${API_URL}/api/voters/search?${params.toString()}`);
                setVoterSuggestions(Array.isArray(res.data) ? res.data : []);
                setVoterSearchAttempted(true);
            } catch {
                setVoterSuggestions([]);
                setVoterSearchAttempted(true);
            } finally {
                setVoterSearchLoading(false);
            }
        }, 150);

        return () => clearTimeout(timer);
    }, [voterSearchQuery, form.gbaWardId, showVoterSearch]);

    const selectVoter = (voter: VoterSuggestion) => {
        setSelectedVoter(voter);
        const patch = buildVoterFormPatch(voter);
        setForm(prev => ({
            ...prev,
            interviewerName: patch.interviewerName || prev.interviewerName,
            interviewerAge: patch.interviewerAge || prev.interviewerAge,
            interviewerGender: patch.interviewerGender || prev.interviewerGender,
            interviewerCaste: patch.interviewerCaste || prev.interviewerCaste,
            interviewerCommunity: patch.interviewerCommunity || prev.interviewerCommunity,
            interviewerMobile: patch.interviewerMobile || prev.interviewerMobile,
            interviewerEducation: patch.interviewerEducation || prev.interviewerEducation,
            interviewerWork: patch.interviewerWork || prev.interviewerWork,
            interviewerCurrentAddress: patch.interviewerCurrentAddress || prev.interviewerCurrentAddress,
        }));
        setVoterSearchQuery(String(voter.name_en ?? ''));
        setVoterSuggestions([]);
        setVoterSearchAttempted(false);
    };

    useEffect(() => {
        isSurveyStartedRef.current = isSurveyStarted;
    }, [isSurveyStarted]);

    useEffect(() => {
        (async () => {
            try {
                const loc = await resolveCurrentLocation();
                if (loc) setLocation(loc);
            } catch (err) {
                if (__DEV__) console.warn('Startup location:', err);
            }
        })();
        resolveInitialWardName().then((name) => {
            setLinkedWardName(name);
            setWardLinkResolved(true);
            if (!name) setScopeLoading(false);
        });
        const sub = Linking.addEventListener('url', ({ url }) => {
            const name = parseWardFromUrl(url);
            if (name) setLinkedWardName(name);
        });
        return () => sub.remove();
    }, []);

    useEffect(() => {
        if (!wardLinkResolved || linkedWardName) return;
        fetchAllWards();
        axios
            .get(`${API_URL}/api/assemblies`)
            .then(async (res) => {
                const next = Array.isArray(res.data) ? res.data : [];
                setAssemblies(next);
                await cacheAssemblies(next);
            })
            .catch(async () => setAssemblies(await loadCachedAssemblies()));
        fetchFieldConfig().then(setFieldConfig);
        void loadCachedEntryProgress().then((cached) => {
            if (cached.entryCount !== null) setMySurveyEntryCount(cached.entryCount);
            if (cached.rows.length) setEntrySummaryRows(cached.rows);
        });
    }, [wardLinkResolved, linkedWardName]);

    useEffect(() => {
        if (!linkedWardName) return;

        let cancelled = false;
        const loadScope = async () => {
            setScopeLoading(true);
            setWardResolveError(null);
            setBoothsLoading(true);
            try {
                const data = await fetchSurveyBootstrap(linkedWardName);
                if (cancelled) return;

                if (!data.ward?.ward_name_en) {
                    setWardResolveError(
                        `Could not match ward "${linkedWardName}". Use the survey link from Survey Flow → Copy Link.`,
                    );
                    setForm((prev) => ({
                        ...prev,
                        gbaWard: linkedWardName,
                        gbaWardId: 0,
                        assembly: '',
                        assemblyNo: 0,
                    }));
                    setWards([]);
                    setAssemblies([]);
                    setBooths([]);
                    setDynamicQuestions([]);
                    fetchFieldConfig().then(setFieldConfig);
                    return;
                }

                const ward = data.ward;
                const assemblyName =
                    data.assembly?.assembly_name_en?.trim() ||
                    (ward.assembly_no ? `Assembly ${ward.assembly_no}` : '');
                const assemblyNo = data.assembly?.assembly_no ?? ward.assembly_no ?? 0;

                setWards([
                    {
                        id: ward.id,
                        ward_name_en: ward.ward_name_en ?? linkedWardName,
                        ward_name_local: '',
                        assembly_no: ward.assembly_no,
                    },
                ]);
                setAssemblies(
                    data.assembly
                        ? [{ assembly_no: data.assembly.assembly_no, assembly_name_en: data.assembly.assembly_name_en }]
                        : [],
                );
                const nextBooths = data.booths.map((b) => ({
                    id: b.id,
                    ward_id: b.ward_id,
                    booth_no: b.booth_no,
                    booth_add_en: b.booth_add_en,
                }));
                const nextQuestions = Array.isArray(data.questions) ? sortQuestionsByGivenOrder(data.questions) : [];
                setBooths(nextBooths);
                setDynamicQuestions(nextQuestions);
                const nextConfig = mergeFieldConfig(data.form_config);
                setFieldConfig(nextConfig);
                await cacheBooths(ward.id, nextBooths);
                await cacheQuestions(ward.ward_name_en ?? linkedWardName, nextQuestions);
                await cacheFieldConfig(assemblyNo, ward.id, nextConfig);
                setForm((prev) => ({
                    ...prev,
                    gbaWard: ward.ward_name_en ?? linkedWardName,
                    gbaWardId: ward.id,
                    assembly: assemblyName,
                    assemblyNo: assemblyNo ?? 0,
                    pollingStationName: '',
                    pollingStationId: 0,
                    pollingStationNumber: '',
                    dynamicAnswers: {},
                }));
            } catch (err) {
                if (!cancelled) {
                    const detail = err instanceof Error ? err.message : "";
                    if (/disabled/i.test(detail)) {
                        setWardResolveError(detail);
                        setWards([]);
                        setAssemblies([]);
                        setBooths([]);
                        setDynamicQuestions([]);
                        return;
                    }
                    const wardId = form.gbaWardId || sessionScope?.wardId || 0;
                    const cachedBooths = wardId ? await loadCachedBooths(wardId) : [];
                    const cachedQuestions = await loadCachedQuestions(form.gbaWard || sessionScope?.wardName || linkedWardName);
                    if (sessionScope) {
                        setForm((prev) => ({
                            ...prev,
                            assemblyNo: sessionScope.assemblyNo,
                            assembly: sessionScope.assemblyName,
                            gbaWard: sessionScope.wardName,
                            gbaWardId: sessionScope.wardId,
                        }));
                    }
                    if (cachedBooths.length || cachedQuestions.length || sessionScope) {
                        setBooths(cachedBooths);
                        setDynamicQuestions(sortQuestionsByGivenOrder(cachedQuestions));
                        setWardResolveError(null);
                    } else {
                        setWardResolveError('Could not load ward and assembly. Check your connection and try again.');
                    }
                }
            } finally {
                if (!cancelled) {
                    setScopeLoading(false);
                    setBoothsLoading(false);
                }
            }
        };

        void loadScope();
        return () => {
            cancelled = true;
        };
    }, [linkedWardName]);

    const fetchAllWards = async () => {
        try {
            const response = await axios.get(`${API_URL}/api/wards`);
            const next = Array.isArray(response.data) ? response.data : [];
            setWards(next);
            await cacheWards(next);
        } catch {
            const cached = await loadCachedWards();
            setWards(cached.map((ward) => ({
                ...ward,
                ward_name_local: ward.ward_name_local || '',
            })));
        }
    };

    useEffect(() => {
        return () => {
            if (recordingLimitRef.current) {
                clearTimeout(recordingLimitRef.current);
                recordingLimitRef.current = null;
            }
            audioRecorder.stop().catch(() => { });
        };
    }, [audioRecorder]);

    useEffect(() => {
        if (!form.gbaWardId) {
            if (!linkedWardName) {
                setBooths([]);
                setDynamicQuestions([]);
                fetchFieldConfig().then(setFieldConfig);
            }
            return;
        }
        if (linkedWardName) return;
        fetchBooths(form.gbaWardId);
        const selectedWard = wards.find((w) => w.id === form.gbaWardId);
        const wardName = selectedWard?.ward_name_en || form.gbaWard;
        if (wardName) fetchDynamicQuestions(wardName);
        fetchFieldConfig(selectedWard?.assembly_no ?? form.assemblyNo, form.gbaWardId).then(setFieldConfig);
    }, [form.gbaWardId, wards, linkedWardName]);

    const fetchDynamicQuestions = async (wardName: string) => {
        try {
            const response = await axios.get(`${API_URL}/api/wards/${encodeURIComponent(wardName)}/questions`);
            const next = Array.isArray(response.data) ? sortQuestionsByGivenOrder(response.data) : [];
            setDynamicQuestions(next);
            await cacheQuestions(wardName, next);
        } catch {
            const cached = await loadCachedQuestions(wardName);
            setDynamicQuestions(sortQuestionsByGivenOrder(cached));
        }
    };

    const fetchBooths = async (wardId: number) => {
        setBoothsLoading(true);
        try {
            const response = await axios.get(`${API_URL}/api/booths`, { params: { ward_id: wardId } });
            const next = Array.isArray(response.data) ? response.data : [];
            setBooths(next);
            await cacheBooths(wardId, next);
        } catch {
            setBooths(await loadCachedBooths(wardId));
        } finally {
            setBoothsLoading(false);
        }
    };

    async function startRecording() {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) {
            throw new Error('Microphone permission denied');
        }
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });

        try {
            try { await audioRecorder.stop(); } catch { /* ignore */ }
            await audioRecorder.prepareToRecordAsync();
            await audioRecorder.record();
            if (recordingLimitRef.current) clearTimeout(recordingLimitRef.current);
            recordingLimitRef.current = setTimeout(async () => {
                if (!isSurveyStartedRef.current) return;
                await stopRecording();
                Alert.alert(
                    'Recording limit',
                    'Audio recording stopped after the 30-minute limit.',
                );
            }, MAX_SURVEY_AUDIO_MS);
        } catch (err) {
            console.error('Failed to start recording', err);
            throw err;
        }
    }

    async function stopRecording(): Promise<string | null> {
        if (recordingLimitRef.current) {
            clearTimeout(recordingLimitRef.current);
            recordingLimitRef.current = null;
        }
        try {
            if (recorderState.isRecording) await audioRecorder.stop();
            else {
                try { await audioRecorder.stop(); } catch { /* may already be stopped */ }
            }
            await new Promise((resolve) => setTimeout(resolve, 300));
            return audioRecorder.uri ?? null;
        } catch (error) {
            console.error('Failed to stop recording', error);
            return audioRecorder.uri ?? null;
        }
    }

    async function handleStartSurvey() {
        if (isStarting) return;
        if (preStartBlockError) {
            Alert.alert('Cannot start survey', preStartBlockError);
            return;
        }
        setIsStarting(true);
        try {
            await startRecording();
            const loc = await resolveCurrentLocation();
            if (loc) setLocation(loc);
            submitAttemptRef.current = false;
            setSurveySubmitted(false);
            setClientSubmissionId(
                typeof globalThis.crypto?.randomUUID === 'function'
                    ? globalThis.crypto.randomUUID()
                    : `mobile-${Date.now()}-${Math.random().toString(16).slice(2)}`,
            );
            setSurveyStartedAt(new Date().toISOString());
            setIsSurveyStarted(true);
        } catch {
            Alert.alert('Error', 'Could not start audio recording. Please check microphone permissions.');
        } finally {
            setIsStarting(false);
        }
    }

    const loadMyEntryCount = useCallback(async () => {
        const token = await SecureStore.getItemAsync('token');
        if (!token) return;
        try {
            const headers = { Authorization: `Bearer ${token}` };
            const [countRes, summaryRes] = await Promise.all([
                axios.get(`${API_URL}/api/my-survey-entry-count`, { headers }),
                axios.get(`${API_URL}/api/my-survey-entry-summary`, { headers }),
            ]);
            const nextCount = Number(countRes.data?.entry_count) || 0;
            const nextRows = sortEntrySummaryRows(Array.isArray(summaryRes.data?.rows) ? summaryRes.data.rows : []);
            setMySurveyEntryCount(nextCount);
            setEntrySummaryRows(nextRows);
            await cacheEntryProgress(nextCount, nextRows);
        } catch {
            const cached = await loadCachedEntryProgress();
            if (cached.entryCount !== null) setMySurveyEntryCount(cached.entryCount);
            if (cached.rows.length) setEntrySummaryRows(sortEntrySummaryRows(cached.rows));
        }
        void processOfflineQueue(token);
    }, []);

    useEffect(() => {
        void loadMyEntryCount();
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') void loadMyEntryCount();
        });
        return () => {
            sub.remove();
        };
    }, [profile?.username, loadMyEntryCount]);

    const handleSubmit = async () => {
        if (submitAttemptRef.current || surveySubmitted) return;
        if (!form.surveyorName.trim()) {
            Alert.alert('Error', 'Surveyor name is required before submitting.');
            return;
        }
        if (!form.interviewerName.trim()) {
            Alert.alert('Error', 'Voter name is required');
            return;
        }
        const mobileErr =
            validateMobileOptional(form.surveyorMobile, 'Surveyor mobile') ||
            validateMobileOptional(form.interviewerMobile, 'Voter mobile');
        if (mobileErr) {
            Alert.alert('Error', mobileErr);
            return;
        }
        const scopeErr = validateSurveyorWardScope(form, { wardFieldEnabled: sf.ward ?? true });
        const boothErr = validateSurveyorBoothScope(form, {
            pollingStationEnabled: sf.pollingStation ?? true,
            boothsAvailable: booths.length,
            allowManualWhenNoBooths: useManualBooth,
            boothsLoading: false,
        });
        const blockErr = scopeErr || boothErr;
        if (blockErr) {
            Alert.alert('Error', blockErr);
            return;
        }

        submitAttemptRef.current = true;
        setSubmitting(true);
        let submissionAccepted = false;
        try {
            const token = await SecureStore.getItemAsync('token');
            const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

            const loc = await resolveCurrentLocation();
            if (loc) setLocation(loc);
            const currentLocation = loc ?? location;
            if (!currentLocation?.coords) {
                Alert.alert('Location required', 'Enable location services and GPS permission before submitting this survey.');
                return;
            }

            const rawUri = await stopRecording();
            const wardName = form.gbaWard;

            const voter = selectedVoter ?? ({} as VoterSuggestion);
            const structuredAnswers = buildStructuredDynamicAnswers({
                assembly: form.assembly,
                gbaWard: wardName,
                pollingStationName: form.pollingStationName,
                pollingStationNumber: form.pollingStationNumber,
                surveyorName: form.surveyorName,
                surveyorMobile: digitsOnly(form.surveyorMobile),
                interviewerName: form.interviewerName,
                interviewerAge: form.interviewerAge,
                interviewerGender: resolveOthersValue(form.interviewerGender, form.interviewerGenderOther),
                interviewerCaste: resolveOthersValue(form.interviewerCaste, form.interviewerCasteOther),
                interviewerCommunity: resolveOthersValue(form.interviewerCommunity, form.interviewerCommunityOther),
                interviewerMobile: digitsOnly(form.interviewerMobile),
                interviewerEducation: resolveOthersValue(form.interviewerEducation, form.interviewerEducationOther),
                interviewerWork: form.interviewerWork,
                interviewerHouseholdIncome: form.interviewerHouseholdIncome,
                interviewerCurrentAddress: form.interviewerCurrentAddress,
                voterOfConstituency: form.voterOfConstituency,
                dynamicAnswers: form.dynamicAnswers,
                surveyStartedAt,
                surveyEndedAt: new Date().toISOString(),
            });

            const submissionId =
                clientSubmissionId ??
                (typeof globalThis.crypto?.randomUUID === 'function'
                    ? globalThis.crypto.randomUUID()
                    : `mobile-${Date.now()}-${Math.random().toString(16).slice(2)}`);
            if (!clientSubmissionId) setClientSubmissionId(submissionId);
            const uri = rawUri
                ? ((await persistSurveyRecording(rawUri, submissionId)) ?? rawUri)
                : null;

            const payload = {
                ...form,
                gbaWard: wardName,
                clientSubmissionId: submissionId,
                surveyorMobile: digitsOnly(form.surveyorMobile),
                interviewerMobile: digitsOnly(form.interviewerMobile),
                interviewerGender: resolveOthersValue(form.interviewerGender, form.interviewerGenderOther),
                interviewerCaste: resolveOthersValue(form.interviewerCaste, form.interviewerCasteOther),
                interviewerCommunity: resolveOthersValue(form.interviewerCommunity, form.interviewerCommunityOther),
                interviewerEducation: resolveOthersValue(form.interviewerEducation, form.interviewerEducationOther),
                latitude: currentLocation.coords.latitude,
                longitude: currentLocation.coords.longitude,
                dynamicAnswers: JSON.stringify(structuredAnswers),
                voterNameEn: pickVoterValue(voter, ['name_en']) || form.interviewerName || null,
                voterNameKannada: pickVoterValue(voter, ['name_kannada']) || null,
                voterGender: pickVoterValue(voter, ['gender']) || form.interviewerGender || null,
                voterAge: pickVoterValue(voter, ['age', 'voter_age', 'interviewer_age']) || form.interviewerAge || null,
                voterWardCode: pickVoterValue(voter, ['ward_code', 'ward_no']) || null,
                voterBoothNo: pickVoterValue(voter, ['booth_no', 'booth']) || null,
                voterSlNo: pickVoterValue(voter, ['sl', 'sl_no', 'serial_no']) || null,
                voterHouse: pickVoterValue(voter, ['house']) || null,
                voterEpic: pickVoterValue(voter, ['epic']) || null,
                voterRelEng: pickVoterValue(voter, ['rel_eng', 'relation_name', 'father_name', 'mother_name', 'guardian_name']) || null,
                voterRelKannada: pickVoterValue(voter, ['rel_kannada', 'relation_name_kannada']) || null,
                voterRelType: pickVoterValue(voter, ['rel_type', 'relation_type']) || null,
            };

            const resetAfterSubmit = () => {
                setMySurveyEntryCount((count) => (count === null ? count : count + 1));
                setForm((prev) => ({
                    ...prev,
                    interviewerName: '',
                    interviewerAge: '',
                    interviewerGender: '',
                    interviewerGenderOther: '',
                    interviewerCaste: '',
                    interviewerCasteOther: '',
                    interviewerCommunity: '',
                    interviewerCommunityOther: '',
                    interviewerMobile: '',
                    interviewerEducation: '',
                    interviewerEducationOther: '',
                    interviewerWork: '',
                    interviewerHouseholdIncome: '',
                    interviewerCurrentAddress: '',
                    voterOfConstituency: '',
                    q1: '',
                    q2: '',
                    q3: '',
                    q4: '',
                    candidatePriority1: '',
                    candidatePriority2: '',
                    candidatePriority3: '',
                    // Retain the mandatory assembly and linked ward for the
                    // next entry instead of waiting for a fresh bootstrap.
                    pollingStationId: 0,
                    pollingStationName: '',
                    pollingStationNumber: '',
                    dynamicAnswers: {},
                }));
                setSelectedVoter(null);
                setVoterSearchQuery('');
                setSurveyStartedAt(null);
                setClientSubmissionId(null);
                setIsSurveyStarted(false);
                void loadMyEntryCount();
            };

            try {
                const audioUpload = await uploadSurveyAudio(uri, token);
                const fullPayload = {
                    ...payload,
                    audioKey: audioUpload.audioKey ?? null,
                    audio_base64: audioUpload.audio_base64 ?? null,
                };
                await axios.post(`${API_URL}/surveys`, fullPayload, { headers, timeout: 120_000 });
                await recordSyncedSubmission(payload);
                await releasePersistedSurveyRecording(submissionId);
            } catch (submitErr) {
                if (isLikelyOfflineError(submitErr)) {
                    await enqueueOfflineSubmission(payload, uri);
                    submissionAccepted = true;
                    setSurveySubmitted(true);
                    Alert.alert(
                        'Saved offline',
                        'No network — your survey and recording are saved on this device. Open Logs to see the pending entry and sync when online.',
                    );
                    resetAfterSubmit();
                    return;
                }
                throw submitErr;
            }
            submissionAccepted = true;
            setSurveySubmitted(true);
            Alert.alert('Success', 'Survey Submitted!');
            resetAfterSubmit();
        } catch (e: unknown) {
            if (axios.isAxiosError(e)) {
                const detail = e.response?.data?.detail;
                const message = Array.isArray(detail)
                    ? detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(', ')
                    : typeof detail === 'string'
                      ? detail
                      : e.message;
                if (e.response?.status === 403) {
                    Alert.alert('Cannot Submit', message || 'Admin accounts cannot submit surveys.');
                } else if (e.response?.status === 413) {
                    Alert.alert(
                        'Error',
                        'Submission failed: request is too large, most likely because the audio upload was rejected. Please retry with a shorter recording or increase the backend upload limit.',
                    );
                } else {
                    Alert.alert('Error', `Submission failed: ${message}`);
                }
            } else {
                Alert.alert('Error', 'Submission failed');
            }
        } finally {
            if (!submissionAccepted) submitAttemptRef.current = false;
            setSubmitting(false);
        }
    };

    const updateField = (key: string, value: string | number) => {
        setForm(prev => ({ ...prev, [key]: value }));
    };

    const updateMobileField = (key: 'surveyorMobile' | 'interviewerMobile', value: string) => {
        updateField(key, digitsOnly(value));
    };

    const renderWardAssemblyPickers = () => {
        if (!showLockedWardScope && !wardFieldEnabled) return null;

        if (showLockedWardScope && (linkedWardName || sessionScope || form.gbaWardId > 0)) {
            return (
                <>
                    <Text style={styles.label}>Assembly</Text>
                    <View style={styles.readOnlyFieldWrap}>
                        <TextInput
                            style={[styles.input, styles.inputReadOnly]}
                            value={form.assembly || (linkedScopeBooting ? 'Loading assembly…' : '')}
                            editable={false}
                            placeholder={linkedWardName ? 'Loading assembly…' : '—'}
                        />
                        <Ionicons name="lock-closed" size={16} color="#94A3B8" style={styles.readOnlyIcon} />
                    </View>
                    <Text style={styles.label}>Ward</Text>
                    <View style={styles.readOnlyFieldWrap}>
                        <TextInput
                            style={[styles.input, styles.inputReadOnly]}
                            value={form.gbaWard || linkedWardName}
                            editable={false}
                        />
                        <Ionicons name="lock-closed" size={16} color="#94A3B8" style={styles.readOnlyIcon} />
                    </View>
                    {wardResolveError ? (
                        <Text style={styles.wardResolveWarn}>{wardResolveError}</Text>
                    ) : null}
                </>
            );
        }

        if (!wardFieldEnabled) return null;

        return (
            <>
                <CustomDropdown
                    label="Assembly"
                    placeholder="Select assembly"
                    search
                    options={assemblyOptions}
                    value={form.assemblyNo || ''}
                    onChange={onAssemblyChange}
                />
                <CustomDropdown
                    label="Ward"
                    placeholder={form.assemblyNo ? 'Select ward in this assembly' : 'Select assembly first'}
                    disabled={!form.assemblyNo}
                    search
                    options={wardsInAssembly.map((w) => ({
                        id: w.id,
                        label: w.ward_name_en,
                        subLabel: w.ward_name_local || undefined,
                    }))}
                    value={form.gbaWardId || ''}
                    onChange={selectWardById}
                />
            </>
        );
    };

    const clearCurrentSurveyForm = () => {
        setForm((prev) => ({
            ...prev,
            interviewerName: '',
            interviewerAge: '',
            interviewerGender: '',
            interviewerGenderOther: '',
            interviewerCaste: '',
            interviewerCasteOther: '',
            interviewerCommunity: '',
            interviewerCommunityOther: '',
            interviewerMobile: '',
            interviewerEducation: '',
            interviewerEducationOther: '',
            interviewerWork: '',
            interviewerHouseholdIncome: '',
            interviewerCurrentAddress: '',
            voterOfConstituency: '',
            q1: '',
            q2: '',
            q3: '',
            q4: '',
            candidatePriority1: '',
            candidatePriority2: '',
            candidatePriority3: '',
            pollingStationId: 0,
            pollingStationName: '',
            pollingStationNumber: '',
            dynamicAnswers: {},
        }));
        setSelectedVoter(null);
        setVoterSearchQuery('');
        setVoterSuggestions([]);
        setVoterSearchAttempted(false);
        setSurveyStartedAt(null);
        setClientSubmissionId(null);
        setSurveySubmitted(false);
        submitAttemptRef.current = false;
        setSubmitting(false);
        setLocation(null);
        setIsSurveyStarted(false);
    };

    const handleRefreshSurvey = () => {
        Alert.alert(
            'Refresh survey',
            'Discard this survey and start a new one? The current recording and answers will be cleared.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Refresh',
                    style: 'destructive',
                    onPress: async () => {
                        const submissionId = clientSubmissionId;
                        try {
                            await stopRecording();
                        } catch {
                            /* recording may already be stopped */
                        }
                        if (submissionId) {
                            await releasePersistedSurveyRecording(submissionId);
                        }
                        clearCurrentSurveyForm();
                        if (form.gbaWardId) {
                            void fetchBooths(form.gbaWardId);
                            const selectedWard = wards.find((w) => w.id === form.gbaWardId);
                            const wardName = selectedWard?.ward_name_en || form.gbaWard;
                            if (wardName) void fetchDynamicQuestions(wardName);
                        }
                    },
                },
            ],
        );
    };

    const handleSignOut = () => {
        Alert.alert('Sign Out', 'Sign out of this survey session?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Sign Out',
                style: 'destructive',
                onPress: async () => {
                    await clearAuth();
                    await refreshAdminAuth();
                    router.replace('/(tabs)/home');
                },
            },
        ]);
    };

    const renderOthersInput = (field: keyof typeof OTHER_FIELDS) => {
        const otherKey = OTHER_FIELDS[field];
        const selected = form[field] as string;
        if (!isOthersSelection(selected) && selected !== 'Other') return null;
        return (
            <TextInput
                style={styles.input}
                value={form[otherKey as keyof typeof form] as string}
                onChangeText={t => updateField(otherKey, t)}
                placeholder="Please specify"
            />
        );
    };

    if (!sessionScopeReady || !wardLinkResolved) {
        return (
            <View style={[styles.page, { justifyContent: 'center', alignItems: 'center' }]}>
                <ActivityIndicator size="large" color="#059669" />
            </View>
        );
    }

    const displayName = profile?.display_name || profile?.username || '';

    if (!linkedWardName && !sessionScope) {
        return (
            <SurveyCardShell displayName={displayName} onSignOut={handleSignOut} onOpenLogs={() => router.push('/logs' as '/login')}>
                <ScrollView style={styles.body} contentContainerStyle={[styles.bodyContent, { paddingHorizontal: 10 }]} keyboardShouldPersistTaps="handled">
                    <Text style={styles.scopeTitle}>Select assembly and ward</Text>
                    <Text style={styles.scopeSub}>This stays set for every survey until you log out.</Text>
                    <View style={{ marginTop: 16 }}>
                        <SurveyorScopePicker value={pendingScope} onChange={setPendingScope} />
                    </View>
                    <TouchableOpacity
                        style={[styles.continueButton, !pendingScope && styles.buttonDisabled]}
                        disabled={!pendingScope}
                        onPress={async () => {
                            if (!pendingScope) return;
                            await saveSurveyorFieldScope(pendingScope);
                            setSessionScope(pendingScope);
                        }}
                    >
                        <Text style={styles.continueText}>Continue</Text>
                    </TouchableOpacity>
                </ScrollView>
            </SurveyCardShell>
        );
    }

    return (
        <SurveyCardShell
            displayName={displayName}
            onSignOut={handleSignOut}
            onOpenLogs={() => router.push('/logs' as '/login')}
            onRefresh={isSurveyStarted ? handleRefreshSurvey : undefined}
        >
            {!isSurveyStarted ? (
                <View style={styles.startPage}>
                    <View style={styles.startFixed}>
                        <View style={styles.preStartFields}>
                            {renderWardAssemblyPickers()}
                        </View>
                        {preStartBlockError ? (
                            <View style={styles.scopeErrorBanner}>
                                <Ionicons name="alert-circle" size={18} color="#B91C1C" />
                                <Text style={styles.scopeErrorText}>{preStartBlockError}</Text>
                            </View>
                        ) : linkedScopeBooting ? (
                            <Text style={styles.scopeLoadingHint}>Loading ward and assembly from your survey link…</Text>
                        ) : null}
                        <TouchableOpacity
                            style={[styles.startButton, (isStarting || preStartBlockError) && styles.buttonDisabled]}
                            onPress={handleStartSurvey}
                            disabled={isStarting || !!preStartBlockError}
                        >
                            {isStarting ? <ActivityIndicator size="large" color="white" /> : <Text style={styles.startText}>Start{'\n'}Survey</Text>}
                        </TouchableOpacity>
                        <View style={styles.entryCountBadge}>
                            <Text style={styles.entryCountText}>Your completed survey entries: <Text style={styles.entryCountValue}>{mySurveyEntryCount ?? '...'}</Text></Text>
                        </View>
                        <Text style={styles.preStartHelperTitle}>Ready to collect data?</Text>
                        <Text style={styles.preStartHelperSub}>
                            Confirm assembly and ward, then start. Choose your polling station in the form below. GPS and audio begin when you tap Start.
                        </Text>
                    </View>
                    {entrySummaryRows.length > 0 ? (
                        <View style={styles.summaryPane}>
                            <View style={styles.summaryTable}>
                                <View style={styles.summaryHeaderRow}>
                                    <Text style={[styles.summaryHeaderCell, { flex: 0.5 }]}>S.No</Text>
                                    <Text style={[styles.summaryHeaderCell, { flex: 2 }]}>Booth no and Name</Text>
                                    <Text style={[styles.summaryHeaderCell, { flex: 0.7, textAlign: 'right' }]}>Entries</Text>
                                </View>
                                <ScrollView
                                    style={styles.summaryScroll}
                                    nestedScrollEnabled
                                    keyboardShouldPersistTaps="handled"
                                >
                                    {entrySummaryRows.map((row) => (
                                        <View key={`${row.sno}-${row.booth_no}-${row.booth_name}`} style={styles.summaryDataRow}>
                                            <Text style={[styles.summaryCell, { flex: 0.5 }]}>{row.sno}</Text>
                                            <Text style={[styles.summaryCell, { flex: 2 }]} numberOfLines={2}>
                                                {row.booth_no} — {row.booth_name}
                                            </Text>
                                            <Text style={[styles.summaryCell, { flex: 0.7, textAlign: 'right' }]}>{row.entries}</Text>
                                        </View>
                                    ))}
                                </ScrollView>
                            </View>
                            {entrySummaryRows.length > 5 ? (
                                <Text style={styles.summaryScrollHint}>Scroll the booth list to see earlier booths</Text>
                            ) : null}
                        </View>
                    ) : null}
                </View>
            ) : (
        <View style={styles.body}>
                <View style={styles.refreshBar}>
                    <TouchableOpacity style={styles.refreshButton} onPress={handleRefreshSurvey}>
                        <Ionicons name="refresh" size={16} color="#0f172a" />
                        <Text style={styles.refreshButtonText}>Refresh / Start new survey</Text>
                    </TouchableOpacity>
                </View>
        <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                <>
                    <View style={styles.section}>
                        <View style={styles.sectionTitleRow}>
                            <View style={styles.sectionDot} />
                            <Text style={styles.sectionTitle}>Surveyor Information</Text>
                        </View>
                        {renderWardAssemblyPickers()}

                        {(sf.pollingStation ?? true) && (
                            useManualBooth ? (
                                <TextInput
                                    style={styles.input}
                                    value={form.pollingStationName}
                                    onChangeText={(t) => {
                                        updateField('pollingStationName', t);
                                        updateField('pollingStationNumber', '');
                                    }}
                                    placeholder="Enter polling station"
                                />
                            ) : (
                                <>
                                    <CustomDropdown
                                        label="Polling Station"
                                        placeholder={
                                            boothsLoading
                                                ? 'Loading booths…'
                                                : form.gbaWardId
                                                  ? 'Search booth number or name…'
                                                  : 'Select ward first'
                                        }
                                        disabled={!form.gbaWardId || boothsLoading}
                                        search
                                        options={booths.map((b) => boothToDropdownOption(b))}
                                        value={form.pollingStationId}
                                        onChange={(val) => {
                                            const booth = booths.find(b => b.id === val);
                                            setForm(prev => ({
                                                ...prev, pollingStationName: booth?.booth_add_en || '',
                                                pollingStationId: val as number,
                                                pollingStationNumber: booth ? normalizeBoothNo(booth.booth_no) : '',
                                            }));
                                        }}
                                        searchPlaceholder="Booth number or name…"
                                    />
                                </>
                            )
                        )}

                        {(sf.surveyorName ?? true) && (
                            <>
                                <Text style={[styles.label, styles.labelMuted]}>Surveyor Name</Text>
                                <View style={styles.readOnlyFieldWrap}>
                                    <TextInput
                                        style={[styles.input, styles.inputReadOnly]}
                                        value={form.surveyorName}
                                        editable={false}
                                        placeholder="Sign in to fill"
                                    />
                                    <Ionicons name="lock-closed-outline" size={18} color="#94a3b8" style={styles.readOnlyIcon} />
                                </View>
                            </>
                        )}
                        {(sf.surveyorMobile ?? true) && (
                            <>
                                <Text style={[styles.label, styles.labelMuted]}>Surveyor Phone Number</Text>
                                <View style={styles.readOnlyFieldWrap}>
                                    <TextInput
                                        style={[styles.input, styles.inputReadOnly]}
                                        value={form.surveyorMobile}
                                        editable={false}
                                        placeholder="Sign in to fill"
                                        keyboardType="phone-pad"
                                    />
                                    <Ionicons name="lock-closed-outline" size={18} color="#94a3b8" style={styles.readOnlyIcon} />
                                </View>
                            </>
                        )}
                    </View>

                    <View style={styles.section}>
                        <View style={styles.sectionTitleRow}>
                            <View style={[styles.sectionDot, styles.sectionDotGreen]} />
                            <Text style={styles.sectionTitle}>Voter Demographics</Text>
                        </View>
                        {showVoterSearch ? (
                            <>
                                <Text style={styles.label}>Search Voter</Text>
                                <TextInput
                                    style={styles.input}
                                    value={voterSearchQuery}
                                    onChangeText={(text) => {
                                        setVoterSearchQuery(text);
                                        setSelectedVoter(null);
                                    }}
                                    placeholder="Type Name or EPIC"
                                    autoCapitalize="characters"
                                />
                                {voterSearchLoading ? <ActivityIndicator size="small" color="#4338ca" style={{ marginBottom: 8 }} /> : null}
                                {voterSearchAttempted && voterSuggestions.length === 0 && voterSearchQuery.trim() ? (
                                    <Text style={styles.wardHint}>No result found. Enter details manually below.</Text>
                                ) : null}
                                {voterSuggestions.map((voter, index) => (
                                    <TouchableOpacity
                                        key={`${voter.epic || voter.name_en}-${index}`}
                                        style={styles.voterSuggestion}
                                        onPress={() => selectVoter(voter)}
                                    >
                                        <Text style={styles.voterSuggestionName}>{String(voter.name_en ?? 'Unknown')}</Text>
                                        <Text style={styles.voterSuggestionMeta}>{buildVoterSubtitle(voter)}</Text>
                                    </TouchableOpacity>
                                ))}
                            </>
                        ) : !form.gbaWardId ? (
                            <Text style={styles.wardHint}>Select a ward above to search voters, or enter details manually.</Text>
                        ) : (
                            <Text style={styles.wardHint}>Enter voter details manually below.</Text>
                        )}
                        {(vf.interviewerName ?? true) && (
                            <>
                                <Text style={styles.label}>Voter Name</Text>
                                <TextInput style={styles.input} value={form.interviewerName} onChangeText={t => updateField('interviewerName', t)} placeholder="Full Name" />
                            </>
                        )}
                        {(vf.interviewerAge ?? true) && (
                            <>
                                <Text style={styles.label}>Age</Text>
                                <TextInput style={styles.input} value={form.interviewerAge} onChangeText={t => updateField('interviewerAge', t)} placeholder="Age" keyboardType="numeric" />
                            </>
                        )}
                        {(vf.interviewerGender ?? true) && (
                            <>
                                <CustomDropdown label="Gender" placeholder="Select Gender" options={[{ id: 'Male', label: 'Male' }, { id: 'Female', label: 'Female' }, { id: 'Other', label: 'Other' }]} value={form.interviewerGender} onChange={v => updateField('interviewerGender', v as string)} />
                                {renderOthersInput('interviewerGender')}
                            </>
                        )}
                        {(vf.interviewerCaste ?? true) && (
                            <>
                                <CustomDropdown label="Caste" placeholder="Select Caste" options={['Brahma', 'Lingayat', 'Vokkaliga', 'Kuruba', 'SC', 'ST', 'OBC', 'Others'].map(id => ({ id, label: id }))} value={form.interviewerCaste} onChange={v => updateField('interviewerCaste', v as string)} />
                                {renderOthersInput('interviewerCaste')}
                            </>
                        )}
                        {(vf.interviewerCommunity ?? true) && (
                            <>
                                <CustomDropdown label="Community" placeholder="Select Community" options={['Hindu', 'Muslim', 'Christian', 'Jain', 'Others'].map(id => ({ id, label: id }))} value={form.interviewerCommunity} onChange={v => updateField('interviewerCommunity', v as string)} />
                                {renderOthersInput('interviewerCommunity')}
                            </>
                        )}
                        {(vf.interviewerMobile ?? true) && (
                            <>
                                <Text style={styles.label}>Voter Mobile</Text>
                                <TextInput style={styles.input} value={form.interviewerMobile} onChangeText={t => updateMobileField('interviewerMobile', t)} placeholder="10-digit mobile" keyboardType="phone-pad" maxLength={10} />
                            </>
                        )}
                        {(vf.interviewerEducation ?? true) && (
                            <>
                                <CustomDropdown label="Education" placeholder="Select Education" options={['Illiterate', 'Primary', 'Secondary', 'Graduate', 'Post-Graduate', 'Others'].map(id => ({ id, label: id }))} value={form.interviewerEducation} onChange={v => updateField('interviewerEducation', v as string)} />
                                {renderOthersInput('interviewerEducation')}
                            </>
                        )}
                        {(vf.interviewerWork ?? true) && (
                            <>
                                <Text style={styles.label}>Occupation</Text>
                                <TextInput style={styles.input} value={form.interviewerWork} onChangeText={t => updateField('interviewerWork', t)} placeholder="Occupation" />
                            </>
                        )}
                        {(vf.voterOfConstituency ?? true) && (
                            <CustomDropdown
                                label="Voter of Constituency"
                                placeholder="Are you a voter here?"
                                options={[{ id: 'Yes', label: 'Yes' }, { id: 'No', label: 'No' }]}
                                value={form.voterOfConstituency}
                                onChange={v => updateField('voterOfConstituency', v as string)}
                            />
                        )}
                        {(vf.interviewerHouseholdIncome ?? true) && (
                            <CustomDropdown
                                label="Household Income"
                                placeholder="Select income range"
                                options={INCOME_OPTIONS}
                                value={form.interviewerHouseholdIncome}
                                onChange={v => updateField('interviewerHouseholdIncome', v as string)}
                            />
                        )}
                        {(vf.interviewerCurrentAddress ?? true) && (
                            <>
                                <Text style={styles.label}>Current Address</Text>
                                <TextInput
                                    style={styles.input}
                                    value={form.interviewerCurrentAddress}
                                    onChangeText={t => updateField('interviewerCurrentAddress', t)}
                                    placeholder="Current Address"
                                />
                            </>
                        )}
                    </View>

                    <View style={styles.section}>
                        <View style={styles.sectionTitleRow}>
                            <View style={styles.sectionDot} />
                            <Text style={styles.sectionTitle}>Ward Specific Questions</Text>
                        </View>
                        {!form.gbaWardId && !form.gbaWard ? (
                            <Text style={styles.wardHint}>Select a ward above to load questions.</Text>
                        ) : dynamicQuestions.length === 0 ? (
                            <Text style={styles.wardHint}>No questions configured for this ward yet.</Text>
                        ) : (
                            sortQuestionsByGivenOrder(dynamicQuestions).map((dq, index) => {
                                const config = parseQuestionConfig(dq.options);
                                const answerKey = questionAnswerKey(dq.text);
                                const { primary, secondary } = splitQuestionText(dq.text);
                                const hasChoice = questionHasChoice(config);
                                const hasText = questionHasText(config);
                                const isMixed = hasChoice && hasText;
                                const stored = form.dynamicAnswers[answerKey];
                                const choiceValue = isMixed ? readMixedChoice(stored) : stored;
                                const textAnswers = readTextAnswerMap(stored);
                                const textFields = questionTextFields(config);
                                return (
                                    <View key={dq.id} style={styles.questionCard}>
                                        <Text style={styles.questionLabel}>Q{index + 1} · {primary}</Text>
                                        {secondary ? <Text style={styles.questionSubLabel}>{secondary}</Text> : null}
                                        {hasChoice ? (
                                            <>
                                                <RadioButtonGroup
                                                    options={questionChoiceOptions(config).map(opt => ({ label: opt, value: opt }))}
                                                    selectedValue={choiceValue}
                                                    onValueChange={(val) => setForm(prev => ({
                                                        ...prev,
                                                        dynamicAnswers: {
                                                            ...prev.dynamicAnswers,
                                                            [answerKey]: isMixed
                                                                ? writeMixedAnswer(val, readTextAnswerMap(prev.dynamicAnswers[answerKey]))
                                                                : val,
                                                        },
                                                    }))}
                                                />
                                                {isOthersSelection(choiceValue || '') && (
                                                    <TextInput
                                                        style={styles.input}
                                                        value={form.dynamicAnswers[`${answerKey}__other`] || ''}
                                                        onChangeText={t => setForm(prev => ({ ...prev, dynamicAnswers: { ...prev.dynamicAnswers, [`${answerKey}__other`]: t } }))}
                                                        placeholder="Please specify"
                                                    />
                                                )}
                                            </>
                                        ) : null}
                                        {hasText ? (
                                            (textFields.length ? textFields : ['response']).map((field) => (
                                                <TextInput
                                                    key={`${dq.id}-${field}`}
                                                    style={styles.input}
                                                    value={textAnswers[field] || ''}
                                                    onChangeText={(text) => setForm(prev => {
                                                        if (!isMixed) {
                                                            return {
                                                                ...prev,
                                                                dynamicAnswers: writeTextAnswer(prev.dynamicAnswers, answerKey, field, text),
                                                            };
                                                        }
                                                        const nextFields = { ...readTextAnswerMap(prev.dynamicAnswers[answerKey]), [field]: text };
                                                        return {
                                                            ...prev,
                                                            dynamicAnswers: {
                                                                ...prev.dynamicAnswers,
                                                                [answerKey]: writeMixedAnswer(readMixedChoice(prev.dynamicAnswers[answerKey]), nextFields),
                                                            },
                                                        };
                                                    })}
                                                    placeholder={field === 'response' ? 'Type your answer' : field}
                                                />
                                            ))
                                        ) : null}
                                    </View>
                                );
                            })
                        )}
                    </View>

                    {location?.coords && (
                        <Text style={styles.gpsText}>GPS: {location.coords.latitude.toFixed(4)}, {location.coords.longitude.toFixed(4)}</Text>
                    )}

                    {submitBlockError ? (
                        <View style={[styles.scopeErrorBanner, { marginTop: 8 }]}>
                            <Ionicons name="alert-circle" size={18} color="#B91C1C" />
                            <Text style={styles.scopeErrorText}>{submitBlockError}</Text>
                        </View>
                    ) : null}
                    <TouchableOpacity
                        style={[styles.submitButton, (submitting || surveySubmitted || submitBlockError) && styles.disabledButton]}
                        onPress={handleSubmit}
                        disabled={submitting || surveySubmitted || !!submitBlockError}
                    >
                        {submitting ? <ActivityIndicator color="white" /> : <Text style={styles.submitText}>{surveySubmitted ? 'Submitted' : 'Complete Survey'}</Text>}
                    </TouchableOpacity>
                    <Text style={styles.footerNote}>Proprietary Intelligence Platform • GBA</Text>
                </>
        </ScrollView>
        </View>
            )}
        </SurveyCardShell>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, width: '100%', backgroundColor: surveyTheme.pageBg },
    page: { flex: 1, width: '100%', backgroundColor: surveyTheme.cardBg, paddingHorizontal: 0, paddingBottom: 0 },
    cardShadow: {
        flex: 1,
        width: '100%',
        borderRadius: 0,
        backgroundColor: surveyTheme.cardBg,
    },
    card: {
        flex: 1,
        width: '100%',
        borderRadius: 0,
        overflow: 'hidden',
        borderWidth: 0,
        backgroundColor: surveyTheme.cardBg,
    },
    header: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        backgroundColor: surveyTheme.headerStart,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    headerBrand: { flex: 1 },
    headerTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff', letterSpacing: -0.3 },
    headerAccent: { color: surveyTheme.accent },
    headerTagline: {
        marginTop: 4,
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 1.6,
        textTransform: 'uppercase',
        color: 'rgba(167, 243, 208, 0.9)',
    },
    headerUser: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: 16,
        paddingHorizontal: 10,
        paddingVertical: 6,
    },
    headerHello: { fontSize: 11, fontWeight: '700', color: '#ffffff' },
    headerActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
    headerLink: { fontSize: 10, fontWeight: '800', color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: 0.6 },
    headerAvatar: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: '#059669',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerAvatarText: { color: '#fff', fontWeight: '800', fontSize: 14 },
    body: { flex: 1, backgroundColor: '#fafbfc' },
    bodyContent: { width: '100%', paddingHorizontal: 0, paddingTop: 8, paddingBottom: 28, flexGrow: 1 },
    scopeTitle: { fontSize: 18, fontWeight: '800', color: surveyTheme.text, marginTop: 8 },
    scopeSub: { fontSize: 13, color: surveyTheme.muted, marginTop: 4, lineHeight: 18 },
    continueButton: {
        marginTop: 20,
        backgroundColor: '#0f172a',
        borderRadius: 14,
        paddingVertical: 14,
        alignItems: 'center',
        ...boxShadow,
    },
    continueText: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },
    entryCountBadge: {
        marginTop: 10,
        borderRadius: 999,
        backgroundColor: '#ECFDF5',
        borderWidth: 1,
        borderColor: '#A7F3D0',
        paddingHorizontal: 14,
        paddingVertical: 8,
        ...boxShadow,
    },
    entryCountText: { color: '#047857', fontSize: 12, fontWeight: '700' },
    entryCountValue: { fontSize: 16, fontWeight: '900' },
    summaryPane: {
        flex: 1,
        width: '100%',
        marginTop: 8,
        minHeight: 0,
    },
    summaryTable: {
        width: '100%',
        maxHeight: 248,
        flexShrink: 1,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: '#fff',
        ...boxShadow,
    },
    summaryScroll: {
        maxHeight: 200,
        flexGrow: 1,
    },
    summaryScrollHint: {
        marginTop: 6,
        fontSize: 10,
        fontWeight: '600',
        color: '#64748b',
        textAlign: 'center',
    },
    summaryHeaderRow: {
        flexDirection: 'row',
        backgroundColor: '#eef2ff',
        paddingHorizontal: 10,
        paddingVertical: 8,
    },
    summaryDataRow: {
        flexDirection: 'row',
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: '#f1f5f9',
    },
    summaryHeaderCell: { fontSize: 11, fontWeight: '800', color: '#4338ca' },
    summaryCell: { fontSize: 12, color: '#334155' },
    section: {
        width: '100%',
        marginBottom: 10,
        paddingHorizontal: 10,
        paddingVertical: 12,
        borderRadius: 0,
        borderWidth: 0,
        borderBottomWidth: 1,
        borderColor: surveyTheme.sectionBorder,
        backgroundColor: surveyTheme.sectionBg,
    },
    sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
    sectionDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: '#6366f1',
    },
    sectionDotGreen: { backgroundColor: '#10b981' },
    sectionTitle: { fontSize: 11, fontWeight: '800', color: '#64748b', letterSpacing: 1.2, textTransform: 'uppercase' },
    questionCard: {
        marginBottom: 12,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#e2e8f0',
        backgroundColor: '#ffffff',
        ...boxShadow,
    },
    questionLabel: { fontSize: 14, fontWeight: '600', color: '#0f172a', lineHeight: 20, marginBottom: 6 },
    questionSubLabel: { fontSize: 12, color: '#64748b', lineHeight: 17, marginBottom: 10 },
    label: {
        fontSize: 10,
        marginBottom: 5,
        fontWeight: '800',
        color: surveyTheme.label,
        marginTop: 8,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
    },
    labelMuted: { color: '#94a3b8' },
    readOnlyFieldWrap: { position: 'relative', marginBottom: 10 },
    readOnlyIcon: { position: 'absolute', right: 12, top: 14, opacity: 0.45 },
    input: {
        borderWidth: 1,
        borderColor: surveyTheme.inputBorder,
        padding: 12,
        borderRadius: 12,
        marginBottom: 10,
        fontSize: 15,
        fontWeight: '500',
        color: surveyTheme.text,
        backgroundColor: '#fff',
        elevation: 2,
        shadowColor: '#0f172a',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
    },
    inputReadOnly: {
        backgroundColor: surveyTheme.readonlyBg,
        color: surveyTheme.readonlyText,
        paddingRight: 42,
        marginBottom: 0,
        borderColor: '#e2e8f0',
    },
    submitButton: {
        backgroundColor: '#0f172a',
        paddingVertical: 16,
        paddingHorizontal: 24,
        borderRadius: 16,
        alignItems: 'center',
        marginTop: 8,
        marginBottom: 12,
        ...cardShadow,
    },
    disabledButton: { opacity: 0.5 },
    submitText: { color: 'white', fontWeight: '800', fontSize: 14, letterSpacing: 0.6, textTransform: 'uppercase' },
    startPage: { flex: 1, width: '100%', backgroundColor: '#fafbfc', paddingHorizontal: 0, paddingTop: 10, paddingBottom: 8 },
    startFixed: { alignItems: 'center', paddingBottom: 8, flexShrink: 0 },
    startContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 28 },
    preStartFields: { width: '100%', marginBottom: 10 },
    startButton: {
        backgroundColor: '#059669',
        borderRadius: 999,
        width: 112,
        height: 112,
        justifyContent: 'center',
        alignItems: 'center',
        shadowColor: '#059669',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.4,
        shadowRadius: 16,
        elevation: 10,
        borderWidth: 4,
        borderColor: 'rgba(52, 211, 153, 0.25)',
    },
    startText: { color: 'white', fontWeight: '800', fontSize: 16, textAlign: 'center', lineHeight: 20 },
    wardHint: { fontSize: 13, color: '#94a3b8', fontStyle: 'italic', lineHeight: 20, marginBottom: 8 },
    scopeErrorBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        width: '100%',
        maxWidth: 360,
        marginBottom: 12,
        padding: 12,
        borderRadius: 12,
        backgroundColor: '#FEF2F2',
        borderWidth: 1,
        borderColor: '#FECACA',
        ...boxShadow,
    },
    scopeErrorText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#B91C1C', lineHeight: 18 },
    buttonDisabled: { opacity: 0.45 },
    gpsText: { fontSize: 12, color: '#4338ca', marginBottom: 8, fontWeight: '600' },
    voterSuggestion: {
        borderWidth: 1,
        borderColor: '#e2e8f0',
        borderRadius: 12,
        padding: 12,
        marginBottom: 8,
        backgroundColor: '#ffffff',
        ...boxShadow,
    },
    voterSuggestionName: { fontSize: 15, fontWeight: '700', color: '#1e293b' },
    voterSuggestionMeta: { fontSize: 12, color: '#64748b', marginTop: 4 },
    scopeLoadingHint: {
        fontSize: 12,
        fontWeight: '500',
        color: '#64748b',
        marginBottom: 12,
        maxWidth: 360,
        textAlign: 'center',
    },
    wardResolveWarn: { fontSize: 12, fontWeight: '600', color: '#B45309', marginBottom: 8 },
    preStartHelperTitle: {
        marginTop: 10,
        fontSize: 14,
        fontWeight: '800',
        color: '#475569',
        textAlign: 'center',
        letterSpacing: 0.8,
        textTransform: 'uppercase',
    },
    preStartHelperSub: {
        marginTop: 6,
        fontSize: 11,
        lineHeight: 16,
        fontWeight: '500',
        color: '#94a3b8',
        textAlign: 'center',
        maxWidth: 320,
        paddingHorizontal: 8,
    },
    refreshBar: {
        width: '100%',
        paddingHorizontal: 10,
        paddingTop: 10,
        paddingBottom: 8,
        backgroundColor: '#fafbfc',
        borderBottomWidth: 1,
        borderBottomColor: '#e2e8f0',
    },
    refreshButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        alignSelf: 'stretch',
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#cbd5e1',
        backgroundColor: '#ffffff',
        ...boxShadow,
    },
    refreshButtonText: {
        fontSize: 13,
        fontWeight: '800',
        color: '#0f172a',
        letterSpacing: 0.3,
    },
    footerNote: {
        marginTop: 8,
        marginBottom: 20,
        textAlign: 'center',
        fontSize: 10,
        fontWeight: '700',
        letterSpacing: 2.4,
        textTransform: 'uppercase',
        color: 'rgba(100, 116, 139, 0.85)',
    },
});
