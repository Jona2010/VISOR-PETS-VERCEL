export function groupInviteUrl(value = '') {
    if (!String(value).trim()) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.hostname !== 'chat.whatsapp.com' || url.port || url.username || url.password
            || !/^\/[A-Za-z0-9_-]{10,128}\/?$/.test(url.pathname)) return null;
        return url.origin + url.pathname.replace(/\/$/, '');
    } catch { return null; }
}

export async function loadRequestSettings() {
    try {
        const response = await fetch('./app-settings.json');
        if (!response.ok) throw new Error('Configuración de solicitudes no disponible');
        const settings = await response.json();
        return { groupName: String(settings.whatsappGroupName || 'Requerimientos'),
            groupUrl: groupInviteUrl(settings.whatsappGroupUrl) };
    } catch {
        // La consulta y la copia siguen disponibles si falta la configuración opcional.
        return { groupName: 'Requerimientos', groupUrl: null };
    }
}
