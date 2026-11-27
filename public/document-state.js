// Operaciones y metadatos compartidos; sin depender del DOM.
export class LatestOperation {
    constructor() { this.sequence = 0; this.controller = null; }
    begin() {
        this.cancel();
        this.controller = new AbortController();
        const id = this.sequence;
        return { signal: this.controller.signal, current: () => id === this.sequence };
    }
    cancel() { this.sequence++; this.controller?.abort(); this.controller = null; }
}

export function extractVersion(path = "") {
    const filename = String(path).split("/").pop();
    return filename.match(/(?:VER(?:SI[OÓ]N)?|V)[\s._-]*(\d{1,3})(?!\d)/i)?.[1].padStart(2, "0") || null;
}

export async function releaseDocument(document) {
    if (!document) return;
    // PDF.js 6 libera el documento mediante su PDFDocumentLoadingTask.
    const task = document.loadingTask || document;
    await task.destroy();
}

export function documentMetadata(document = {}, path = "", area = "") {
    const metadata = document.metadatos?.[area] || {};
    return {
        version: metadata.version ?? document.version ?? extractVersion(path),
        estado: metadata.estado ?? document.estado ?? "sin_verificar",
        fechaRevision: metadata.fechaRevision ?? document.fechaRevision ?? null,
        responsable: metadata.responsable ?? document.responsable ?? null,
        historial: metadata.historial ?? document.historial ?? [],
    };
}

export function readStored(key, fallback = null) {
    try { const value = globalThis.localStorage?.getItem(key); return value ? JSON.parse(value) : fallback; }
    catch { return fallback; }
}

export function writeStored(key, value) {
    try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
}

export const DOCUMENT_STATES = Object.freeze({
    vigente: "Vigente", reemplazado: "Reemplazado", pendiente_revision: "Pendiente de revisión",
    sin_verificar: "Vigencia por verificar",
});

export function matchesPet(pet, query) {
    const normalize = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const search = normalize(query).trim();
    if (!search) return true;
    const numberQuery = search.match(/^(?:pets?\s*[- ]?\s*)?0*(\d+)$/);
    const number = pet.nombre.match(/^\d+/)?.[0];
    if (numberQuery) return Number(numberQuery[1]) === Number(number);
    const text = normalize([pet.nombre, `PET ${String(number).padStart(3, "0")}`, `PETS ${String(number).padStart(3, "0")}`, ...Object.keys(pet.archivos)].join(" "));
    return search.split(/\s+/).every(term => text.includes(term));
}

export function isScaffoldingPet(pet) {
    return Object.entries(pet.archivos || {}).some(([key, path]) =>
        key.trim().toUpperCase() === "ANDAMIOS" ||
        /^00-PETS ANDAMIOS\//i.test(String(path).trim())
    );
}

export function petVisibleInArea(pet, area) {
    const files = pet.archivos || {};
    if (area !== "TODOS") return Object.prototype.hasOwnProperty.call(files, area);
    // Andamios vuelve a Todos, también en catálogos con la antigua exclusión.
    return isScaffoldingPet(pet) || pet.mostrarEnTodos !== false;
}

export function groupPetsForAll(pets) {
    return [
        { id: "andamios", name: "Andamios", pets: pets.filter(isScaffoldingPet) },
        { id: "otras-areas", name: "Todas las áreas", pets: pets.filter(pet => !isScaffoldingPet(pet)) }
    ].filter(group => group.pets.length);
}
