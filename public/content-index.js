import { extractChangeControl } from "./change-control.js?v=47";
// El índice conserva los títulos y páginas reales; no agrega secciones ficticias.
const normalize = title => String(title).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export function buildContentIndex(sections = [], steps = [], bookmarks = []) {
    const source = bookmarks.length ? bookmarks : [
        ...sections.map(section => ({ title: section.title, page: section.page, level: 1 })),
        ...steps.map(step => ({ title: step.title, page: step.page, level: step.level, taskId: step.id }))
    ];
    const seen = new Set();
    return source.flatMap((item, order) => {
        const title = String(item.title || '').replace(/\s+/g, ' ').trim();
        const page = Number(item.page);
        if (!title || !Number.isInteger(page) || page < 1) return [];
        const key = `${normalize(title)}:${page}`;
        if (seen.has(key)) return [];
        seen.add(key);
        const code = title.match(/^(\d+(?:\.\d+)*)(?:\.|\))?\s+/)?.[1];
        const level = bookmarks.length ? item.level : code ? code.split('.').length : (sections.length ? Math.max(2, item.level || 2) : item.level || 1);
        return [{ ...item, id: `toc-${order}`, title, page, level: Math.min(4, Math.max(1, level)), code, order }];
    }).sort((a, b) => {
        if (bookmarks.length) return a.order - b.order;
        if (a.page !== b.page) return a.page - b.page;
        if (a.code && b.code) return a.code.localeCompare(b.code, 'es', { numeric: true });
        return a.order - b.order;
    });
}

export async function readPdfBookmarks(doc) {
    const roots = await doc.getOutline();
    const entries = [];
    async function visit(nodes, level) {
        for (const node of nodes || []) {
            if (entries.length >= 500) return;
            const destination = typeof node.dest === 'string' ? await doc.getDestination(node.dest) : node.dest;
            if (Array.isArray(destination) && destination[0] != null) {
                const reference = destination[0];
                const index = Number.isInteger(reference) ? reference : await doc.getPageIndex(reference);
                if (index >= 0 && index < doc.numPages) {
                    const type = destination[1]?.name;
                    const y = type === 'XYZ' ? destination[3] : ['FitH', 'FitBH'].includes(type) ? destination[2] : type === 'FitR' ? destination[5] : null;
                    const x = type === 'XYZ' || type === 'FitR' ? destination[2] : 0;
                    entries.push({ title: node.title, page: index + 1, level,
                        location: Number.isFinite(y) ? {page:index + 1, x:Number.isFinite(x) ? x : 0, y} : null });
                }
            }
            await visit(node.items, level + 1);
        }
    }
    await visit(roots, 1);
    return entries;
}

const headingText = value => normalize(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function locateHeading(entry, fragments = []) {
    const target = headingText(entry.title);
    if (!target) return null;
    // PDF usa el origen inferior izquierdo; ordenar de arriba hacia abajo.
    const lines = [];
    for (const fragment of [...fragments].filter(item => item.text?.trim()).sort((a,b) => b.y - a.y || a.x - b.x)) {
        let line = lines.find(item => Math.abs(item.y - fragment.y) <= 3);
        if (!line) { line = {y:fragment.y, fragments:[]}; lines.push(line); }
        line.fragments.push(fragment);
    }
    for (const line of lines) {
        line.fragments.sort((a,b) => a.x - b.x);
        line.text = line.fragments.map(item => item.text).join(' ');
    }
    let best = null;
    for (let i = 0; i < lines.length; i++) {
        for (let length = 1; length <= 3 && i + length <= lines.length; length++) {
            const candidate = lines.slice(i, i + length);
            // No unir líneas separadas por un gran espacio de la página.
            if (candidate.some((line,j) => j && candidate[j-1].y - line.y > 38)) break;
            const text = headingText(candidate.map(line => line.text).join(' '));
            const score = text === target ? 100 : text.startsWith(target + ' ') ? 85 : 0;
            if (!score || (best && score <= best.score)) continue;
            const first = candidate[0].fragments;
            best = { score, page:entry.page, x:Math.min(...first.map(item => item.x)),
                y:Math.max(...first.map(item => item.y + Math.abs(item.height || item.fontSize || 10))) };
        }
    }
    if (!best) return null;
    const {score, ...location} = best;
    return location;
}

export function attachHeadingLocations(entries, fragmentsByPage) {
    return entries.map(entry => ({...entry, location: entry.location || locateHeading(entry, fragmentsByPage?.get(entry.page) || [])}));
}

export function activeHeadingId(positions, scrollTop, selectedId = null, offset = 32) {
    const eligible = positions.filter(item => Number.isFinite(item.top) && item.top <= scrollTop + offset)
        .sort((a,b) => a.top - b.top);
    if (!eligible.length) return null;
    const lastTop = eligible.at(-1).top;
    const tied = eligible.filter(item => Math.abs(item.top - lastTop) < 1);
    return tied.find(item => item.id === selectedId)?.id || tied[0].id;
}

// Complete an inferred index or an incomplete set of PDF bookmarks from a real heading.
// A parsed table is not required: the section can still be opened and read in the PDF.
export function includeChangeControl(entries, fragmentsByPage = new Map()) {
    const destination = extractChangeControl(fragmentsByPage).destinations.find(item => item.title);
    if (!destination) return entries;
    const matchesTitle = entry => /control\s+de\s+cambios/i.test(normalize(entry.title));
    const existing = entries.find(matchesTitle);
    const number = destination.title.match(/^\s*(\d+)\s*[.)]/)?.[1];
    const entry = {
        ...existing,
        id: existing?.id || 'toc-change-control',
        title: number ? `${number}. CONTROL DE CAMBIOS` : 'CONTROL DE CAMBIOS',
        level: 1, page: destination.page, location: destination.location,
        code: number, order: existing?.order ?? entries.length
    };
    return [...entries.filter(item => !matchesTitle(item)), entry].sort((a,b) =>
        a.page - b.page || (a.location && b.location ? b.location.y - a.location.y : a.order - b.order));
}
