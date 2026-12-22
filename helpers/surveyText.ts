export type QuestionFieldType = 'choice' | 'text' | 'mixed';

export type ParsedQuestionConfig =
    | { type: 'choice'; options: string[] }
    | { type: 'text'; fields: string[] }
    | { type: 'mixed'; options: string[]; fields: string[] };

export const MIXED_CHOICE_KEY = '__choice';

export function splitQuestionText(text: string): {
    primary: string;
    secondary: string | null;
    fieldKey: string | null;
} {
    const trimmed = String(text || '').trim();
    if (!trimmed) return { primary: '', secondary: null, fieldKey: null };

    const parts = trimmed.split('|').map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 3) {
        const fieldKey = parts[parts.length - 1];
        const secondary = parts[parts.length - 2];
        const primary = parts.slice(0, -2).join(' | ');
        return { primary, secondary, fieldKey };
    }
    if (parts.length === 2) return { primary: parts[0], secondary: parts[1], fieldKey: null };
    return { primary: trimmed, secondary: null, fieldKey: null };
}

export function questionAnswerKey(text: string): string {
    return splitQuestionText(text).fieldKey || text;
}

export function parseQuestionConfig(options: string | string[] | null | undefined): ParsedQuestionConfig {
    if (Array.isArray(options)) {
        return { type: 'choice', options: options.map((opt) => String(opt).trim()).filter(Boolean) };
    }

    const raw = String(options || '').trim();
    if (!raw) return { type: 'choice', options: [] };

    if (raw.startsWith('{')) {
        try {
            const parsed = JSON.parse(raw) as { type?: string; fields?: string[]; values?: string[] };
            const fields = Array.isArray(parsed.fields)
                ? parsed.fields.map((field) => String(field).trim()).filter(Boolean)
                : [];
            const values = Array.isArray(parsed.values)
                ? parsed.values.map((value) => String(value).trim()).filter(Boolean)
                : [];
            if (parsed.type === 'mixed') {
                return { type: 'mixed', options: values, fields };
            }
            if (parsed.type === 'text' && Array.isArray(parsed.fields)) {
                return { type: 'text', fields };
            }
            if (parsed.type === 'choice' && Array.isArray(parsed.values)) {
                return { type: 'choice', options: values };
            }
        } catch {
            // Fall through to legacy comma-separated options.
        }
    }

    return {
        type: 'choice',
        options: raw.split(',').map((opt) => opt.trim()).filter(Boolean),
    };
}

export function questionHasChoice(config: ParsedQuestionConfig): boolean {
    return config.type === 'choice' || config.type === 'mixed';
}

export function questionHasText(config: ParsedQuestionConfig): boolean {
    return config.type === 'text' || config.type === 'mixed';
}

export function questionChoiceOptions(config: ParsedQuestionConfig): string[] {
    return config.type === 'choice' || config.type === 'mixed' ? config.options : [];
}

export function questionTextFields(config: ParsedQuestionConfig): string[] {
    return config.type === 'text' || config.type === 'mixed' ? config.fields : [];
}

export function serializeChoiceQuestion(options: string[]): string {
    return JSON.stringify({
        type: 'choice',
        values: options.map((opt) => opt.trim()).filter(Boolean),
    });
}

export function serializeTextQuestion(fields: string[]): string {
    return JSON.stringify({
        type: 'text',
        fields: fields.map((field) => field.trim()).filter(Boolean),
    });
}

export function serializeQuestionConfig(
    useChoice: boolean,
    useText: boolean,
    options: string[],
    fields: string[],
): string {
    if (useChoice && useText) {
        return JSON.stringify({
            type: 'mixed',
            values: options.map((opt) => opt.trim()).filter(Boolean),
            fields: fields.map((field) => field.trim()).filter(Boolean),
        });
    }
    if (useText) return serializeTextQuestion(fields);
    return serializeChoiceQuestion(options);
}

export function sortQuestionsByGivenOrder<T extends { id?: number; sort_order?: number | null }>(
    questions: T[],
): T[] {
    return questions
        .map((question, index) => ({ question, index }))
        .sort((left, right) => {
            const leftOrder = left.question.sort_order;
            const rightOrder = right.question.sort_order;
            if (leftOrder != null && rightOrder != null && leftOrder !== rightOrder) {
                return leftOrder - rightOrder;
            }
            if (leftOrder != null && rightOrder == null) return -1;
            if (leftOrder == null && rightOrder != null) return 1;
            const leftId = left.question.id ?? left.index;
            const rightId = right.question.id ?? right.index;
            if (leftId !== rightId) return leftId - rightId;
            return left.index - right.index;
        })
        .map(({ question }) => question);
}

function parseAnswerObject(raw: string | undefined): Record<string, unknown> | null {
    if (!raw) return null;
    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
        }
    } catch {
        return null;
    }
    return null;
}

export function isMixedStoredAnswer(raw: string | undefined): boolean {
    const parsed = parseAnswerObject(raw);
    return Boolean(parsed && MIXED_CHOICE_KEY in parsed);
}

export function readMixedChoice(raw: string | undefined): string {
    const parsed = parseAnswerObject(raw);
    if (parsed && MIXED_CHOICE_KEY in parsed) {
        return String(parsed[MIXED_CHOICE_KEY] ?? '').trim();
    }
    if (!raw) return '';
    if (raw.startsWith('{') || raw.startsWith('[')) return '';
    return raw;
}

export function readTextAnswerMap(raw: string | undefined): Record<string, string> {
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as Record<string, unknown>;
            if (Array.isArray(record.__rows)) {
                const first = record.__rows[0];
                if (first && typeof first === 'object') {
                    return Object.fromEntries(
                        Object.entries(first as Record<string, unknown>).map(([key, value]) => [key, String(value ?? '')]),
                    );
                }
            }
            const out: Record<string, string> = {};
            for (const [key, value] of Object.entries(record)) {
                if (key === MIXED_CHOICE_KEY || key === '__rows') continue;
                out[key] = String(value ?? '');
            }
            return out;
        }
    } catch {
        return { response: raw };
    }
    return {};
}

export function writeTextAnswer(
    answers: Record<string, string>,
    questionText: string,
    field: string,
    value: string,
): Record<string, string> {
    const existing = readTextAnswerMap(answers[questionText]);
    existing[field] = value;
    return { ...answers, [questionText]: JSON.stringify(existing) };
}

export function writeMixedAnswer(choice: string, fields: Record<string, string>): string {
    return JSON.stringify({ [MIXED_CHOICE_KEY]: choice, ...fields });
}

export function formatStoredAnswer(raw: string): string {
    if (!raw) return '';
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const record = parsed as Record<string, unknown>;
            const choice = MIXED_CHOICE_KEY in record ? String(record[MIXED_CHOICE_KEY] ?? '').trim() : '';
            const parts: string[] = [];
            if (choice) parts.push(choice);
            if (Array.isArray(record.__rows)) {
                const rows = (record.__rows as Array<Record<string, string>>)
                    .map((row) =>
                        Object.entries(row)
                            .filter(([, value]) => value)
                            .map(([key, value]) => (key === '__value' ? value : `${key}: ${value}`))
                            .join(', '),
                    )
                    .filter(Boolean);
                if (rows.length) parts.push(rows.join(' | '));
            } else {
                const fields = Object.entries(record)
                    .filter(([key, value]) => key !== MIXED_CHOICE_KEY && key !== '__rows' && value)
                    .map(([key, value]) => (key === 'response' || key === '__value' ? String(value) : `${key}: ${value}`));
                if (fields.length) parts.push(fields.join(' | '));
            }
            return parts.join(' | ') || raw;
        }
        if (Array.isArray(parsed)) {
            return parsed.map((entry) => String(entry)).filter(Boolean).join(' | ');
        }
    } catch {
        return raw;
    }
    return raw;
}
