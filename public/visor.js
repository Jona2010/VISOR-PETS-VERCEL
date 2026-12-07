import { reconnect, resumeRecord } from "./reconnection.js?v=49";
import { searchPreviewHtml } from "./pdf-search.js";
import { PDFDownloadLoader } from "./pdf-download-loader.js?v=42";
import { extractChangeControl } from "./change-control.js?v=47";
import { buildContentIndex, attachHeadingLocations, activeHeadingId, includeChangeControl } from "./content-index.js?v=47";
import * as pdfjsLib from "./vendor/pdfjs/pdf.mjs";
import { LatestOperation, documentMetadata, petVisibleInArea } from "./document-state.js?v=40";
const { createClient } = window.supabase;

import { PDFViewer }
from "./pdf-viewer.js?v=47";

import { ZoomManager }
from "./zoom.js";

import { Sidebar }
from "./sidebar.js?v=41";

import { DocumentosManager }
from "./documentos.js";



// =========================================================
// LOADERS PARA PETS
// =========================================================

// ================================
// LOADER DE INICIO (SPLASH)
// ================================

function hideInitialSplash() {
    const splash = document.getElementById('initialSplash');
    if (splash) splash.classList.add('hide');
}

// ================================
// LOADER DE ÁREA (CARGA CON PORCENTAJE)
// ================================

class AreaLoader {
    constructor() {
        this.el = document.getElementById('areaLoader');
        this.icon = document.getElementById('loaderIcon');
        this.area = document.getElementById('loaderArea');
        this.total = document.getElementById('loaderTotal');
        this.fill = document.getElementById('loaderFill');
        this.percentage = document.getElementById('loaderPercentage');
        this.counter = document.getElementById('loaderCounter');
        this.petCode = document.getElementById('loaderPetCode');
        this.petTitle = document.getElementById('loaderPetTitle');
        this.list = document.getElementById('loaderList');
        this.loadedCount = document.getElementById('loaderLoadedCount');
        
        this.isActive = false;
        this.cancelRequested = false;
        this.pets = [];
        this.currentIndex = 0;
    }
    
    show(area, pets, icon = '🔄') {
        if (this.isActive) {
            this.cancelRequested = true;
            setTimeout(() => {
                this.cancelRequested = false;
                this.show(area, pets, icon);
            }, 150);
            return;
        }
        
        this.isActive = true;
        this.cancelRequested = false;
        this.pets = pets || [];
        this.currentIndex = 0;
        
        // Configurar UI
        this.icon.textContent = icon;
        this.area.textContent = area;
        this.total.textContent = `${this.pets.length} procedimientos`;
        this.fill.style.width = '0%';
        this.percentage.textContent = '0%';
        this.counter.textContent = `PETS 000 de ${String(this.pets.length).padStart(3, '0')}`;
        this.petCode.textContent = 'Cargando...';
        this.petTitle.textContent = 'Preparando procedimientos...';
        this.loadedCount.textContent = `0 / ${this.pets.length}`;
        this.list.innerHTML = '';
        
        // Mostrar loader
        this.el.style.display = 'flex';
        
        // Iniciar carga
        this.loadNext();
    }
    
    loadNext() {
        if (this.cancelRequested || this.currentIndex >= this.pets.length) {
            this.complete();
            return;
        }
        
        const pet = this.pets[this.currentIndex];
        const total = this.pets.length;
        const current = this.currentIndex + 1;
        const progress = (current / total) * 100;
        
        // Actualizar barra
        this.fill.style.width = (total > 0 ? Math.min(progress, 100) : 30) + "%";
        this.percentage.textContent = Math.round(progress) + '%';
        
        // Actualizar contador
        const currentStr = String(current).padStart(3, '0');
        const totalStr = String(total).padStart(3, '0');
        this.counter.textContent = `PET ${currentStr} de ${totalStr}`;
        this.loadedCount.textContent = `${current} / ${total}`;
        
        // Actualizar PET actual
        if (pet) {
            this.petCode.textContent = `${pet.id} · VER. ${pet.version || '01'}`;
            this.petTitle.textContent = pet.title || 'Sin título';
        }
        
        // Añadir a la lista
        this.addToList(pet, current);
        
        this.currentIndex++;
        
        // Velocidad variable
        const baseDelay = 80;
        const extraDelay = Math.max(0, (this.currentIndex / total) * 60);
        const delay = baseDelay + extraDelay;
        
        setTimeout(() => this.loadNext(), delay);
    }
    
    addToList(pet, index) {
        const item = document.createElement('div');
        item.className = 'loader-list-item';
        item.innerHTML = `
            <span class="item-icon">✅</span>
            <span class="item-code">${pet.id}</span>
            <span class="item-title">${this.truncate(pet.title || 'Sin título', 40)}</span>
            <span class="item-status">Cargado</span>
        `;
        this.list.appendChild(item);
        this.list.scrollTop = this.list.scrollHeight;
    }
    
    complete() {
        this.fill.style.width = '100%';
        this.percentage.textContent = '100%';
        this.petCode.textContent = '✅ Completado';
        this.petTitle.textContent = 'Todos los procedimientos cargados';
        
        setTimeout(() => {
            this.hide();
        }, 600);
    }
    
    hide() {
        this.el.style.display = 'none';
        this.isActive = false;
        this.cancelRequested = false;
        
        document.dispatchEvent(new CustomEvent('area-loaded', {
            detail: { area: this.area.textContent }
        }));
    }
    
    truncate(text, maxLength) {
        if (!text) return '';
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength) + '...';
    }
}

// ================================
// LOADER DE DESCARGA DE PDF
// ================================

// ================================
// FUNCIÓN PARA DESCARGAR PDF CON PROGRESO
// ================================



// ================================
// INSTANCIAR LOADERS
// ================================

const areaLoader = new AreaLoader();
const downloadLoader = new PDFDownloadLoader();

// ✅ Exponer globalmente para debugging
window.downloadLoader = downloadLoader;

// ================================
// FUNCIÓN PARA OBTENER PETS POR ÁREA
// ================================

// ================================
// PROCESAMIENTO DE DATOS DE PETS DESDE CONFIG.JSON
// ================================

// ──────────────────────────────────────────────
// VARIABLE GLOBAL PARA ALMACENAR PETS
// ──────────────────────────────────────────────

let PETS_BY_AREA = {};
let ALL_PETS = [];

// ──────────────────────────────────────────────
// PROCESAR PETS DEL CONFIG
// ──────────────────────────────────────────────

function processPetsFromConfig(configData) {
    if (!configData || !configData.pets) {
        console.warn('⚠️ No se encontraron PETS en la configuración');
        return;
    }
    
    const petsConfig = configData.pets;
    const grouped = {};
    const all = [];
    
    petsConfig.forEach((pet) => {
        // Extraer número del PET desde el nombre
        const match = pet.nombre.match(/^(\d+)-/);
        const petNumber = match ? match[1] : '000';
        
        // Versión del PET
        const versionMatch = pet.nombre.match(/V(\d{2})/i);
        const version = versionMatch ? versionMatch[1] : '01';
        
        // Crear objeto base del PET
        const petData = {
            id: `PET ${petNumber}`,
            version: version,
            title: pet.nombre,
            nombre: pet.nombre,
            archivos: pet.archivos || {}
        };
        
        // Agregar a "Todos" si no existe
        if (petVisibleInArea(pet, "TODOS") && !all.find(p => p.id === petData.id)) {
            all.push(petData);
        }
        
        // Procesar archivos por área
        const areas = Object.keys(pet.archivos || {});
        areas.forEach(area => {
            const cleanArea = area.trim();
            if (!grouped[cleanArea]) {
                grouped[cleanArea] = [];
            }
            
            // Verificar si ya existe este PET en esta área
            const exists = grouped[cleanArea].find(p => p.id === petData.id);
            if (!exists) {
                const areaPet = {
                    ...petData,
                    area: cleanArea,
                    path: pet.archivos[area]
                };
                grouped[cleanArea].push(areaPet);
            }
        });
    });
    
    grouped['Todos'] = all;
    PETS_BY_AREA = grouped;
    ALL_PETS = all;
    
    console.log(`✅ ${all.length} PETS procesados en ${Object.keys(grouped).length - 1} áreas`);
    return grouped;
}

// ================================
// FUNCIÓN PARA OBTENER PETS POR ÁREA (BAJO DEMANDA)
// ================================

function getPetsByArea(area) {
    // Si ya tenemos los datos, usarlos
    if (Object.keys(PETS_BY_AREA).length > 0) {
        return PETS_BY_AREA[area] || PETS_BY_AREA['Todos'] || [];
    }
    
    // Si no, procesar desde config
    if (config && config.pets) {
        processPetsFromConfig(config);
        return PETS_BY_AREA[area] || PETS_BY_AREA['Todos'] || [];
    }
    
    console.warn('⚠️ No hay datos de PETS disponibles');
    return [];
}

// ──────────────────────────────────────────────
// FUNCIÓN PARA OBTENER TODOS LOS PETS
// ──────────────────────────────────────────────

function getAllPets() {
    if (ALL_PETS.length === 0 && config) {
        processPetsFromConfig(config);
    }
    return ALL_PETS;
}

// ──────────────────────────────────────────────
// FUNCIÓN PARA OBTENER LISTA DE ÁREAS
// ──────────────────────────────────────────────

function getAreasList() {
    if (Object.keys(PETS_BY_AREA).length === 0 && config) {
        processPetsFromConfig(config);
    }
    return Object.keys(PETS_BY_AREA).filter(a => a !== 'Todos').sort();
}

// ──────────────────────────────────────────────
// FUNCIÓN PARA CONTAR PETS POR ÁREA
// ──────────────────────────────────────────────

function getPetCountByArea(area) {
    const pets = getPetsByArea(area);
    return pets ? pets.length : 0;
}

// ──────────────────────────────────────────────
// EXPONER FUNCIONES GLOBALMENTE
// ──────────────────────────────────────────────

window.getPetsByArea = getPetsByArea;
window.getAllPets = getAllPets;
window.getAreasList = getAreasList;
window.getPetCountByArea = getPetCountByArea;
window.PETS_BY_AREA = PETS_BY_AREA;
window.ALL_PETS = ALL_PETS;

// ================================
// FUNCIÓN PARA CAMBIAR ÁREA CON LOADER
// ================================

function changeAreaWithLoader(area) {
    const pets = getPetsByArea(area);
    const count = pets.length;
    const icon = area === 'Todos' ? '🚀' : '🔄';
    
    console.log(`📂 Cambiando a área: ${area} (${count} PETS)`);
    
    areaLoader.show(area, pets, icon);
    
    // Actualizar UI del sidebar
    const areaNameEl = document.getElementById('currentAreaName');
    if (areaNameEl) areaNameEl.textContent = area;
}

// ================================
// 🚀 START - INICIO RÁPIDO SIN CARGA MASIVA
// ================================

async function initializeAppWithLoader() {
    
    try {
        // Cargar la configuración actual de PETS.
        config = await loadConfig();

        // Compartir el catálogo ya descargado con
        // el administrador de bibliotecas.
        documentosManager.validarCatalogo("pets", config);

        documentosManager.catalogos.set("pets", config);

        // Mantener PETS como biblioteca inicial.
        await documentosManager.cambiarBiblioteca("pets");

        // Crear el cliente de Supabase.
        createSupabaseClient(config.supabaseUrl, config.supabaseKey);
                
        // Inicializar los componentes de la aplicación.
        await initializeApp();

        const logo = document.querySelector("#initialSplash .welcome-pairs");
        if (logo && !document.hidden && logo.getAnimations) {
            const animations = logo.getAnimations({ subtree: true });
            if (animations.length) {
                await Promise.race([
                    Promise.allSettled(animations.map(animation => animation.finished)),
                    new Promise(resolve => setTimeout(resolve, 3200))
                ]);
            }
        }
        hideInitialSplash();
        restoreSuspendedDocument();
        
        console.log('✅ App iniciada (carga bajo demanda)');
        
    } catch (error) {
        console.error('❌ Error al iniciar:', error);
        window.dispatchEvent(new CustomEvent("app-startup-failed"));
    }
}

// ================================
// 🌍 GLOBALS
// ================================

let supabase  = null;
let viewer    = null;
let zoom      = null;
let sidebar   = null;
let config    = null;

// Administrador de bibliotecas.
const documentosManager = new DocumentosManager();

// Bucket correspondiente al PDF abierto.
let currentBucket = "pets";

let currentPath = null;
let loading     = false;
const versionCache = new Map();

const pdfOperation = new LatestOperation();
let currentDocument = null;

let isMobile = window.matchMedia("(max-width: 900px)").matches;

// ================================
// 🚀 START - CON LOADER DE INICIO
// ================================

if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", initializeAppWithLoader, { once: true });
} else {
    initializeAppWithLoader();
}

// ================================
// 🚀 INIT APP
// ================================

async function initializeApp() {
    try {
        // No mostrar splash aquí, ya lo maneja initializeAppWithLoader
        // togglePDFSplash(true);

        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.mjs", import.meta.url).href;

        // Reutilizar la configuración cargada durante el inicio.
        if (!config) {
            config = await loadConfig();
        }

        // Crear el cliente únicamente si todavía no existe.
        if (!supabase) {
            createSupabaseClient(
                config.supabaseUrl,
                config.supabaseKey
            );
        }

        const viewerContainer = document.getElementById("viewerContainer");
        const pdfViewerEl     = document.getElementById("pdfViewer");

        if (!viewerContainer || !pdfViewerEl) {
            throw new Error("Estructura HTML inválida");
        }

        viewer = new PDFViewer({
            container: viewerContainer,
            viewer: pdfViewerEl,
            onPageChange: (page, total) => {
                updatePageUI(page, total);
                syncSearchWithCurrentPage(page);
                highlightContentPage(page);
                if (!loading) rememberDocument();
            }
        });

        zoom = new ZoomManager({ viewer });

        sidebar = new Sidebar({

            config,

            documentosManager,

            onOpenPDF: openPDF,

            onTaskSelected: handleTaskSelection,

            onBibliotecaChange: handleBibliotecaChange

        });

        initializeKeyboard();
        initializeResize();
        initializeVisibility();
        initializeOnlineStatus();
        initializeMobileSidebar();
        initializePageNav();
        initializeExplorer();
        initializeDocumentInfo();
        setDocumentControls(false);

        console.log("✅ APP READY");
        togglePDFSplash(false);

    } catch (error) {
        console.error("❌ INIT ERROR:", error);
        throw error;
    }
}

// ================================
// 📖 EXPLORER
// ================================

let explorerOpen = false;

// Documento para el cual ya se generaron las tarjetas.
let explorerRenderedDocument = null;

const explorer = {

    panel:null,

    overlay:null,

    button:null,

    close:null,

    searchButton:null,

    searchDrawer:null,

    searchOverlay:null,

    searchClose:null,

    tabs:[],

    title:null,

    subtitle:null,

    counter:null,

    activeTab:"steps",

    views:{},

    stepsView:null,

    searchView:null,

    // ===============================
    // BUSCADOR PDF
    // ===============================

    searchPanel:null,

    searchInput:null,

    searchClear:null,

    // Botones de navegación
    searchPrev:null,

    searchNext:null,

    // Información
    searchInfo:null,

    searchCounter:null,

    // Contenedores
    searchResults:null,

    searchList:null,

    searchEmpty:null,

    // Estado
    searchMatches:[],

    currentMatch:-1,

    searchTimer:null

};

function initializeExplorer(){

    explorer.panel =
        document.getElementById(
            "explorerPanel"
        );

    explorer.overlay =
        document.getElementById(
            "explorerOverlay"
        );

    explorer.button =
        document.getElementById(
            "explorerBtn"
        );

    explorer.searchButton =
        document.getElementById(
            "searchPdfBtn"
        );


    explorer.searchDrawer =
        document.getElementById(
            "searchPanel"
        );


    explorer.searchOverlay =
        document.getElementById(
            "searchOverlay"
        );


    explorer.searchClose =
        document.getElementById(
            "closeSearchPanel"
        );

    explorer.close =
        document.getElementById(
            "closeExplorerBtn"
        );

    explorer.stepsView =
        document.getElementById(
            "stepsView"
        );

    explorer.searchView =
        document.getElementById(
            "searchView"
        );

    // ===============================
    // BUSCADOR PDF
    // ===============================

    explorer.searchPanel =
        document.getElementById(
            "pdfSearchPanel"
        );

    explorer.searchInput =
        document.getElementById(
            "pdfSearchInput"
        );

    explorer.searchClear =
        document.getElementById(
            "pdfSearchClear"
        );

    // -----------------------------
    // Navegación
    // -----------------------------

    explorer.searchPrev =
        document.getElementById(
            "pdfSearchPrev"
        );

    explorer.searchNext =
        document.getElementById(
            "pdfSearchNext"
        );

    // -----------------------------
    // Información
    // -----------------------------

    explorer.searchInfo =
        document.getElementById(
            "pdfSearchInfo"
        );

    explorer.searchCounter =
        document.getElementById(
            "pdfSearchCounter"
        );

    // -----------------------------
    // Contenedores
    // -----------------------------

    explorer.searchResults =
        document.getElementById(
            "pdfSearchResults"
        );

    explorer.searchList =
        document.getElementById(
            "pdfSearchList"
        );

    explorer.searchEmpty =
        document.getElementById(
            "pdfSearchEmpty"
        );

    explorer.title =
        document.getElementById(
            "explorerTitle"
        );

    explorer.subtitle =
        document.getElementById(
            "explorerSubtitle"
        );

    explorer.tabs = [

        ...document.querySelectorAll(
            ".explorer-tab"
        )

    ];

    explorer.button?.addEventListener(

        "click",

        toggleExplorer

    );

    explorer.searchButton
        ?.addEventListener(
            "click",
            toggleSearchPanel
        );


    explorer.searchClose
        ?.addEventListener(
            "click",
            closeSearchPanel
        );


    explorer.searchOverlay
        ?.addEventListener(
            "click",
            closeSearchPanel
        );

    explorer.close?.addEventListener(

        "click",

        closeExplorer

    );

    explorer.overlay?.addEventListener(

        "click",

        closeExplorer

    );

    explorer.views = {

        steps: explorer.stepsView,

        search: explorer.searchView

    };

    initializeExplorerEvents();
    initializeIndexTabs();
    let contentScrollFrame = null;
    viewer.container.addEventListener("scroll", () => {
        if (contentScrollFrame) return;
        contentScrollFrame = requestAnimationFrame(() => {
            contentScrollFrame = null;
            highlightContentPage(viewer.currentPage);
        });
    }, { passive: true });

    if(!explorer.panel){

        console.warn(
            "Explorer Panel no encontrado."
        );

        return;

    }

}

// ================================
// EVENTOS EXPLORADOR
// ================================

function initializeExplorerEvents(){

    // -------------------------
    // Tabs
    // -------------------------

    explorer.tabs.forEach(tab=>{

        tab.addEventListener("click",()=>{

            const view =
                tab.dataset.view;

            changeExplorerTab(view);

        });

    });

    // -------------------------
    // Input
    // -------------------------

    document.getElementById("pdfSearchWholeWord")?.addEventListener("change", handleExplorerSearch);

    explorer.searchInput?.addEventListener(

        "input",

        handleExplorerSearch

    );

    // -------------------------
    // Limpiar
    // -------------------------

    explorer.searchClear?.addEventListener(

        "click",

        clearExplorerSearch

    );

    // -------------------------
    // Navegación de resultados
    // -------------------------

    explorer.searchPrev?.addEventListener(

        "click",

        ()=>{

            if (
                !viewer ||
                !viewer.getSearchCount?.()
            ) {

                return;

            }

            viewer.previousSearchMatch?.();

        }

    );


    explorer.searchNext?.addEventListener(

        "click",

        ()=>{

            if (
                !viewer ||
                !viewer.getSearchCount?.()
            ) {

                return;

            }

            viewer.nextSearchMatch?.();

        }

    );

    explorer.searchInput?.addEventListener(

        "keydown",

        event=>{

            switch(event.key){

                case "ArrowDown":

                    event.preventDefault();

                    viewer?.nextSearchMatch?.();

                    break;


                case "ArrowUp":

                    event.preventDefault();

                    viewer?.previousSearchMatch?.();

                    break;

                case "Enter":

                    event.preventDefault();

                    if (explorer.searchMatches.length) {
                        event.shiftKey ? viewer?.previousSearchMatch?.() : viewer?.nextSearchMatch?.();
                    } else {
                        clearTimeout(explorer.searchTimer);
                        performExplorerSearch();
                    }

                    break;

                case "Escape":

                    clearExplorerSearch();

                    break;

            }

        }

    );
        // -------------------------
    // Eventos del PDFViewer
    // -------------------------

    document.addEventListener(

        "pdf-search-results",

        event=>{

            explorer.searchMatches =

                Array.isArray(event.detail)
                    ? event.detail
                    : [];

            renderSearchResults(

                explorer.searchInput?.value || ""

            );

        }

    );

    document.addEventListener(

        "pdf-search-active",

        event=>{

            const activeId = event.detail?.id;

            if(activeId == null){

                return;

            }

            const index =

                explorer.searchMatches.findIndex(

                    item => item.id === activeId

                );

            if(index < 0){

                return;

            }

            explorer.currentMatch = index;

            updateActiveSearchCard();

        }

    );

}

// ================================
// CAMBIAR TAB
// ================================

function changeExplorerTab(view) {

    if (
        view !== "steps" &&
        view !== "search"
    ) {
        return;
    }


    explorer.activeTab = view;


    // ============================================
    // BOTÓN ACTIVO
    // ============================================

    explorer.tabs.forEach(tab => {

        const active =
            tab.dataset.view === view;

        tab.classList.toggle(
            "active",
            active
        );

        tab.setAttribute(
            "aria-selected",
            active ? "true" : "false"
        );

    });


    // ============================================
    // CAMBIAR VISTA
    // ============================================

    if (explorer.stepsView) {

        explorer.stepsView.hidden =
            view !== "steps";

    }


    if (explorer.searchView) {

        explorer.searchView.hidden =
            view !== "search";

    }


    // ============================================
    // CONTADORES
    // ============================================

    const stepsCount =
        document.getElementById(
            "stepsCount"
        );

    const searchCount =
        document.getElementById(
            "searchCount"
        );


    if (stepsCount) {

        stepsCount.hidden =
            view !== "steps";

    }


    if (searchCount) {

        searchCount.hidden =
            view !== "search";

    }


    // ============================================
    // FOCO EN BUSCADOR
    // ============================================

    if (
        view === "search" &&
        window.innerWidth > 900
    ) {

        requestAnimationFrame(() => {

            explorer.searchInput?.focus();

        });

    }

}

// ================================
// INPUT BUSCADOR
// ================================

function handleExplorerSearch(){

    clearTimeout(

        explorer.searchTimer

    );

    explorer.searchTimer =

        setTimeout(

            performExplorerSearch,

            250

        );

}

// ================================
// LIMPIAR BUSCADOR
// ================================

function clearExplorerSearch(enfocar = true){
    clearTimeout(explorer.searchTimer);

    explorer.searchInput.value = "";

    explorer.searchMatches = [];
    if (explorer.searchPrev) explorer.searchPrev.disabled = true;
    if (explorer.searchNext) explorer.searchNext.disabled = true;

    explorer.currentMatch = -1;

    // -------------------------
    // Limpiar resultados
    // -------------------------

    if(explorer.searchResults){

        // Conservar el contenedor y sus controles; limpiar únicamente searchList.

    }

    if(explorer.searchList){

        explorer.searchList.innerHTML = "";

    }

    // -------------------------
    // Estado vacío
    // -------------------------

    if(explorer.searchEmpty){

        explorer.searchEmpty.hidden = false;
        explorer.searchEmpty.textContent = explorer.searchInput?.value.trim() ? "Prueba otra palabra o una frase más corta." : "Escribe una palabra o frase para buscar en este PDF.";

    }

    // -------------------------
    // Información
    // -------------------------

    if(explorer.searchInfo){

        explorer.searchInfo.textContent = "Sin distinguir mayúsculas ni tildes.";

        explorer.searchInfo.className = "";

    }

    // -------------------------
    // Contador
    // -------------------------

    if(explorer.searchCounter){

        explorer.searchCounter.textContent = "";
        explorer.searchCounter.hidden = true;

    }

    if (enfocar) {

        explorer.searchInput?.focus();

    }

    explorer.searchResults

        ?.querySelectorAll(

            ".pdf-search-card"

        )

        .forEach(card=>{

            card.classList.remove("active");

            card.removeAttribute("aria-current");

        });

    if(viewer?.clearSearchHighlight){

        viewer.clearSearchHighlight();

    }

}

// ================================
// BUSCAR
// ================================

async function performExplorerSearch(){

    const query =
        explorer.searchInput
            ?.value
            ?.trim();

    if(!query){

        clearExplorerSearch();

        return;

    }

    if(!viewer){

        return;

    }

    explorer.searchInfo.className =
        "pdf-search-info-loading";

    explorer.searchInfo.innerHTML = `

        <span class="pdf-search-spinner"></span>

        Buscando...

    `;

    if(explorer.searchResults){

        // Conservar el contenedor y sus controles; limpiar únicamente searchList.

    }

    if(explorer.searchList){

        explorer.searchList.innerHTML = "";

    }

    if(explorer.searchEmpty){

        explorer.searchEmpty.hidden = true;

    }

    explorer.searchMatches = [];
    if (explorer.searchPrev) explorer.searchPrev.disabled = true;
    if (explorer.searchNext) explorer.searchNext.disabled = true;

    explorer.currentMatch = -1;

    try{

        // La búsqueda ahora la controla PDFViewer.
        // Los resultados llegarán mediante el evento
        // "pdf-search-results".

        await viewer.searchText(query, { wholeWord: document.getElementById("pdfSearchWholeWord")?.checked });

    }

    catch(error){

        console.error(error);

        explorer.searchInfo.className =
            "pdf-search-info-error";

        explorer.searchInfo.textContent =
            "No se pudo realizar la búsqueda.";

    }

}

// ================================
// RENDER SEARCH RESULTS
// ================================

function renderSearchResults(query){

    if(!explorer.searchList){

        return;

    }

    const matches = explorer.searchMatches;

    // -------------------------
    // Limpiar lista
    // -------------------------

    explorer.searchList.innerHTML = "";

    // -------------------------
    // Sin resultados
    // -------------------------

    if(!matches.length){

        if(explorer.searchInfo){

            explorer.searchInfo.className =
                "pdf-search-info-error";

            explorer.searchInfo.textContent =
                "No se encontraron coincidencias.";

        }

        if(explorer.searchCounter){

            explorer.searchCounter.textContent =
                "";

        }

        if(explorer.searchEmpty){

            explorer.searchEmpty.hidden = false;
        explorer.searchEmpty.textContent = explorer.searchInput?.value.trim() ? "Prueba otra palabra o una frase más corta." : "Escribe una palabra o frase para buscar en este PDF.";

        }

        return;

    }

    // -------------------------
    // Hay resultados
    // -------------------------

    if(explorer.searchInfo){

        explorer.searchInfo.className =
            "pdf-search-info-success";

        explorer.searchInfo.textContent =
            `${matches.length} ${
                matches.length === 1
                    ? "coincidencia"
                    : "coincidencias"
            }`;

    }


    if(explorer.searchCounter){

        explorer.searchCounter.textContent =
            "";

        explorer.searchCounter.hidden =
            true;

    }

    if(explorer.searchEmpty){

        explorer.searchEmpty.hidden = true;

    }

    // -------------------------
    // Crear tarjetas
    // -------------------------

    const fragment =
        document.createDocumentFragment();

    matches.forEach((match,index)=>{

        const card =

            createSearchCard(

                match,

                query,

                index

            );

        fragment.appendChild(card);

    });

    explorer.searchList.appendChild(fragment);

    // -------------------------
    // Primer resultado activo
    // -------------------------

    explorer.currentMatch = 0;

    updateActiveSearchCard();

    explorer.searchInput?.focus();

}

// ================================
// CLASIFICAR TIPO DE RESULTADO
// ================================

function getSearchResultType(
    match,
    query
){

    const normalize =
        value =>
            String(value || "")
                .normalize("NFD")
                .replace(
                    /[\u0300-\u036f]/g,
                    ""
                )
                .toLowerCase()
                .trim();


    const search =
        normalize(query);


    const terms =
        search
            .split(/\s+/)
            .filter(Boolean);


    const section =
        normalize(
            match.sectionShortTitle ||
            match.sectionTitle ||
            ""
        );


    const mainSection =
        normalize(
            match.mainSectionTitle ||
            ""
        );


    const text =
        normalize(
            match.text ||
            match.preview ||
            ""
        );


    // ============================================
    // EN TÍTULO
    // ============================================

    if (
        section &&
        (
            section.includes(search) ||
            terms.every(
                term =>
                    section.includes(term)
            )
        )
    ) {

        return {

            type:
                "title",

            label:
                "En título"

        };

    }


    // ============================================
    // EN SECCIÓN
    // ============================================

    if (
        mainSection &&
        (
            mainSection.includes(search) ||
            terms.every(
                term =>
                    mainSection.includes(term)
            )
        )
    ) {

        return {

            type:
                "section",

            label:
                "En sección"

        };

    }


    // ============================================
    // EN CONTENIDO
    // ============================================

    if (
        text.includes(search) ||
        terms.some(
            term =>
                text.includes(term)
        )
    ) {

        return {

            type:
                "content",

            label:
                "En contenido"

        };

    }


    return {

        type:
            "content",

        label:
            "En contenido"

    };

}

// ================================
// CREAR TARJETA DE RESULTADO
// ================================

function createSearchCard(
    match,
    query,
    index
){

    const card =
        document.createElement(
            "button"
        );


    card.type =
        "button";


    card.className =
        "pdf-search-card";


    card.dataset.index =
        index;


    // ============================================
    // CONTEXTO
    // ============================================

    const sectionTitle =

        match.sectionShortTitle

        ||

        match.sectionTitle

        ||

        match.mainSectionTitle

        ||

        ({ pets: "Contenido del PETS", fds: "Contenido de la FDS", manuales: "Contenido del manual" }[viewer?.documentType] || "Contenido del documento");


    // ============================================
    // TIPO DE COINCIDENCIA
    // ============================================

    const resultType =
        getSearchResultType(
            match,
            query
        );


    card.dataset.resultType =
        resultType.type;


    // ============================================
    // RUTA DE SECCIÓN
    // ============================================

    const path =
        Array.isArray(
            match.sectionPath
        )
            ? match.sectionPath
                .filter(Boolean)
                .slice(-2)
            : [];


    const pathHtml =
        path.length > 1

            ? `
                <div class="pdf-search-path">
                    ${path
                        .map(
                            item =>
                                `<span>${escapeHtml(item)}</span>`
                        )
                        .join(
                            `<span class="pdf-search-path-arrow">›</span>`
                        )
                    }
                </div>
            `

            : "";


    card.innerHTML = `

        <div class="pdf-search-card-top">

            <div class="pdf-search-context">

                ${escapeHtml(
                    sectionTitle
                )}

            </div>


            <span
                class="pdf-search-badge pdf-search-badge-${resultType.type}"
            >

                ${resultType.label}

            </span>

        </div>


        ${pathHtml}


        <div class="pdf-search-meta">

            <span class="pdf-search-page">

                Página ${match.page}

            </span>

        </div>


        <div class="pdf-search-snippet">

            ${searchPreviewHtml(match)}

        </div>

    `;


    card.addEventListener(

        "click",

        ()=>{

            openSearchResult(
                index
            );

        }

    );


    return card;

}

// ================================
// ABRIR RESULTADO
// ================================

async function openSearchResult(index){

    const result =
        explorer.searchMatches[index];

    if(!result){

        return;

    }

    explorer.currentMatch = index;

    updateActiveSearchCard();

    try{

        if(viewer?.goToSearchResult){

            if (window.innerWidth <= 900) closeSearchPanel();
            await viewer.goToSearchResult(result.id);

            return;

        }

        if(viewer?.scrollToPage){

            await viewer.scrollToPage(result.page);

        }

        if(viewer?.highlightSearchResult){

            viewer.highlightSearchResult(result);

        }

    }

    catch(error){

        console.error(

            "SEARCH NAVIGATION ERROR",

            error

        );

    }

}

// ================================
// TARJETA ACTIVA
// ================================

function updateActiveSearchCard(){
    const total = explorer.searchMatches.length;
    if (explorer.searchInfo && total) explorer.searchInfo.textContent = `${explorer.currentMatch + 1} de ${total} coincidencias · ${new Set(explorer.searchMatches.map(item => item.page)).size} páginas`;
    if (explorer.searchPrev) explorer.searchPrev.disabled = !total;
    if (explorer.searchNext) explorer.searchNext.disabled = !total;

    if(!explorer.searchList){

        return;

    }

    explorer.searchList

        .querySelectorAll(

            ".pdf-search-card"

        )

        .forEach(card=>{

            card.classList.remove("active");

            card.removeAttribute("aria-current");

        });

    const active =

        explorer.searchList.querySelector(

            `[data-index="${explorer.currentMatch}"]`

        );

    if(!active){

        return;

    }

    active.classList.add("active");

    active.setAttribute(

        "aria-current",

        "true"

    );

    active.scrollIntoView({

        block:"nearest",

        behavior:"smooth"

    });

}

// ================================
// NAVEGACIÓN RESULTADOS
// ================================

function navigateSearchResults(direction){

    if(!explorer.searchMatches.length){

        return;

    }

    let index =
        explorer.currentMatch + direction;

    if(index < 0){

        index = 0;

    }

    if(index >= explorer.searchMatches.length){

        index = explorer.searchMatches.length - 1;

    }

    if(index === explorer.currentMatch){

        return;

    }

    openSearchResult(index);

}

// ================================
// SINCRONIZAR BUSCADOR
// ================================

function syncSearchWithCurrentPage(page){

    if(

        !explorer.searchMatches.length

    ){

        return;

    }

    const index =

        explorer.searchMatches.findIndex(

            match => match.page === page

        );

    if(index === -1){

        return;

    }

    if(index === explorer.currentMatch){

        return;

    }

    explorer.currentMatch = index;

    updateActiveSearchCard();

}

// ================================
// RESULTADO ACTUAL
// ================================

function setCurrentSearchResult(index){

    explorer.currentMatch = index;

    updateActiveSearchCard();

}

// ================================
// RESALTAR TÉRMINOS DE BÚSQUEDA
// ================================

function highlightSearchText(
    text,
    query
){

    if(
        !text ||
        !query
    ){

        return text || "";

    }


    const stopWords =
        new Set([

            "de",
            "del",
            "la",
            "las",
            "el",
            "los",
            "y",
            "o",
            "en",
            "para",
            "por",
            "con",
            "un",
            "una",
            "al"

        ]);


    const terms =

        query

            .trim()

            .split(/\s+/)

            .filter(Boolean)

            .filter(term => {

                if(
                    query.trim()
                        .split(/\s+/)
                        .length === 1
                ){

                    return true;

                }

                return !stopWords.has(
                    term.toLowerCase()
                );

            })

            .sort(
                (a,b) =>
                    b.length -
                    a.length
            );


    let result =
        text;


    terms.forEach(term=>{

        const escaped =
            term.replace(

                /[.*+?^${}()|[\]\\]/g,

                "\\$&"

            );


        result =
            result.replace(

                new RegExp(
                    escaped,
                    "ig"
                ),

                value =>
                    `<span class="pdf-search-highlight">${value}</span>`

            );

    });


    return result;

}

let searchPanelOpen = false;


// ================================
// 🔍 TOGGLE BUSCADOR
// ================================

function toggleSearchPanel() {

    searchPanelOpen
        ? closeSearchPanel()
        : openSearchPanel();

}


// ================================
// 🔍 ABRIR BUSCADOR
// ================================

function openSearchPanel() {
    clearTimeout(explorer.searchCloseTimer);

    if (
        !viewer?.pdfDoc ||
        !viewer.searchReady
    ) {

        return;

    }


    // No permitir los dos paneles abiertos.
    if (explorerOpen) {

        closeExplorer();

    }


    searchPanelOpen = true;
    document.body.classList.add("pdf-search-open");
    if (!explorer.searchInput?.value.trim()) clearExplorerSearch(false);

    explorer.searchButton?.classList.add(
        "active"
    );

    explorer.searchButton?.setAttribute(
        "aria-pressed",
        "true"
    );

    explorer.searchDrawer.hidden =
        false;


    explorer.searchOverlay.hidden =
        false;


    explorer.searchDrawer.setAttribute(
        "aria-hidden",
        "false"
    );


    explorer.searchOverlay.setAttribute(
        "aria-hidden",
        "false"
    );


    requestAnimationFrame(() => {

        explorer.searchDrawer
            .classList.add(
                "visible"
            );


        explorer.searchOverlay
            .classList.add(
                "visible"
            );

    });


    if (
        window.innerWidth > 900
    ) {

        setTimeout(() => {

            explorer.searchInput?.focus();

        }, 100);

    }

}


function closeSearchPanel() {

    if (!explorer.searchDrawer) {
        return;
    }

    searchPanelOpen = false;
    document.body.classList.remove("pdf-search-open");

    explorer.searchButton?.classList.remove(
        "active"
    );

    explorer.searchButton?.setAttribute(
        "aria-pressed",
        "false"
    );


    // ============================================
    // SACAR EL FOCO DEL PANEL ANTES DE OCULTARLO
    // ============================================

    if (
        document.activeElement &&
        explorer.searchDrawer.contains(
            document.activeElement
        )
    ) {

        explorer.searchButton?.focus();

    }


    explorer.searchDrawer
        .classList.remove(
            "visible"
        );


    explorer.searchOverlay
        ?.classList.remove(
            "visible"
        );


    explorer.searchCloseTimer = setTimeout(() => {
        if (searchPanelOpen) return;
        explorer.searchDrawer.hidden =
            true;

        explorer.searchOverlay.hidden =
            true;


        explorer.searchDrawer.setAttribute(
            "aria-hidden",
            "true"
        );


        explorer.searchOverlay.setAttribute(
            "aria-hidden",
            "true"
        );

    }, 300);

}

function toggleExplorer(){

    if(!explorer.panel) return;

    explorerOpen
        ? closeExplorer()
        : openExplorer();

}

function openExplorer(){
    clearTimeout(explorer.closeTimer);

    if(!explorer.panel) return;

    if (searchPanelOpen) {

        closeSearchPanel();

    }

    explorerOpen = true;

    explorer.button?.classList.add(
        "active"
    );

    explorer.button?.setAttribute(
        "aria-pressed",
        "true"
    );

    if(viewer?.pdfDoc){

        renderExplorer();

    }

    explorer.panel.hidden = false;

    explorer.overlay.hidden = false;

    explorer.panel.setAttribute(
        "aria-hidden",
        "false"
    );

    requestAnimationFrame(()=>{

        explorer.panel.classList.add("visible");

        explorer.overlay?.classList.add("visible");
        document.getElementById("contentIndexTab")?.focus();
    });

}

function closeExplorer(){

    if(!explorer.panel) {
        return;
    }


    explorerOpen = false;

    explorer.button?.classList.remove(
        "active"
    );

    explorer.button?.setAttribute(
        "aria-pressed",
        "false"
    );


    // ============================================
    // SACAR EL FOCO DEL PANEL ANTES DE OCULTARLO
    // ============================================

    if (
        document.activeElement &&
        explorer.panel.contains(
            document.activeElement
        )
    ) {

        explorer.button?.focus();

    }


    explorer.panel
        .classList.remove(
            "visible"
        );


    explorer.overlay
        ?.classList.remove(
            "visible"
        );


    explorer.closeTimer = setTimeout(()=>{
        if (explorerOpen) return;
        explorer.panel.hidden =
            true;

        explorer.overlay.hidden =
            true;


        explorer.panel.setAttribute(
            "aria-hidden",
            "true"
        );

    },300);

}

// ================================
// 📋 RENDER EXPLORER
// ================================

function renderExplorer() {

    if (!viewer?.pdfDoc) {
        return;
    }

    // Actualizar únicamente la información del encabezado.
    updateExplorerInfo();

    // Si las tarjetas ya corresponden al documento actual,
    // no es necesario volver a construirlas.
    if (
        explorerRenderedDocument === viewer.pdfDoc
    ) {
        return;
    }

    // Generar las tarjetas del nuevo documento.
    renderTaskSteps();

    // Registrar que este documento ya fue procesado.
    explorerRenderedDocument = viewer.pdfDoc;

}

// ================================
// 📋 RENDER TASK STEPS
// ================================

function getContentEntries() {
    return includeChangeControl(attachHeadingLocations(buildContentIndex(viewer?.getMainDocumentSections?.() || [], viewer?.getTaskSteps?.() || [], viewer?.documentBookmarks || []), viewer?.pageTextFragments), viewer?.pageTextFragments);
}

function selectIndexTab(view) {
    const versions = view === "versions";
    document.getElementById("stepsView").hidden = versions;
    document.getElementById("indexVersionsView").hidden = !versions;
    for (const [id, selected] of [["contentIndexTab", !versions], ["contentVersionsTab", versions]]) {
        const button = document.getElementById(id);
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", String(selected));
        button.tabIndex = selected ? 0 : -1;
    }
}

function initializeIndexTabs() {
    const tabs = [document.getElementById("contentIndexTab"), document.getElementById("contentVersionsTab")];
    tabs.forEach((button, index) => {
        button.addEventListener("click", () => selectIndexTab(index ? "versions" : "index"));
        button.addEventListener("keydown", event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index;
            selectIndexTab(next ? "versions" : "index");
            tabs[next].focus();
        });
    });
    explorer.panel.addEventListener("keydown", event => {
        if (event.key === "Escape") { event.preventDefault(); closeExplorer(); }
        if (event.key !== "Tab") return;
        const focusable = [...explorer.panel.querySelectorAll("button:not([disabled]):not([tabindex='-1'])")].filter(el => el.getClientRects().length);
        const first = focusable[0], last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
}

function paintContentSelection(id) {
    explorer.activeContentId = id;
    for (const row of document.querySelectorAll(".toc-row")) {
        const selected = row.dataset.entryId === id;
        row.classList.toggle("active", selected);
        if (selected) row.setAttribute("aria-current", "location"); else row.removeAttribute("aria-current");
    }
}

function highlightContentPage(page) {
    if (explorer.isNavigatingContent || !viewer?.pdfDoc || !explorer.contentEntries?.length) return;
    const positions = explorer.contentEntries.map(entry => ({id:entry.id, page:entry.page, top:viewer.getHeadingPosition(entry)}));
    const selected = explorer.contentEntries.find(entry => entry.id === explorer.activeContentId);
    const selectedPosition = positions.find(entry => entry.id === selected?.id);
    if (selected && !selected.location && selected.page === page) return;
    const end = viewer.container.scrollHeight - viewer.container.clientHeight;
    if (selectedPosition && viewer.container.scrollTop >= end - 2 && selectedPosition.top >= viewer.container.scrollTop
        && selectedPosition.top < viewer.container.scrollTop + viewer.container.clientHeight) return;
    paintContentSelection(activeHeadingId(positions, viewer.container.scrollTop, explorer.activeContentId));
}

function renderTaskSteps() {
    const entries = getContentEntries();
    explorer.contentEntries = entries;
    const container = explorer.stepsView;
    container.replaceChildren();
    document.getElementById("stepsCount").textContent = `${entries.length} ${entries.length === 1 ? "sección" : "secciones"}`;
    if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "toc-empty";
        empty.textContent = "No se pudo detectar un índice. Puedes buscar texto o navegar por páginas.";
        container.append(empty);
    }
    const list = document.createElement("ol");
    list.className = "toc-list";
    for (const entry of entries) {
        const item = document.createElement("li");
        item.className = "toc-item";
        const row = document.createElement("button");
        row.type = "button";
        row.className = "toc-row";
        row.dataset.page = entry.page;
        row.dataset.entryId = entry.id;
        row.dataset.anchorY = entry.location?.y ?? "";
        row.title = entry.location ? "Ir al título de la sección" : "Ir a la página; título sin posición exacta";
        row.dataset.level = entry.level;
        row.style.setProperty("--toc-level", entry.level - 1);
        const title = document.createElement("span");
        title.className = "toc-title";
        title.textContent = entry.title;
        const page = document.createElement("span");
        page.className = "toc-page";
        page.textContent = entry.page;
        page.setAttribute("aria-label", `Página ${entry.page}`);
        row.setAttribute("aria-label", `${entry.title}. Página ${entry.page}`);
        row.append(title, page);
        row.addEventListener("click", async () => {
            const navigation = explorer.contentNavigationId = (explorer.contentNavigationId || 0) + 1;
            explorer.isNavigatingContent = true;
            paintContentSelection(entry.id);
            try {
                const moved = await viewer.scrollToHeading(entry);
                if (navigation !== explorer.contentNavigationId) return;
                if (moved && window.innerWidth <= 900) closeExplorer();
            } catch (error) { console.error("No se pudo navegar a la sección:", error); }
            finally {
                if (navigation === explorer.contentNavigationId) explorer.isNavigatingContent = false;
            }
        });
        item.append(row); list.append(item);
    }
    container.append(list);
    const versions = document.getElementById("indexVersionsView");
    versions.replaceChildren();
    const metadata = documentMetadata(currentDocument || {}, currentPath || "", currentDocument?.area || "");
    const heading = document.createElement("h3"); heading.textContent = "Versiones del documento"; versions.append(heading);
    for (const value of [
        `Revisión actual: ${metadata.version || "No registrada"}`,
        `Fecha de la versión (PDF): ${pdfVersionDate(metadata.version) || "No identificada"}`,
    ]) { const text = document.createElement("p"); text.textContent = value; versions.append(text); }
    renderDocumentChanges(versions, metadata);
    selectIndexTab("index");
    highlightContentPage(viewer.currentPage);
}

// ================================
// HELPER: Escapar HTML
// ================================

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

// ================================
// 📄 UPDATE EXPLORER INFO
// ================================

function updateExplorerInfo() {
    if (explorer.title) explorer.title.textContent = "Contenido del documento";
    if (explorer.subtitle) explorer.subtitle.textContent = document.getElementById("topBarArea")?.textContent || "";
}

// ================================
// 🧹 CLEAR EXPLORER
// ================================

function clearExplorer() {

    // Invalidar índice y navegación pendientes del PDF anterior.
    explorerRenderedDocument = null;
    explorer.contentEntries = [];
    explorer.activeContentId = null;
    explorer.isNavigatingContent = false;
    explorer.contentNavigationId = (explorer.contentNavigationId || 0) + 1;

    // Limpiar los pasos del PET anterior.
    explorer.stepsView?.replaceChildren();

    // No eliminar los controles internos de searchView.
    // El buscador PDF debe conservar su estructura HTML.

    // Restablecer el contador.
    const counter =
        document.getElementById("stepsCount");

    if (counter) {

        counter.textContent = "0 pasos";

    }

    // Restablecer la información.
    if (explorer.title) {

        explorer.title.textContent = "Sin documento";

    }

    if (explorer.subtitle) {

        explorer.subtitle.textContent = "";

    }

}

// ================================
// 📱 MOBILE SIDEBAR
// ================================

function initializeMobileSidebar() {
    const sidebarEl = document.getElementById("sidebar");
    const menuButton = document.getElementById("mobileMenuBtn");
    const closeBtn = document.getElementById("closeSidebarBtn");
    const overlay = document.getElementById("sidebarOverlay");
    const main = document.getElementById("viewerArea");
    const media = window.matchMedia("(max-width: 900px)");
    function closeSidebar(restoreFocus = true) {
        sidebarEl.classList.remove("mobile-open");
        overlay.classList.remove("visible");
        menuButton.setAttribute("aria-expanded", "false");
        main.inert = false;
        if (restoreFocus && media.matches) menuButton.focus();
        sidebarEl.inert = media.matches;
        sidebarEl.setAttribute("aria-hidden", String(media.matches));
    }
    function openSidebar() {
        if (!media.matches) return;
        sidebarEl.inert = false;
        sidebarEl.removeAttribute("aria-hidden");
        sidebarEl.classList.add("mobile-open");
        overlay.classList.add("visible");
        menuButton.setAttribute("aria-expanded", "true");
        main.inert = true;
        closeBtn.focus();
    }
    menuButton.addEventListener("click", openSidebar);
    closeBtn.addEventListener("click", () => closeSidebar());
    overlay.addEventListener("click", () => closeSidebar());
    sidebarEl.addEventListener("click", event => {
        if (media.matches && event.target.closest(".area-btn, .document-card-open")) closeSidebar();
    });
    document.addEventListener("keydown", event => {
        if (!media.matches || !sidebarEl.classList.contains("mobile-open") || sidebar.requestVisible) return;
        if (event.key === "Escape") { event.preventDefault(); closeSidebar(); }
        if (event.key === "Tab") {
            const focusable = [...sidebarEl.querySelectorAll("button:not(:disabled), input:not(:disabled), select, [tabindex='0']")].filter(el => el.getClientRects().length && !el.hidden);
            const first = focusable[0], last = focusable.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
    });
    media.addEventListener("change", () => closeSidebar(false));
    closeSidebar(false);
}

/* =====================================================
   CAMBIO DE BIBLIOTECA
   PETS / FDS / MANUALES
===================================================== */

function handleBibliotecaChange(tipo) {
    try { sessionStorage.removeItem(resumeKey); } catch {}
    pdfOperation.cancel();
    currentDocument = null;
    setDocumentControls(false);
    document.getElementById("documentState").hidden = true;
    document.getElementById("documentInfoBtn").hidden = true;

    /* =====================================================
       01. CERRAR EL EXPLORADOR
    ===================================================== */

    closeExplorer();

    closeSearchPanel();

    clearExplorer();


    /* =====================================================
       02. LIMPIAR LA BÚSQUEDA DEL PDF ANTERIOR
    ===================================================== */

    clearTimeout(explorer.searchTimer);

    // Eliminar los resultados anteriores.
    explorer.searchMatches = [];
    if (explorer.searchPrev) explorer.searchPrev.disabled = true;
    if (explorer.searchNext) explorer.searchNext.disabled = true;

    explorer.currentMatch = -1;

    if (explorer.searchInput) {

        explorer.searchInput.value = "";

    }

    // El contenedor conserva searchEmpty y searchList entre documentos.

    explorer.searchList?.replaceChildren();

    if (explorer.searchEmpty) {

        explorer.searchEmpty.hidden = false;
        explorer.searchEmpty.textContent = explorer.searchInput?.value.trim() ? "Prueba otra palabra o una frase más corta." : "Escribe una palabra o frase para buscar en este PDF.";

    }

    if (explorer.searchInfo) {

        explorer.searchInfo.textContent = "";

        explorer.searchInfo.className = "";

    }

    if (explorer.searchCounter) {

        explorer.searchCounter.textContent =
            "0 resultados";

    }


    /* =====================================================
       03. LIMPIAR EL DOCUMENTO ACTUAL
    ===================================================== */

    // Utilizar los mismos métodos de limpieza
    // que ya emplea openPDF().

    viewer?.destroy?.();

    viewer?.clear?.();


    /* =====================================================
       04. OCULTAR INDICADORES ANTERIORES
    ===================================================== */

    downloadLoader.hide();

    togglePDFSplash(false);

    hideFatalError();


    /* =====================================================
       05. RESTABLECER EL ESTADO DEL VISOR
    ===================================================== */

    currentPath = null;

    currentBucket = tipo;

    loading = false;

    // Actualizar la disponibilidad del explorador.
    const explorerBtn = document.getElementById("explorerBtn");

    const searchPdfBtn =
        document.getElementById(
            "searchPdfBtn"
        );


    if (searchPdfBtn) {

        searchPdfBtn.style.display = "";

        searchPdfBtn.disabled =
            true;

    }

    if (explorerBtn) {

        explorerBtn.style.display =
            tipo === "pets" ? "" : "none";

    }


    /* =====================================================
       06. RESTABLECER LA NAVEGACIÓN
    ===================================================== */

    const pageInput =
        document.getElementById("pageInput");

    const pageTotal =
        document.getElementById("pageTotal");

    const prevPage =
        document.getElementById("prevPage");

    const nextPage =
        document.getElementById("nextPage");

    if (pageInput) {

        pageInput.value = "";

    }

    if (pageTotal) {

        pageTotal.textContent = "–";

    }

    if (prevPage) {

        prevPage.disabled = true;

    }

    if (nextPage) {

        nextPage.disabled = true;

    }


    /* =====================================================
       07. ACTUALIZAR EL TÍTULO
    ===================================================== */

    const nombres = {

        pets: "Selecciona un PETS",

        fds: "Selecciona una FDS",

        manuales: "Selecciona un Manual"

    };

    const nombre =
        nombres[tipo] || "Selecciona un documento";

    updateTopBar(nombre, "");


    /* =====================================================
       08. ACTUALIZAR LA PANTALLA DE BIENVENIDA
    ===================================================== */

    const titulo =
        document.getElementById("emptyStateTitle");

    const descripcion =
        document.getElementById("emptyStateSub");

    if (titulo) {

        titulo.textContent = nombre;

    }

    if (descripcion) {

        descripcion.textContent =
            "Selecciona un documento del panel izquierdo para visualizarlo aquí.";

    }

    toggleEmptyState(true);

}

// ================================
// 📄 OPEN PDF (VERSIÓN MEJORADA)
// ================================

async function openPDF(path, petName, areaName, petData = {}, recovery = {}) {
    const bucket = petData.bucket || "pets";
    const operation = pdfOperation.begin();
    loading = true;
    currentPath = path;
    currentBucket = bucket;
    const pet = bucket === "pets" ? config.pets.find(item => item.nombre === petName) : null;
    currentDocument = { ...pet, ...petData, path, bucket, nombre: petName, area: areaName };
    const metadata = documentMetadata(currentDocument, path, areaName);
    hideFatalError();
    closeExplorer();
    closeSearchPanel();
    clearExplorer();
    clearExplorerSearch(false);
    viewer.destroy();
    setDocumentControls(false);
    toggleEmptyState(false);
    updateTopBar(petName, [areaName, metadata.version ? `Revisión ${metadata.version}` : "Revisión no registrada"].filter(Boolean).join(" · "));
    const state = document.getElementById("documentState");
    state.hidden = true;
    document.getElementById("documentInfoBtn").hidden = bucket !== "pets";
    document.getElementById("documentInfoBtn").disabled = true;
    document.getElementById("documentInfoDialog").close();
    document.getElementById("explorerBtn").style.display = bucket === "pets" ? "" : "none";
    const documentCode = petData.codigo || (bucket === "pets" && petName.match(/^\d+/)
        ? `PET ${petName.match(/^\d+/)[0].padStart(3, "0")}` : "PDF");
    downloadLoader.show({
        name: petName, area: areaName, library: bucket,
        code: documentCode + (metadata.version ? ` · REV. ${metadata.version}` : ""),
        title: "Conectando con el documento…"
    });
    document.getElementById("viewerContainer").setAttribute("aria-busy", "true");
    try {
        await reconnect(async attempt => {
            const url = attempt === 0 && recovery.url ? recovery.url : await buildPDFUrl(path, bucket);
            if (!operation.current()) return;
            // PDF.js descarga y solicita rangos directamente; no duplicamos el archivo en una caché RAM.
            await viewer.load(url, bucket, {
                signal: operation.signal,
                onProgress: ({ loaded, total }) => {
                    if (operation.current()) downloadLoader.update(loaded, total);
                },
                onFirstPage: () => {
                    if (!operation.current()) return;
                    zoom.resetForDocument(viewer.scale);
                    downloadLoader.hide();
                    setDocumentControls(true);
                    document.getElementById("searchPdfBtn").disabled = true;
                    document.getElementById("explorerBtn").disabled = true;
                    document.getElementById("indexStatus").textContent = "Preparando búsqueda e índice…";
                }
            });
        }, { signal: operation.signal, onRetry: () => {
            if (operation.current()) document.getElementById("indexStatus").textContent = "Reconectando con el documento…";
        }});
        if (!operation.current()) return;
        if (document.getElementById("documentInfoDialog").open) {
            document.getElementById("documentInfoBtn").click();
        }
        document.getElementById("documentInfoBtn").disabled = bucket !== "pets";
        if (bucket === "pets") renderExplorer();
        document.getElementById("searchPdfBtn").disabled = !viewer.searchReady;
        document.getElementById("explorerBtn").disabled = !getContentEntries().length;
        document.getElementById("indexStatus").textContent = viewer.hasExtractedText
            ? "Búsqueda lista" : "PDF sin texto extraíble; la búsqueda requiere OCR";
        if (recovery.page > 1) await viewer.scrollToHeading({ page: Math.min(recovery.page, viewer.pdfDoc.numPages) });
        rememberDocument();
        downloadLoader.hide();
    } catch (error) {
        if (!operation.current() || operation.signal.aborted) return;
        console.error("Error al abrir el PDF:", error);
        downloadLoader.hide();
        viewer.destroy();
        setDocumentControls(false);
        showFatalError("No se pudo abrir el documento", path, { bucket, petName, areaName, petData, recovery });
    } finally {
        if (operation.current()) {
            loading = false;
            document.getElementById("viewerContainer").setAttribute("aria-busy", "false");
        }
    }
}

function setDocumentControls(enabled) {
    for (const id of ["prevPage", "nextPage", "pageInput", "zoomIn", "zoomOut", "zoomLabel", "fitWidth", "searchPdfBtn", "explorerBtn"]) {
        const control = document.getElementById(id);
        if (control) control.disabled = !enabled;
    }
    if (enabled && viewer?.pdfDoc) updatePageUI(viewer.currentPage, viewer.pdfDoc.numPages);
    else document.getElementById("indexStatus").textContent = "";
}

function pdfVersionDate(version) {
    if (!viewer?.searchReady || !version) return null;
    const matching = extractChangeControl(viewer.pageTextFragments).records
        .filter(row => Number(row.version) === Number(version));
    const dates = new Set(matching.map(row => row.fecha));
    return dates.size === 1 ? matching[0].fecha : null;
}

function renderDocumentChanges(container, metadata) {
    const heading = document.createElement("h3");
    heading.textContent = "Historial de cambios";
    container.append(heading);
    if (!viewer?.searchReady) {
        const note = document.createElement("p");
        note.textContent = loading ? "Preparando la lectura del control de cambios…" : "Este PDF no tiene texto extraíble para leer el historial automáticamente. Consulta el control de cambios directamente en el documento.";
        container.append(note);
        return;
    }
    const result = extractChangeControl(viewer.pageTextFragments);
    const fromPdf = result.records.length > 0;
    const history = fromPdf ? result.records : (Array.isArray(metadata.historial) ? metadata.historial : []);
    const note = document.createElement("p");
    note.className = "change-source-note";
    note.textContent = fromPdf
        ? "Lectura automática del PDF. Consulta la página de origen para verificar los registros."
        : result.sourcePages.length
            ? "Se encontró la sección, pero no se pudo interpretar su tabla completa."
            : "No se pudo detectar una tabla de control de cambios en el texto del PDF.";
    container.append(note);
    if (!fromPdf && history.length) {
        const catalogNote = document.createElement("p");
        catalogNote.textContent = "Registros disponibles en el catálogo.";
        container.append(catalogNote);
    }
    if (result.partial && fromPdf) {
        const warning = document.createElement("p");
        warning.textContent = "Algunas filas requieren revisión en el PDF.";
        container.append(warning);
    }
    if (history.length) {
        const scroll = document.createElement("div");
        scroll.className = "change-history-scroll";
        scroll.tabIndex = 0;
        scroll.setAttribute("role", "region");
        scroll.setAttribute("aria-label", "Tabla de control de cambios");
        const table = document.createElement("table");
        const caption = document.createElement("caption");
        caption.textContent = history.length + (history.length === 1 ? " cambio registrado" : " cambios registrados");
        table.append(caption);
        const head = document.createElement("thead");
        const header = document.createElement("tr");
        for (const label of ["Versión", "Fecha", "Descripción del cambio"]) {
            const cell = document.createElement("th");
            cell.scope = "col";
            cell.textContent = label;
            header.append(cell);
        }
        head.append(header);
        table.append(head);
        const body = document.createElement("tbody");
        for (const revision of history) {
            const row = document.createElement("tr");
            const fields = [
                ["Versión", revision.version || "—"],
                ["Fecha", revision.fecha || "No registrada"],
                ["Descripción del cambio", revision.descripcion || "Sin descripción"]
            ];
            for (const [label, value] of fields) {
                const cell = document.createElement("td");
                cell.dataset.label = label;
                cell.textContent = value;
                row.append(cell);
            }
            if (revision.page) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = "Página " + revision.page;
                button.addEventListener("click", () => openChangePage(result.destinations.find(item => item.page === revision.page) || { page: revision.page }));
                row.lastElementChild.append(document.createElement("br"), button);
            }
            body.append(row);
        }
        table.append(body);
        scroll.append(table);
        container.append(scroll);
    }
    for (const page of result.sourcePages) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "change-page-button";
        button.textContent = "Ver control de cambios · página " + page;
        button.addEventListener("click", () => openChangePage(result.destinations.find(item => item.page === page) || { page }));
        container.append(button);
    }
}

async function openChangePage(destination) {
    if (currentBucket !== "pets" || !viewer?.pdfDoc) return;
    document.getElementById("documentInfoDialog").close();
    closeExplorer();
    closeSearchPanel();
    await viewer.scrollToHeading(destination);
}

function initializeDocumentInfo() {
    const dialog = document.getElementById("documentInfoDialog");
    document.getElementById("closeDocumentInfo").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    document.getElementById("documentInfoBtn").addEventListener("click", () => {
        if (!currentDocument || currentBucket !== "pets") return;
        const metadata = documentMetadata(currentDocument, currentPath, currentDocument.area);
        const content = document.getElementById("documentInfoContent");
        content.replaceChildren();
        for (const [label, value] of Object.entries({
            Documento: currentDocument.nombre, Biblioteca: currentBucket.toUpperCase(),
            "Área / categoría": currentDocument.area, Revisión: metadata.version || "No registrada",
            "Fecha de la versión (PDF)": pdfVersionDate(metadata.version) || "No identificada",
            ...(metadata.fechaRevision ? { "Fecha de revisión en catálogo": metadata.fechaRevision } : {}),
        })) {
            const row = document.createElement("p");
            const title = document.createElement("strong");
            title.textContent = label + ": ";
            row.append(title, document.createTextNode(value || "—"));
            content.append(row);
        }
        renderDocumentChanges(content, metadata);
        dialog.showModal();
    });
}

// ================================
// 📍 TASK SELECTION
// ================================

async function handleTaskSelection(taskId){

    if(!viewer){

        return;

    }

    try{

        await viewer.scrollToTask(taskId);

    }

    catch(error){

        console.error(

            "TASK NAVIGATION ERROR",

            error

        );

    }

}

// ================================
// 🔝 TOP BAR
// ================================

function updateTopBar(petName, areaName) {
    const nameEl = document.getElementById("topBarPetName");
    const areaEl = document.getElementById("topBarArea");
    if (nameEl) nameEl.textContent = petName  || "PET";
    if (areaEl) areaEl.textContent = areaName || "";
}

// ================================
// 📄 ESTADO VACÍO
// ================================

function toggleEmptyState(show) {
    document.getElementById("emptyState")?.classList.toggle("hidden", !show);
}

// ================================
// 🔢 NAVEGACIÓN DE PÁGINAS
// ================================

function initializePageNav() {

    const prevBtn   = document.getElementById("prevPage");
    const nextBtn   = document.getElementById("nextPage");
    const pageInput = document.getElementById("pageInput");
    
    function goToPage() {

        if (!viewer?.pdfDoc) return;

        const val = parseInt(pageInput.value, 10);

        if (
            !isNaN(val) &&
            val >= 1 &&
            val <= viewer.pdfDoc.numPages
        ) {
            viewer.scrollToPage(val);
        }
        else {
            pageInput.value = viewer.currentPage;
        }
    }

    prevBtn?.addEventListener("click", () => {
        if (!viewer?.pdfDoc) return;
        viewer.scrollToPage(viewer.currentPage - 1);
    });

    nextBtn?.addEventListener("click", () => {
        if (!viewer?.pdfDoc) return;
        viewer.scrollToPage(viewer.currentPage + 1);
    });

    pageInput?.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            goToPage();
        }
    });

    pageInput?.addEventListener("change", goToPage);

    pageInput?.addEventListener("blur", () => {

        if (!viewer?.pdfDoc)
            return;

        pageInput.value = viewer.currentPage;
    });
}

// ================================
// 🔢 UI DE PÁGINAS
// ================================

function updatePageUI(currentPage, totalPages) {
    const pageInput = document.getElementById("pageInput");
    const pageTotal = document.getElementById("pageTotal");
    const prevBtn   = document.getElementById("prevPage");
    const nextBtn   = document.getElementById("nextPage");

    if (pageInput) pageInput.value        = currentPage;
    if (pageTotal) pageTotal.textContent  = totalPages;
    if (prevBtn)   prevBtn.disabled       = currentPage <= 1;
    if (nextBtn)   nextBtn.disabled       = currentPage >= totalPages;
}

// ================================
// 🔐 SUPABASE
// ================================

function createSupabaseClient(url, key) {
    supabase = createClient(url, key);
}

async function loadConfig() {
    const data = await reconnect(async () => {
        const r = await fetch("./config.json", {cache:"no-cache"});
        if (!r.ok) throw Object.assign(new Error("No se pudo cargar config"), {status:r.status});
        return r.json();
    });
    
    return data;
}
// ================================
// ⏳ SPLASH LOADER
// ================================

function togglePDFSplash(show) {
    document.getElementById("pdfSplashLoader")
        ?.classList.toggle("show", show);
}

// ================================
// 🔗 SIGNED URL
// ================================

async function buildPDFUrl(
    path,
    bucket = "pets"
) {

    if (!path) {

        throw new Error(
            "No se ha indicado la ruta del PDF"
        );

    }

    const { data, error } = await supabase
        .storage
        .from(bucket)
        .createSignedUrl(path, 3600);

    if (error) {

        throw error;

    }

    return data.signedUrl;

}

// ================================
// ⌨️ KEYBOARD
// ================================

function initializeKeyboard() {

    document.addEventListener("keydown", e => {

        const key = e.key;
        if (e.defaultPrevented || e.target.closest("#explorerPanel, #searchPanel, #requestPanel, dialog")) return;
        if (e.target.closest("input, textarea, select, [contenteditable=true]")) return;

        // Bloquear guardado e impresión
        if (e.ctrlKey && (key === "s" || key === "p")) {
            e.preventDefault();
            return;
        }

        // Zoom teclado — delegar a ZoomManager
        if (e.ctrlKey) {
            if (key === "+" || key === "=") {
                e.preventDefault();
                zoom?.step(+1);
            }
            if (key === "-") {
                e.preventDefault();
                zoom?.step(-1);
            }
            if (key === "0") {
                e.preventDefault();
                zoom?.zoomTo(1);
            }
            return;
        }

        // Flechas → páginas (solo si el foco no está en un input)
        if (document.activeElement?.tagName === "INPUT") return;

        if (key === "ArrowRight" && viewer?.pdfDoc) {
            e.preventDefault();
            viewer?.scrollToPage((viewer.currentPage || 0) + 1);
        }
        if (key === "ArrowLeft" && viewer?.pdfDoc) {
            e.preventDefault();
            viewer?.scrollToPage((viewer.currentPage || 0) - 1);
        }
    });
}

// ================================
// 📐 RESIZE
// ================================

function initializeResize() {

    let t = null;

    window.addEventListener("resize", () => {

        clearTimeout(t);
        isMobile = window.matchMedia("(max-width: 900px)").matches;

        const active = document.activeElement;

        if (
            active &&
            (
                active.id === "pageInput" ||
                active.tagName === "INPUT"
            )
        ){
            return;
        }

        t = setTimeout(() => {
            if (!viewer || !zoom) return;
            // Si estamos en modo fit, recalcular; si no, re-renderizar al zoom actual.
            // force=true → re-renderiza para reajustar nitidez aunque la escala sea igual.
            if (zoom.isFitMode) {
                zoom._calcFitScale().then(s => s && zoom.zoomTo(s));
            } else {
                viewer.setScale(zoom.targetZoom, null, true);
            }
        }, 280);

    }, { passive: true });
}

// ================================
// 👁️ VISIBILITY (renovar URL si expiró)
// ================================

const resumeKey = "visor-document-resume-v1";
let reconnecting = false;
let resumeFailed = false;
let lastResumeAttempt = 0;

function rememberDocument() {
    if (!currentDocument || !currentPath || !viewer?.pdfDoc) return;
    try { sessionStorage.setItem(resumeKey, JSON.stringify({
        path: currentPath, bucket: currentBucket, nombre: currentDocument.nombre,
        area: currentDocument.area, page: viewer.currentPage || 1, data: currentDocument
    })); } catch { /* El almacenamiento puede estar bloqueado. */ }
}

async function restoreSuspendedDocument() {
    let saved;
    try { saved = resumeRecord(JSON.parse(sessionStorage.getItem(resumeKey))); } catch { return; }
    if (!saved || currentDocument) return;
    try {
        if (saved.bucket !== documentosManager.bibliotecaActual) await sidebar.setBiblioteca(saved.bucket);
        // La selección de otra biblioteca o documento invalida este intento.
        if (currentDocument || documentosManager.bibliotecaActual !== saved.bucket) return;
        for (const button of document.querySelectorAll(".biblioteca-btn")) {
            const selected = button.dataset.biblioteca === saved.bucket;
            button.classList.toggle("active", selected);
            button.setAttribute("aria-pressed", String(selected));
        }
        await openPDF(saved.path, saved.nombre, saved.area, {...saved.data, bucket:saved.bucket}, {page:saved.page});
    } catch { /* La interfaz conserva los controles de recuperación del documento. */ }
}

async function recoverVisibleDocument() {
    if (document.hidden || navigator.onLine === false || loading || reconnecting || !currentDocument || !currentPath) return;
    const expired = Date.now() - (viewer?.loadedAt || 0) > 50 * 60 * 1000;
    if (viewer?.pdfDoc && !expired && !resumeFailed) return;
    if (Date.now() - lastResumeAttempt < 10000) return;
    lastResumeAttempt = Date.now();
    reconnecting = true;
    const saved = {path:currentPath,bucket:currentBucket,document:currentDocument,page:viewer?.currentPage || 1};
    document.getElementById("indexStatus").textContent = "Reconectando…";
    try {
        // Comprobar acceso antes de retirar el PDF que todavía puede leerse.
        const url = await reconnect(() => buildPDFUrl(saved.path, saved.bucket));
        if (currentDocument !== saved.document || document.hidden) return;
        await openPDF(saved.path, saved.document.nombre, saved.document.area, saved.document, {page:saved.page,url});
        resumeFailed = !viewer?.pdfDoc;
    } catch {
        resumeFailed = true;
        if (currentDocument === saved.document) document.getElementById("indexStatus").textContent = "No se pudo reconectar. Conservamos el documento; volveremos a intentar al recuperar la conexión.";
    } finally { reconnecting = false; }
}

function initializeVisibility() {
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) rememberDocument();
        else recoverVisibleDocument();
    });
    window.addEventListener("pagehide", rememberDocument);
    window.addEventListener("pageshow", () => recoverVisibleDocument());
}

function initializeOnlineStatus() {
    window.addEventListener("offline", () => {
        rememberDocument();
        document.getElementById("indexStatus").textContent = "Sin conexión. El documento abierto puede seguir disponible.";
    });
    window.addEventListener("online", () => {
        document.getElementById("indexStatus").textContent = "Conexión restablecida";
        lastResumeAttempt = 0;
        recoverVisibleDocument();
    });
}

// ================================
// 🚨 ERROR UI
// ================================

function showFatalError(
    message,
    retryPath,
    retryInfo = {}
) {

    let overlay = document.getElementById("errorOverlay");
    if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "errorOverlay";
        overlay.style.cssText =
            "position:absolute;inset:0;z-index:600;display:flex;align-items:center;justify-content:center;";
        document.getElementById("viewerContainer")?.appendChild(overlay);
    }

    overlay.innerHTML = `
        <div class="fatal-error">
            <div class="fatal-error-icon">⚠️</div>
            <div class="fatal-error-title">${message}</div>
            <div class="fatal-error-message">Verifica tu conexión, comprueba que el documento esté disponible o intenta nuevamente.</div>
            ${retryPath ? `<button class="fatal-error-retry" onclick="window.__retryPDF()">Reintentar</button>` : ""}
        </div>`;

    if (retryPath) {

        window.__retryPDF = () => {

            overlay.remove();

            currentPath = null;

            openPDF(

                retryPath,

                retryInfo.petName,

                retryInfo.areaName,

                {
                    ...(retryInfo.petData || {}),

                    bucket:
                        retryInfo.bucket || "pets"
                }, retryInfo.recovery || {}

            );

        };

    }
}

function hideFatalError() {

    const overlay = document.getElementById("errorOverlay");

    if (overlay) {
        overlay.remove();
    }

    window.__retryPDF = null;

}

// ================================
// EXTRACT PDF VERSION
// ================================

// ================================
// 🔒 BLOQUEAR MENÚ CONTEXTUAL
// ================================

document.addEventListener("contextmenu", e => e.preventDefault());

// ================================
// 🌍 DEBUG
// ================================

window.app = {
    getViewer()   { return viewer;   },
    getZoom()     { return zoom;     },
    getSidebar()  { return sidebar;  },
    getSupabase() { return supabase; }
};

