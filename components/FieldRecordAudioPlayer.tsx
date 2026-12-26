import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  LayoutChangeEvent,
  PanResponder,
} from 'react-native';
import { Audio } from 'expo-av';
import * as SecureStore from 'expo-secure-store';
import { Ionicons } from '@expo/vector-icons';
import { premium } from '../constants/premiumTheme';
import { prepareSurveyAudioForPlayback } from '../helpers/surveyAudioPlayback';
import { claimFieldAudioPlayback, releaseFieldAudioPlayback } from '../helpers/fieldAudioSession';

type Props = {
  surveyId: number;
  hasAudio: boolean;
  /** Survey session length (seconds) until file duration is known. */
  fallbackDurationSec?: number | null;
};

function formatTime(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function FieldRecordAudioPlayer({ surveyId, hasAudio, fallbackDurationSec = null }: Props) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const loadingRef = useRef(false);
  const localUriRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [trackWidth, setTrackWidth] = useState(1);
  const [error, setError] = useState(false);
  const trackWidthRef = useRef(1);
  const seekToRatioRef = useRef<(ratio: number) => void>(() => {});

  const hintDurationMs =
    fallbackDurationSec != null && fallbackDurationSec > 0 ? fallbackDurationSec * 1000 : 0;
  const timelineDurationMs = Math.max(durationMs, hintDurationMs, positionMs);

  const pauseSelf = useCallback(async () => {
    const sound = soundRef.current;
    if (sound) {
      try {
        const status = await sound.getStatusAsync();
        if (status.isLoaded && status.isPlaying) {
          await sound.pauseAsync();
        }
      } catch {
        /* ignore */
      }
    }
    setPlaying(false);
  }, []);

  const unload = useCallback(async () => {
    try {
      const sound = soundRef.current;
      if (sound) {
        await sound.stopAsync();
        await sound.unloadAsync();
      }
    } catch {
      /* ignore */
    } finally {
      soundRef.current = null;
      setPlaying(false);
      setPositionMs(0);
      setDurationMs(0);
    }
  }, []);

  useEffect(() => () => {
    releaseFieldAudioPlayback(surveyId);
    unload();
  }, [surveyId, unload]);

  const ensureLoaded = useCallback(async (): Promise<Audio.Sound> => {
    if (soundRef.current) return soundRef.current;

    const token = await SecureStore.getItemAsync('token');
    if (!token) throw new Error('Not authenticated');

    let localUri = localUriRef.current;
    if (!localUri) {
      localUri = await prepareSurveyAudioForPlayback(surveyId, token);
      localUriRef.current = localUri;
    }

    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });

    const { sound } = await Audio.Sound.createAsync(
      { uri: localUri },
      { shouldPlay: false, progressUpdateIntervalMillis: 250 }
    );

    sound.setOnPlaybackStatusUpdate((status) => {
      if (!status.isLoaded) return;
      const nextPosition = status.positionMillis ?? 0;
      const nextDuration = status.durationMillis ?? 0;
      setPositionMs(nextPosition);
      setDurationMs((prev) => Math.max(prev, nextDuration, nextPosition));
      if (status.didJustFinish) {
        setPlaying(false);
        setPositionMs(0);
        releaseFieldAudioPlayback(surveyId);
      }
      setPlaying(status.isPlaying);
    });

    soundRef.current = sound;
    return sound;
  }, [surveyId]);

  const loadAndPlay = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(false);
    try {
      const sound = await ensureLoaded();
      claimFieldAudioPlayback(surveyId, pauseSelf);
      await sound.playAsync();
      setPlaying(true);
    } catch (err) {
      setError(true);
      localUriRef.current = null;
      await unload();
      const detail = err instanceof Error ? err.message : 'Unknown error';
      if (__DEV__) console.warn('Audio playback failed:', detail);
      Alert.alert(
        'Playback failed',
        detail.includes('download') || detail.includes('Download')
          ? 'Could not download this recording. Check your connection and try again.'
          : 'Could not load this recording. It may be in an unsupported format or missing on the server.'
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [ensureLoaded, unload, surveyId, pauseSelf]);

  const togglePlay = async () => {
    const sound = soundRef.current;
    if (!sound) {
      await loadAndPlay();
      return;
    }
    const status = await sound.getStatusAsync();
    if (!status.isLoaded) {
      await loadAndPlay();
      return;
    }
    if (status.isPlaying) {
      await sound.pauseAsync();
      setPlaying(false);
      releaseFieldAudioPlayback(surveyId);
    } else {
      claimFieldAudioPlayback(surveyId, pauseSelf);
      await sound.playAsync();
      setPlaying(true);
    }
  };

  const seekToRatio = useCallback(async (ratio: number) => {
    const sound = soundRef.current;
    if (!sound) return;
    try {
      const status = await sound.getStatusAsync();
      if (!status.isLoaded) return;
      const dur = status.durationMillis ?? timelineDurationMs;
      if (dur <= 0) return;
      const clamped = Math.min(1, Math.max(0, ratio));
      const nextMs = clamped * dur;
      await sound.setPositionAsync(nextMs);
      setPositionMs(nextMs);
      if (status.durationMillis && status.durationMillis > 0) {
        setDurationMs(status.durationMillis);
      }
    } catch {
      /* ignore seek errors */
    }
  }, [timelineDurationMs]);

  seekToRatioRef.current = seekToRatio;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => Boolean(soundRef.current),
        onMoveShouldSetPanResponder: () => Boolean(soundRef.current),
        onPanResponderGrant: (e) => {
          const w = Math.max(trackWidthRef.current, 1);
          void seekToRatioRef.current(e.nativeEvent.locationX / w);
        },
        onPanResponderMove: (e) => {
          const w = Math.max(trackWidthRef.current, 1);
          void seekToRatioRef.current(e.nativeEvent.locationX / w);
        },
      }),
    [],
  );

  if (!hasAudio) {
    return (
      <View style={styles.silentBadge}>
        <Text style={styles.silentText}>SILENT</Text>
      </View>
    );
  }

  const progress = timelineDurationMs > 0 ? positionMs / timelineDurationMs : 0;
  const totalLabel =
    durationMs > 0
      ? formatTime(durationMs)
      : hintDurationMs > 0
        ? formatTime(hintDurationMs)
        : '—';

  return (
    <View style={styles.wrap}>
      <Pressable
        style={[styles.playBtn, playing && styles.playBtnActive]}
        onPress={togglePlay}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator size="small" color={playing ? '#fff' : premium.login.emeraldDark} />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={14} color={playing ? '#fff' : '#4338CA'} />
        )}
      </Pressable>
      <View style={styles.trackCol}>
        <Pressable
          style={styles.track}
          onLayout={(e: LayoutChangeEvent) => {
            const w = e.nativeEvent.layout.width;
            trackWidthRef.current = w;
            setTrackWidth(w);
          }}
          onPress={(e) => {
            if (!soundRef.current) return;
            void seekToRatio(e.nativeEvent.locationX / Math.max(trackWidth, 1));
          }}
          {...panResponder.panHandlers}
        >
          <View style={[styles.trackFill, { width: `${progress * 100}%` }]} />
        </Pressable>
        <Text style={styles.timeText}>
          {loading ? 'Loading…' : `${formatTime(positionMs)} / ${totalLabel}`}
        </Text>
      </View>
      {error ? (
        <Pressable onPress={() => void togglePlay()} hitSlop={8}>
          <Text style={styles.errorText}>!</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 200, flex: 1 },
  silentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  silentText: { fontSize: 9, fontWeight: '800', color: '#94A3B8', letterSpacing: 0.5 },
  playBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtnActive: { backgroundColor: '#4338CA', borderColor: '#4338CA' },
  trackCol: { flex: 1, minWidth: 120 },
  track: {
    height: 8,
    borderRadius: 3,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  trackFill: { height: '100%', backgroundColor: '#6366F1', borderRadius: 3 },
  timeText: { fontSize: 9, color: '#94A3B8', marginTop: 2, fontWeight: '600' },
  errorText: { color: '#DC2626', fontWeight: '800' },
});