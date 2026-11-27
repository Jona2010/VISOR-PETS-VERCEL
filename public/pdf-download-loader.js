export class PDFDownloadLoader {
    constructor() {
        this.el = document.getElementById('pdfDownloadLoader');
        this.petName = document.getElementById('downloadPetName');
        this.area = document.getElementById('downloadArea');
        this.fill = document.getElementById('downloadFill');
        this.percentage = document.getElementById('downloadPercentage');
        this.size = document.getElementById('downloadSize');
        this.speed = document.getElementById('downloadSpeed');
        this.petCode = document.getElementById('downloadPetCode');
        this.petTitle = document.getElementById('downloadPetTitle');
        this.library = document.getElementById('downloadLibrary');
        
        this.isActive = false;
        this.startTime = 0;
        this.loadedBytes = 0;
        this.totalBytes = 0;
        this.lastUpdate = 0;
    }
    
    show(pet) {
        this.isActive = true;
        this.el.dataset.state = "connecting";
        this.library.textContent = {pets:"PETS", fds:"FDS", manuales:"MANUALES"}[pet.library] || "PDF";
        this.startTime = Date.now();
        this.loadedBytes = 0;
        this.totalBytes = 0;
        this.lastUpdate = 0;

        // =========================================================
        // 📍 ASEGURAR QUE EL LOADER PERTENEZCA AL VIEWER
        // =========================================================

        const viewerContainer = document.getElementById("viewerContainer");

        if (viewerContainer && this.el) {

            // Si el loader está fuera del visor,
            // moverlo dentro del contenedor correcto.
            if (this.el.parentElement !== viewerContainer) {
                viewerContainer.appendChild(this.el);
            }
        }

        // =========================================================
        // 📝 CONFIGURAR INFORMACIÓN
        // =========================================================

        this.petName.textContent =
            pet.name || 'Cargando PDF...';

        this.area.textContent =
            pet.area || '--';

        this.petCode.textContent =
            pet.code || 'PDF';

        this.petTitle.textContent =
            pet.title || 'Conectando con el documento…';

        this.fill.style.width = '0%';

        // IMPORTANTE:
        // eliminar cualquier color inline dejado por error()
        this.fill.style.background = '';

        this.percentage.textContent = '—';

        this.size.textContent =
            'Esperando documento…';

        this.speed.textContent =
            '-- KB/s';

        // =========================================================
        // 📐 LOADER = TODA EL ÁREA DEL VISOR
        // =========================================================

        this.el.style.display = 'flex';

        this.el.style.position = 'absolute';

        this.el.style.inset = '0';

        this.el.style.width = '100%';

        this.el.style.height = '100%';

        this.el.style.margin = '0';

        this.el.style.padding = '0';

        this.el.style.alignItems = 'center';

        this.el.style.justifyContent = 'center';

        this.el.style.zIndex = '999';

        this.el.style.flex = 'none';

        this.el.style.pointerEvents = 'auto';

        // =========================================================
        // 🖥️ OVERLAY
        // =========================================================

        const overlay =
            this.el.querySelector('.pdf-download-overlay');

        if (overlay) {

            overlay.style.position = 'absolute';

            overlay.style.inset = '0';

            overlay.style.width = '100%';

            overlay.style.height = '100%';

            overlay.style.margin = '0';

            overlay.style.padding = '0';

            overlay.style.pointerEvents = 'auto';
        }

        // =========================================================
        // 🎯 CARD CENTRADA
        // =========================================================

        const card =
            this.el.querySelector('.pdf-download-card');

        if (card) {

            card.style.position = 'relative';

            card.style.margin = '0';

            card.style.top = 'auto';

            card.style.left = 'auto';

            card.style.right = 'auto';

            card.style.bottom = 'auto';

            card.style.transform = 'none';

            card.style.alignSelf = 'center';

            card.style.pointerEvents = 'auto';
        }
    }
    
    update(loaded, total) {
        if (!this.isActive) return;
        
        this.loadedBytes = loaded;
        this.totalBytes = total;
        this.el.dataset.state = total > 0 ? "downloading" : "indeterminate";
        this.petTitle.textContent = "Descargando documento…";
        
        const progress = total > 0 ? (loaded / total) * 100 : 0;
        const progressStr = Math.min(100, Math.round(progress));
        
        // Actualizar barra
        this.fill.style.width = (total > 0 ? Math.min(progress, 100) : 0) + "%";
        this.percentage.textContent = total > 0 ? progressStr + "%" : "—";
        
        // Actualizar tamaño
        const loadedMB = (loaded / (1024 * 1024)).toFixed(1);
        const totalMB = (total / (1024 * 1024)).toFixed(1);
        this.size.textContent = total > 0 ? `${loadedMB} / ${totalMB} MB` : `${loadedMB} MB recibidos`;
        
        // Calcular velocidad
        const now = Date.now();
        if (now - this.lastUpdate > 500) {
            const elapsed = (now - this.startTime) / 1000;
            if (elapsed > 0) {
                const speed = (loaded / elapsed) / 1024;
                this.speed.textContent = speed < 1024 
                    ? `${Math.round(speed)} KB/s`
                    : `${(speed / 1024).toFixed(1)} MB/s`;
            }
            this.lastUpdate = now;
        }
        
        if (progress >= 100) {
            this.complete();
        }
    }
    
    complete() {
        this.el.dataset.state = "preparing";
        this.petTitle.textContent = "Preparando páginas…";

        this.fill.style.width = "100%";

        this.percentage.textContent = "100%";

        this.speed.textContent =
            "Preparando documento...";

    }
    
    hide() {
        this.el.style.display = 'none';
        this.isActive = false;
        
        document.dispatchEvent(new CustomEvent('pdf-download-complete'));
    }
    
    error(message) {
        this.el.dataset.state = 'error';
        this.petTitle.textContent = message || 'No se pudo cargar el documento';
        this.percentage.textContent = '❌ Error';
        this.speed.textContent = message || 'Error al descargar';
        this.fill.style.width = '0%';
        this.fill.style.background = '#dc2626';
        

    }
}

