export function transientFailure(error) {
    if (error?.name === 'AbortError') return false;
    const status = Number(error?.status || error?.statusCode || error?.response?.status);
    return ![400, 404, 422].includes(status);
}

export function pause(milliseconds, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new DOMException('Cancelado', 'AbortError'));
        const abort = () => { clearTimeout(timer); reject(new DOMException('Cancelado', 'AbortError')); };
        const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, milliseconds);
        signal?.addEventListener('abort', abort, {once:true});
    });
}

export function waitForConnection(signal) {
    if (signal?.aborted) return Promise.reject(new DOMException('Cancelado', 'AbortError'));
    if (globalThis.navigator?.onLine !== false) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const clean = () => { window.removeEventListener('online', online); signal?.removeEventListener('abort', abort); };
        const online = () => { clean(); resolve(); };
        const abort = () => { clean(); reject(new DOMException('Cancelado', 'AbortError')); };
        window.addEventListener('online', online, {once:true});
        signal?.addEventListener('abort', abort, {once:true});
    });
}

export async function reconnect(task, {signal, attempts = 3, onRetry, wait = pause, ready = waitForConnection} = {}) {
    for (let attempt = 0; attempt < attempts; attempt++) {
        await ready(signal);
        if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
        try { return await task(attempt); }
        catch (error) {
            if (signal?.aborted || !transientFailure(error) || attempt + 1 === attempts) throw error;
            onRetry?.(attempt + 1);
            await wait(1000 * 2 ** attempt, signal);
        }
    }
}

export function resumeRecord(value) {
    if (!value || !['pets','fds','manuales'].includes(value.bucket) || typeof value.path !== 'string' || !value.path
        || typeof value.nombre !== 'string' || !Number.isInteger(value.page) || value.page < 1) return null;
    return value;
}
