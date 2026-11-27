(() => {
    const splash = document.getElementById("initialSplash");
    if (!splash) return;

    function showStartupError(message) {
        if (splash.classList.contains("hide")) return;
        splash.replaceChildren();
        const panel = document.createElement("div");
        panel.style.cssText = "max-width:420px;padding:24px;text-align:center;font-family:Arial,sans-serif;color:#183152";
        panel.setAttribute("role", "alert");
        const title = document.createElement("h2");
        title.textContent = "No se pudo abrir la biblioteca";
        const detail = document.createElement("p");
        detail.textContent = message;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Reintentar";
        retry.style.cssText = "min-height:44px;padding:10px 20px;border:0;border-radius:8px;background:#007d6c;color:white;cursor:pointer";
        retry.addEventListener("click", () => location.reload());
        panel.append(title, detail, retry);
        splash.append(panel);
    }

    const timeout = setTimeout(() => {
        observer.disconnect();
        showStartupError("La carga está tardando demasiado. Comprueba tu conexión e inténtalo nuevamente.");
    }, 20000);
    const observer = new MutationObserver(() => {
        if (splash.classList.contains("hide")) {
            clearTimeout(timeout);
            observer.disconnect();
        }
    });
    observer.observe(splash, { attributes: true, attributeFilter: ["class"] });

    import("./visor.js?v=47").catch(error => {
        clearTimeout(timeout);
        observer.disconnect();
        console.error("Error al cargar el visor:", error);
        showStartupError("No se pudieron cargar los archivos del visor. Revisa que la actualización se haya subido completa y vuelve a intentarlo.");
    });
})();
