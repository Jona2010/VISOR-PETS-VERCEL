(() => {
    const splash = document.getElementById("initialSplash");
    if (!splash) return;
    const retryKey = "visor-startup-retries-v1";
    let finished = false, recovering = false, timer;
    const readAttempts = () => {
        try {
            const record = JSON.parse(sessionStorage.getItem(retryKey));
            return record && Date.now() - record.at < 10 * 60 * 1000 ? record.count : 0;
        } catch { return 2; } // Sin almacenamiento no se arriesga un ciclo de recargas.
    };
    function showMessage(title, message, manual = false) {
        splash.replaceChildren();
        const panel = document.createElement("div");
        panel.style.cssText = "max-width:420px;padding:24px;text-align:center;font-family:Arial,sans-serif;color:#183152";
        panel.setAttribute("role", "status");
        const heading = document.createElement("h2"); heading.textContent = title;
        const detail = document.createElement("p"); detail.textContent = message;
        panel.append(heading, detail);
        if (manual) {
            const retry = document.createElement("button");
            retry.type = "button"; retry.textContent = "Reintentar";
            retry.style.cssText = "min-height:44px;padding:10px 20px;border:0;border-radius:8px;background:#007d6c;color:white;cursor:pointer";
            retry.addEventListener("click", () => {
                try { sessionStorage.removeItem(retryKey); } catch {}
                location.reload();
            });
            panel.append(retry);
        }
        splash.append(panel);
    }
    function recover() {
        clearTimeout(timer);
        if (finished || splash.classList.contains("hide")) return;
        recovering = true;
        if (document.hidden) return;
        if (navigator.onLine === false) {
            showMessage("Esperando conexión", "Continuaremos automáticamente cuando vuelva la conexión.");
            return;
        }
        const count = readAttempts();
        if (count >= 2) {
            showMessage("No se pudo abrir la biblioteca", "No logramos restablecer la conexión automáticamente. Puedes volver a intentarlo.", true);
            return;
        }
        showMessage("Reconectando…", "Estamos intentando abrir la biblioteca nuevamente.");
        timer = setTimeout(() => {
            if (finished) return;
            if (document.hidden || navigator.onLine === false) return;
            try { sessionStorage.setItem(retryKey, JSON.stringify({count:count + 1,at:Date.now()})); }
            catch { showMessage("No se pudo abrir la biblioteca", "Puedes volver a intentarlo.", true); return; }
            location.reload();
        }, 1500);
    }
    function arm() {
        clearTimeout(timer);
        if (!finished && !document.hidden && navigator.onLine !== false) timer = setTimeout(recover, 20000);
    }
    const observer = new MutationObserver(() => {
        if (!splash.classList.contains("hide")) return;
        finished = true; clearTimeout(timer); observer.disconnect();
        try { sessionStorage.removeItem(retryKey); } catch {}
    });
    observer.observe(splash, {attributes:true,attributeFilter:["class"]});
    document.addEventListener("visibilitychange", () => {
        if (finished) return;
        if (document.hidden) clearTimeout(timer);
        else recovering ? recover() : arm();
    });
    window.addEventListener("offline", () => { if (!finished) { clearTimeout(timer); showMessage("Esperando conexión", "Continuaremos automáticamente cuando vuelva la conexión."); } });
    window.addEventListener("online", () => { if (!finished) recovering ? recover() : arm(); });
    window.addEventListener("app-startup-failed", recover);
    arm();
    import("./visor.js?v=51").catch(error => {
        console.error("No se pudo iniciar el visor:", error);
        recover();
    });
})();
