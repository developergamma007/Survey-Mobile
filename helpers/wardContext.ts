import * as Linking from 'expo-linking';

/** Ward name baked in at APK build time (one ward per build/link). */
export function getWardNameFromEnv(): string {
    return String(process.env.EXPO_PUBLIC_WARD_NAME || '').trim();
}

export function normalizeWardQueryParam(raw: string | null | undefined): string {
    let value = String(raw ?? '').trim();
    for (let i = 0; i < 3; i += 1) {
        try {
            const decoded = decodeURIComponent(value);
            if (decoded === value) break;
            value = decoded.trim();
        } catch {
            break;
        }
    }
    return value.replace(/\s+/g, ' ').trim();
}

export function parseWardFromUrl(url: string | null | undefined): string {
    if (!url) return '';
    try {
        const parsed = Linking.parse(url);
        const raw = parsed.queryParams?.ward;
        if (Array.isArray(raw)) return normalizeWardQueryParam(String(raw[0] || ''));
        return normalizeWardQueryParam(String(raw || ''));
    } catch {
        return '';
    }
}

export function findWardByLinkedName<T extends { ward_name_en: string; assembly_no?: number | null }>(
    wards: T[],
    linkedName: string
): T | undefined {
    const target = normalizeWardQueryParam(linkedName).toLowerCase();
    if (!target) return undefined;
    return wards.find((ward) => ward.ward_name_en.trim().replace(/\s+/g, ' ').toLowerCase() === target);
}

export function validateSurveyorWardScope(
    form: { assembly: string; assemblyNo: number; gbaWard: string; gbaWardId: number },
    options?: { wardFieldEnabled?: boolean },
): string | null {
    const wardEnabled = options?.wardFieldEnabled ?? true;
    if (!wardEnabled) return null;
    if (!form.assemblyNo || form.assemblyNo <= 0 || !form.assembly.trim()) {
        return 'Select an assembly before starting or submitting the survey.';
    }
    const ward = form.gbaWard.trim();
    if (!ward || form.gbaWardId <= 0) {
        return 'Select a ward in that assembly before starting or submitting the survey.';
    }
    return null;
}

export function validateSurveyorBoothScope(
    form: { pollingStationId: number; pollingStationName?: string },
    options: {
        pollingStationEnabled?: boolean;
        boothsAvailable: number;
        allowManualWhenNoBooths?: boolean;
        boothsLoading?: boolean;
    },
): string | null {
    const enabled = options.pollingStationEnabled ?? true;
    if (!enabled) return null;
    if (options.boothsLoading) {
        return 'Loading polling stations for this ward…';
    }
    const count = options.boothsAvailable;
    if (count > 0) {
        if (!form.pollingStationId || form.pollingStationId <= 0) {
            return 'Select a polling station (booth) from the list for this ward.';
        }
        return null;
    }
    if (options.allowManualWhenNoBooths) {
        const name = String(form.pollingStationName ?? '').trim();
        if (!name) {
            return 'No booths are imported for this ward yet. Enter a polling station name, or ask admin to import booths from Excel in Survey Flow.';
        }
        return null;
    }
    return 'No polling stations are loaded for this ward. Ask admin to import booths from Excel in Survey Flow (column A: PART NO, column B: BOOTH_NAME), then try again.';
}

export async function resolveInitialWardName(): Promise<string> {
    const fromEnv = getWardNameFromEnv();
    if (fromEnv) return fromEnv;
    try {
        const initial = await Linking.getInitialURL();
        const fromUrl = parseWardFromUrl(initial);
        if (fromUrl) return fromUrl;
    } catch {
        /* ignore */
    }
    return '';
}
