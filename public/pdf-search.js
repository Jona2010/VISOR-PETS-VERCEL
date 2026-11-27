// One normalized stream per page, with a map back to the original PDF fragments.
// Each occurrence is counted once, even when PDF.js splits words into text items.
export function normalizeSearch(value) {
    return String(value).normalize('NFKD').replace(/\p{M}/gu, '')
        .replace(/\u00ad/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function searchPdfFragments(fragments, query, { wholeWord = false } = {}) {
    const needle = normalizeSearch(query);
    if (!needle) return [];
    let original = '';
    const sources = [];
    for (let index = 0; index < fragments.length; index++) {
        const fragment = fragments[index];
        const raw = String(fragment.text || '');
        const previous = fragments[index - 1];
        if (previous && original) {
            const sameLine = Math.abs(previous.y - fragment.y) < Math.max(2, Math.min(previous.height, fragment.height) * .35);
            const gap = fragment.x - (previous.x + previous.width);
            const joined = sameLine && gap >= -1 && gap < Math.max(.5, previous.height * .08);
            if (!sameLine && /[\p{L}]-$/u.test(original) && /^\p{L}/u.test(raw)) {
                original = original.slice(0, -1);
                sources.pop();
            } else if (!joined && !/\s$/.test(original) && !/^\s/.test(raw)) {
                original += ' ';
                sources.push(null);
            }
        }
        for (let offset = 0; offset < raw.length; offset++) {
            original += raw[offset];
            sources.push({ index, offset });
        }
    }
    let normalized = '';
    const map = [];
    for (let offset = 0; offset < original.length; offset++) {
        const chars = original[offset].normalize('NFKD').replace(/\p{M}/gu, '').replace(/\u00ad/g, '').toLowerCase();
        for (const char of chars) {
            const next = /\s/.test(char) ? ' ' : char;
            if (next === ' ' && normalized.endsWith(' ')) continue;
            normalized += next;
            map.push(offset);
        }
    }
    const results = [];
    const word = char => !!char && /[\p{L}\p{N}_]/u.test(char);
    for (let start = normalized.indexOf(needle); start >= 0; start = normalized.indexOf(needle, start + needle.length)) {
        const end = start + needle.length;
        if (wholeWord && (word(normalized[start - 1]) || word(normalized[end]))) continue;
        const rawStart = map[start];
        const rawEnd = map[end - 1] + 1;
        const parts = new Map();
        for (let offset = rawStart; offset < rawEnd; offset++) {
            const source = sources[offset];
            if (!source) continue;
            const part = parts.get(source.index) || { start: source.offset, end: source.offset + 1 };
            part.end = source.offset + 1;
            parts.set(source.index, part);
        }
        const matchedItems = [...parts].map(([fragmentIndex, range]) => {
            const fragment = fragments[fragmentIndex];
            const length = Math.max(1, fragment.text.length);
            return { fragmentIndex, term: needle,
                x: fragment.x + fragment.width * range.start / length,
                y: fragment.y, width: fragment.width * (range.end - range.start) / length,
                height: fragment.height };
        });
        if (!matchedItems.length) continue;
        const left = Math.max(0, rawStart - 65);
        const right = Math.min(original.length, rawEnd + 85);
        const prefix = left ? '…' : '';
        results.push({ ...matchedItems[0], index: matchedItems[0].fragmentIndex,
            endIndex: matchedItems.at(-1).fragmentIndex,
            text: prefix + original.slice(left, right) + (right < original.length ? '…' : ''),
            previewStart: prefix.length + rawStart - left,
            previewEnd: prefix.length + rawEnd - left,
            matchedItems, matchType: 'exact' });
    }
    return results;
}

export function searchPreviewHtml(match) {
    const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
    const text = match.preview || match.text || '';
    if (!Number.isInteger(match.previewStart)) return escape(text);
    return escape(text.slice(0, match.previewStart)) + '<mark>' +
        escape(text.slice(match.previewStart, match.previewEnd)) + '</mark>' + escape(text.slice(match.previewEnd));
}
