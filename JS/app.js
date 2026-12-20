let modifiedPdfBytes = null;
let originalPdfData = null;
let originalFileName = "";
let currentRenderId = 0;
let activeDownloadUrl = null;

const themes = {
    classic: { r: 0, g: 0, b: 0, name: "Classic" },
    claude: { r: 42, g: 37, b: 34, name: "Claude Warm" },
    chatgpt: { r: 52, g: 53, b: 65, name: "ChatGPT Cool" },
    sepia: { r: 40, g: 35, b: 25, name: "Sepia" },
    midnight: { r: 25, g: 30, b: 45, name: "Midnight Blue" },
    forest: { r: 25, g: 35, b: 30, name: "Forest Green" }
};

const pdfJsSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js";
const pdfWorkerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js";
const pdfLibSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.11.0/pdf-lib.min.js";
let pdfLibReadyPromise = null;

function getElements() {
    return {
        fileInput: document.getElementById("fileInput"),
        themeSelector: document.getElementById("themeSelector"),
        progressContainer: document.getElementById("progressContainer"),
        progressBar: document.getElementById("progressBar"),
        progressText: document.getElementById("progressText"),
        pdfContainer: document.getElementById("pdfContainer"),
        downloadBtn: document.getElementById("downloadBtn"),
        uploadLabel: document.querySelector(".custom-file-upload")
    };
}

function loadPdfLibraries() {
    if (pdfLibReadyPromise) return pdfLibReadyPromise;

    pdfLibReadyPromise = new Promise((resolve, reject) => {
        if (window.pdfjsLib && window.PDFLib) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;
            resolve();
            return;
        }

        const pdfJsScript = document.createElement("script");
        pdfJsScript.src = pdfJsSrc;
        pdfJsScript.crossOrigin = "anonymous";
        pdfJsScript.referrerPolicy = "no-referrer";

        pdfJsScript.onload = () => {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;

            const pdfLibScript = document.createElement("script");
            pdfLibScript.src = pdfLibSrc;
            pdfLibScript.crossOrigin = "anonymous";
            pdfLibScript.referrerPolicy = "no-referrer";

            pdfLibScript.onload = () => resolve();
            pdfLibScript.onerror = (err) => {
                pdfLibReadyPromise = null;
                reject(err);
            };
            document.head.appendChild(pdfLibScript);
        };

        pdfJsScript.onerror = (err) => {
            pdfLibReadyPromise = null;
            reject(err);
        };
        document.head.appendChild(pdfJsScript);
    });

    return pdfLibReadyPromise;
}

async function ensurePdfLibraries() {
    try {
        await loadPdfLibraries();
    } catch (e) {
        alert("Unable to load PDF libraries. Please check your connection and try again.");
        throw e;
    }
}

function getSelectedTheme() {
    const { themeSelector } = getElements();
    const key = themeSelector ? themeSelector.value : "classic";
    return { key, theme: themes[key] || themes.classic };
}

function applyThemeBackground(theme) {
    document.body.style.backgroundColor = `rgb(${theme.r}, ${theme.g}, ${theme.b})`;
}

function handleFile(file) {
    if (!file) return;

    const { progressContainer, downloadBtn } = getElements();
    originalFileName = file.name.replace(/\.pdf$/i, "");

    const fileReader = new FileReader();
    fileReader.onload = async function () {
        const fileData = new Uint8Array(this.result);
        await ensurePdfLibraries();

        originalPdfData = fileData;
        if (progressContainer) progressContainer.style.display = "block";
        if (downloadBtn) downloadBtn.style.display = "none";

        await renderPDF(fileData);
    };
    fileReader.readAsArrayBuffer(file);
}

async function renderPDF(pdfData) {
    const renderId = ++currentRenderId;
    const { theme } = getSelectedTheme();
    const { progressBar, progressText, pdfContainer, progressContainer } = getElements();

    applyThemeBackground(theme);

    const pdf = await window.pdfjsLib.getDocument({ data: pdfData }).promise;
    if (renderId !== currentRenderId) return;

    modifiedPdfBytes = null;
    if (progressBar) progressBar.style.width = "0%";
    if (progressText) progressText.innerText = `0/${pdf.numPages}`;
    if (pdfContainer) pdfContainer.innerHTML = "";

    const CHUNK_SIZE = 50;
    const chunks = [];
    const totalPages = pdf.numPages;

    for (let chunkStart = 0; chunkStart < totalPages; chunkStart += CHUNK_SIZE) {
        if (renderId !== currentRenderId) return;

        const chunkDoc = await window.PDFLib.PDFDocument.create();
        const chunkEnd = Math.min(chunkStart + CHUNK_SIZE, totalPages);

        for (let i = chunkStart; i < chunkEnd; i++) {
            if (renderId !== currentRenderId) return;

            const percent = ((i + 1) / totalPages) * 100;
            if (progressBar) progressBar.style.width = `${percent}%`;
            if (progressText) progressText.innerText = `${i + 1}/${totalPages}`;

            const page = await pdf.getPage(i + 1);
            const scale = 3;
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d", { willReadFrequently: true });

            canvas.width = viewport.width;
            canvas.height = viewport.height;

            await page.render({ canvasContext: ctx, viewport }).promise;
            if (renderId !== currentRenderId) return;

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;

            const bgR = theme.r;
            const bgG = theme.g;
            const bgB = theme.b;

            for (let j = 0; j < data.length; j += 4) {
                const r = data[j];
                const g = data[j + 1];
                const b = data[j + 2];

                const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
                const factor = 1 - brightness / 255;

                data[j] = bgR + (255 - bgR) * factor;
                data[j + 1] = bgG + (255 - bgG) * factor;
                data[j + 2] = bgB + (255 - bgB) * factor;
            }
            ctx.putImageData(imageData, 0, 0);

            if (renderId !== currentRenderId) return;

            if (i < 20 && pdfContainer) {
                canvas.style.maxWidth = "100%";
                canvas.style.height = "auto";
                pdfContainer.appendChild(canvas);
            }

            const imgBytes = await new Promise((resolve) =>
                canvas.toBlob((blob) => blob.arrayBuffer().then(resolve), "image/png")
            );
            if (renderId !== currentRenderId) return;

            const pngImage = await chunkDoc.embedPng(imgBytes);
            const newPage = chunkDoc.addPage([viewport.width, viewport.height]);
            newPage.drawImage(pngImage, {
                x: 0,
                y: 0,
                width: viewport.width,
                height: viewport.height
            });

            if (i >= 20) {
                canvas.width = 1;
                canvas.height = 1;
                ctx.clearRect(0, 0, 1, 1);
            }

            page.cleanup();
        }

        if (renderId !== currentRenderId) return;
        const chunkBytes = await chunkDoc.save();
        chunks.push(chunkBytes);

        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    if (renderId !== currentRenderId) return;
    if (progressText) progressText.innerText = "Merging PDF chunks... This may take a moment.";

    const finalPdfDoc = await window.PDFLib.PDFDocument.create();
    for (let i = 0; i < chunks.length; i++) {
        if (renderId !== currentRenderId) return;
        const chunkBytes = chunks[i];
        const chunkDoc = await window.PDFLib.PDFDocument.load(chunkBytes);
        const copiedPages = await finalPdfDoc.copyPages(chunkDoc, chunkDoc.getPageIndices());
        copiedPages.forEach((page) => finalPdfDoc.addPage(page));
        chunks[i] = null;
    }

    if (progressText) progressText.innerText = "Finalizing...";
    modifiedPdfBytes = await finalPdfDoc.save();
    if (renderId !== currentRenderId) return;

    if (progressContainer) progressContainer.style.display = "none";
    triggerDownload();
}

function triggerDownload() {
    if (!modifiedPdfBytes) return;

    const { key, theme } = getSelectedTheme();
    const { downloadBtn } = getElements();
    const themeName = theme.name.toLowerCase().replace(/\s+/g, "_");

    if (activeDownloadUrl) {
        URL.revokeObjectURL(activeDownloadUrl);
        activeDownloadUrl = null;
    }

    const blob = new Blob([modifiedPdfBytes], { type: "application/pdf" });
    activeDownloadUrl = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = activeDownloadUrl;
    link.download = `${originalFileName || "document"}_${themeName}_${key}_dark.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (downloadBtn) downloadBtn.style.display = "block";
}

function initApp() {
    const { fileInput, themeSelector, downloadBtn, uploadLabel } = getElements();
    const { theme } = getSelectedTheme();
    applyThemeBackground(theme);

    fileInput?.addEventListener("change", (event) => {
        if (event.target.files?.length > 0) {
            handleFile(event.target.files[0]);
        }
    });

    document.body.addEventListener("dragover", (event) => event.preventDefault());
    document.body.addEventListener("drop", (event) => {
        event.preventDefault();
        if (event.dataTransfer?.files?.length > 0) {
            handleFile(event.dataTransfer.files[0]);
        }
    });

    themeSelector?.addEventListener("change", async () => {
        const current = getSelectedTheme().theme;
        applyThemeBackground(current);

        if (originalPdfData) {
            await ensurePdfLibraries();
            const { progressContainer, downloadBtn: dlBtn } = getElements();
            if (progressContainer) progressContainer.style.display = "block";
            if (dlBtn) dlBtn.style.display = "none";
            await renderPDF(originalPdfData);
        }
    });

    uploadLabel?.addEventListener("click", () => {
        loadPdfLibraries().catch(() => {});
    });

    downloadBtn?.addEventListener("click", triggerDownload);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
} else {
    initApp();
}