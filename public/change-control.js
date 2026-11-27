const normalize = text => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function textLines(fragments) {
    const lines = [];
    for (const item of [...fragments].filter(item => item.text?.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
        let line = lines.find(line => Math.abs(line.y - item.y) < 3);
        if (!line) { line = { y: item.y, items: [] }; lines.push(line); }
        line.items.push(item);
    }
    return lines.map(line => {
        line.items.sort((a, b) => a.x - b.x);
        return { ...line, text: line.items.map(item => item.text).join(" ") };
    });
}

function validDate(value) {
    const compact = value.replace(/\s/g, "");
    const match = compact.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
    if (!match) return null;
    const [, day, month, year] = match.map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCDate() !== day || date.getUTCMonth() !== month - 1 || date.getUTCFullYear() !== year) return null;
    return [day, month].map(value => String(value).padStart(2, "0")).join("/") + "/" + year;
}

/** Lee solo tablas de la sección Control de cambios, conservando su página de origen. */
export function extractChangeControl(pages) {
    const records = [];
    const sourcePages = [];
    const destinations = [];
    let active = false;
    let partial = false;
    for (const [page, fragments] of [...pages].sort((a, b) => a[0] - b[0])) {
        const lines = textLines(fragments);
        // A contents entry is not a section destination. Some PDFs split the title across lines.
        const heading = lines.find((line, index) => {
            const next = lines[index + 1];
            return /control de cambios/.test(normalize(line.text)) && !/\.{3}|…|\s\d+\s*$/.test(line.text)
                || /control de$/.test(normalize(line.text)) && next && /^(?:los )?cambios$/.test(normalize(next.text)) && line.y - next.y < 24;
        });
        // Column labels may be at different heights when the header wraps.
        const versionLabel = lines.flatMap(line => line.items).find(item =>
            /^(?:versi[oó]n|revisi[oó]n)$/i.test(item.text.trim()) && (!heading || item.y < heading.y));
        const labels = versionLabel ? lines.flatMap(line => line.items).filter(item =>
            Math.abs(item.y - versionLabel.y) < 28 && (!heading || item.y < heading.y)) : [];
        const descriptionColumn = labels.find(item => /descri/i.test(item.text));
        const dateColumn = labels.find(item => /^fecha$/i.test(item.text.trim()));
        const versionColumn = versionLabel;
        const header = versionColumn && descriptionColumn && dateColumn
            ? { y: Math.min(versionColumn.y, descriptionColumn.y, dateColumn.y) } : null;
        if (heading) {
            active = true;
            sourcePages.push(page);
            destinations.push({ page, title: heading.text, location: { x: heading.items[0].x, y: heading.y + Math.max(...heading.items.map(item => item.height || 12)) + 8 } });
        }
        if (!active) continue;
        if (!header) { if (heading) partial = true; continue; }
        if (!sourcePages.includes(page)) {
            sourcePages.push(page);
            destinations.push({ page, location: { x: versionColumn.x, y: Math.max(versionColumn.y, descriptionColumn.y, dateColumn.y) + 22 } });
        }
        // Infer the body boundaries from actual cells, not the left edge of centered labels.
        const body = lines.filter(line => line.y < header.y - 4 && line.y > 45 && !(line.y < 90 && /^(?:\d+|pagina\s*\d+)$/.test(normalize(line.text))));
        const versionLimit = Math.min(descriptionColumn.x - 6, versionColumn.x + (versionColumn.width || 42) + 18);
        const anchors = body.flatMap(line => {
            const cells = line.items.filter(item => item.x >= versionColumn.x - 12 && item.x < versionLimit && /^\d{1,3}$/.test(item.text.trim()));
            return cells.length === 1 ? [{ y: line.y, x: cells[0].x, right: cells[0].x + (cells[0].width || 14), version: cells[0].text.trim(), description: [], date: [], page }] : [];
        });
        const versionRight = anchors.length ? Math.max(...anchors.map(row => row.right)) + 4 : versionLimit;
        const dateStarts = body.flatMap(line => line.items).filter(item =>
            item.x >= dateColumn.x - 45 && item.x <= dateColumn.x + 60 && /^\s*\d{1,2}\s*[/.\-]/.test(item.text));
        const dateLeft = dateStarts.length ? Math.min(...dateStarts.map(item => item.x)) - 3 : dateColumn.x - 16;
        if (!anchors.length) { partial = true; continue; }
        // Versiones y fechas suelen estar centradas verticalmente dentro de su fila.
        for (const line of body) {
            const row = anchors.reduce((best, row) => Math.abs(line.y - row.y) < Math.abs(line.y - best.y) ? row : best);
            const description = line.items.filter(item => item.x >= versionRight && item.x < dateLeft);
            const date = line.items.filter(item => item.x >= dateLeft);
            if (description.length) row.description.push(description.map(item => item.text).join(" "));
            if (date.length) row.date.push(date.map(item => item.text).join(""));
        }
        for (const row of anchors) {
            const fecha = validDate(row.date.join(""));
            const descripcion = row.description.join(" ").replace(/\s+/g, " ").trim();
            if (!fecha || !descripcion) { partial = true; continue; }
            records.push({ version: row.version.padStart(2, "0"), fecha, descripcion, page });
        }
    }
    return { records: records.sort((a, b) => Number(b.version) - Number(a.version)), sourcePages, destinations, partial };
}
