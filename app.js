// Global state variables
let img = null;
let currentMode = 'grid'; // 'grid' or 'pixel'
let zoomLevel = 1.0;
let selectedCell = null;
let cells = []; // Array of {x, y, w, h, col, row, index}

// DOM Elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileInfo = document.getElementById('fileInfo');
const btnGridMode = document.getElementById('btnGridMode');
const btnPixelMode = document.getElementById('btnPixelMode');
const gridParams = document.getElementById('gridParams');
const pixelParams = document.getElementById('pixelParams');
const accordionTrigger = document.getElementById('accordionTrigger');
const accordionContent = document.getElementById('accordionContent');

// Inputs
const inputCols = document.getElementById('inputCols');
const inputRows = document.getElementById('inputRows');
const cellWidth = document.getElementById('cellWidth');
const cellHeight = document.getElementById('cellHeight');
const offsetX = document.getElementById('offsetX');
const offsetY = document.getElementById('offsetY');
const spacingX = document.getElementById('spacingX');
const spacingY = document.getElementById('spacingY');
const prefixInput = document.getElementById('prefixInput');
const formatSelect = document.getElementById('formatSelect');

// Buttons & Actions
const btnExportAll = document.getElementById('btnExportAll');
const progressContainer = document.getElementById('progressContainer');
const progressFill = document.getElementById('progressFill');
const progressText = document.getElementById('progressText');
const btnZoomIn = document.getElementById('btnZoomIn');
const btnZoomOut = document.getElementById('btnZoomOut');
const btnZoomReset = document.getElementById('btnZoomReset');
const boardWrapper = document.getElementById('boardWrapper');
const gridBoard = document.getElementById('gridBoard');
const boardPlaceholder = document.getElementById('boardPlaceholder');
const sourceImage = document.getElementById('sourceImage');
const overlayCanvas = document.getElementById('overlayCanvas');
const imageMeta = document.getElementById('imageMeta');

// Inspector Elements
const cellInspector = document.getElementById('cellInspector');
const btnCloseInspector = document.getElementById('btnCloseInspector');
const cellPreviewCanvas = document.getElementById('cellPreviewCanvas');
const inspectorIndex = document.getElementById('inspectorIndex');
const inspectorCoords = document.getElementById('inspectorCoords');
const inspectorSize = document.getElementById('inspectorSize');
const btnDownloadCell = document.getElementById('btnDownloadCell');

// Initialize events
document.addEventListener('DOMContentLoaded', () => {
    initEvents();
});

function initEvents() {
    // Drop zone click and drag events
    dropZone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', handleFileSelect);
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            fileInput.files = e.dataTransfer.files;
            handleFileSelect();
        }
    });

    // Toggle Modes
    btnGridMode.addEventListener('click', () => setMode('grid'));
    btnPixelMode.addEventListener('click', () => setMode('pixel'));

    // Input listeners to trigger redraw
    const redrawInputs = [
        inputCols, inputRows, cellWidth, cellHeight, 
        offsetX, offsetY, spacingX, spacingY
    ];
    redrawInputs.forEach(input => {
        input.addEventListener('input', () => {
            calculateGrid();
            drawOverlay();
        });
    });

    // Accordion Toggle
    accordionTrigger.addEventListener('click', () => {
        accordionTrigger.classList.toggle('open');
        accordionContent.classList.toggle('hidden');
    });

    // Zoom buttons
    btnZoomIn.addEventListener('click', () => adjustZoom(0.1));
    btnZoomOut.addEventListener('click', () => adjustZoom(-0.1));
    btnZoomReset.addEventListener('click', () => setZoom(1.0));

    // Export functionality
    btnExportAll.addEventListener('click', exportAllSprites);
    
    // Canvas Mouse Click/Hover for cell inspection
    overlayCanvas.addEventListener('mousemove', handleCanvasHover);
    overlayCanvas.addEventListener('click', handleCanvasClick);
    
    // Close Inspector
    btnCloseInspector.addEventListener('click', hideInspector);
    btnDownloadCell.addEventListener('click', downloadSingleCell);
}

// Mode Selector
function setMode(mode) {
    currentMode = mode;
    if (mode === 'grid') {
        btnGridMode.classList.add('active');
        btnPixelMode.classList.remove('active');
        gridParams.classList.remove('hidden');
        pixelParams.classList.add('hidden');
    } else {
        btnGridMode.classList.remove('active');
        btnPixelMode.classList.add('active');
        gridParams.classList.add('hidden');
        pixelParams.classList.remove('hidden');
    }
    calculateGrid();
    drawOverlay();
}

// Handle selected file
function handleFileSelect() {
    const file = fileInput.files[0];
    if (!file) return;

    // Load file info
    const reader = new FileReader();
    reader.onload = function(e) {
        sourceImage.src = e.target.result;
        sourceImage.onload = function() {
            img = sourceImage;
            
            // UI adjustments
            boardPlaceholder.style.display = 'none';
            sourceImage.style.display = 'block';
            
            // Set canvas size matching image dimensions
            overlayCanvas.width = img.width;
            overlayCanvas.height = img.height;
            
            // Setup board dimensions
            gridBoard.style.width = img.width + 'px';
            gridBoard.style.height = img.height + 'px';
            
            // Update metadata header
            imageMeta.innerHTML = `
                <span class="meta-item"><i class="fa-regular fa-image"></i> <strong>${file.name}</strong> (${img.width} x ${img.height} px)</span>
            `;
            
            btnExportAll.disabled = false;
            
            // Auto fit zoom if image is too large
            fitZoom(img.width, img.height);
            
            // Calculate and draw grid
            calculateGrid();
            drawOverlay();
        };
    };
    reader.readAsDataURL(file);
}

// Fit zoom dynamically
function fitZoom(imgW, imgH) {
    const wrapperW = boardWrapper.clientWidth - 80;
    const wrapperH = boardWrapper.clientHeight - 80;
    
    if (imgW > wrapperW || imgH > wrapperH) {
        const scaleW = wrapperW / imgW;
        const scaleH = wrapperH / imgH;
        setZoom(Math.min(scaleW, scaleH, 1.0));
    } else {
        setZoom(1.0);
    }
}

// Zoom helpers
function adjustZoom(amount) {
    let nextZoom = zoomLevel + amount;
    nextZoom = Math.max(0.1, Math.min(nextZoom, 3.0));
    setZoom(nextZoom);
}

function setZoom(val) {
    zoomLevel = parseFloat(val.toFixed(2));
    gridBoard.style.transform = `scale(${zoomLevel})`;
}

// Main Grid Math logic
function calculateGrid() {
    if (!img) return;

    cells = [];
    const w = img.width;
    const h = img.height;
    
    const ox = Math.max(0, parseInt(offsetX.value) || 0);
    const oy = Math.max(0, parseInt(offsetY.value) || 0);
    const sx = Math.max(0, parseInt(spacingX.value) || 0);
    const sy = Math.max(0, parseInt(spacingY.value) || 0);

    let cellW = 0;
    let cellH = 0;
    let cols = 0;
    let rows = 0;

    if (currentMode === 'grid') {
        cols = Math.max(1, parseInt(inputCols.value) || 1);
        rows = Math.max(1, parseInt(inputRows.value) || 1);
        
        // cellWidth = (totalWidth - offset - gaps) / columns
        cellW = (w - ox - (cols - 1) * sx) / cols;
        cellH = (h - oy - (rows - 1) * sy) / rows;
    } else {
        cellW = Math.max(1, parseInt(cellWidth.value) || 32);
        cellH = Math.max(1, parseInt(cellHeight.value) || 32);
        
        // cols = floor((totalWidth - offset + gap) / (cellWidth + gap))
        cols = Math.floor((w - ox + sx) / (cellW + sx));
        rows = Math.floor((h - oy + sy) / (cellH + sy));
    }

    if (cellW <= 0 || cellH <= 0 || cols <= 0 || rows <= 0) return;

    let index = 0;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const cx = ox + c * (cellW + sx);
            const cy = oy + r * (cellH + sy);
            
            // Check boundaries
            if (cx + cellW <= w && cy + cellH <= h) {
                cells.push({
                    x: cx,
                    y: cy,
                    w: cellW,
                    h: cellH,
                    col: c,
                    row: r,
                    index: index++
                });
            }
        }
    }
}

// Drawing overlays in overlayCanvas
function drawOverlay() {
    if (!img) return;

    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    
    // Draw cells
    cells.forEach(cell => {
        // Outline box
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.7)'; // Cyan glow
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(cell.x, cell.y, cell.w, cell.h);

        // Highlight selected cell
        if (selectedCell && selectedCell.index === cell.index) {
            ctx.fillStyle = 'rgba(236, 72, 153, 0.25)'; // Pink overlay
            ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
            
            ctx.strokeStyle = 'rgba(236, 72, 153, 0.9)';
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.strokeRect(cell.x, cell.y, cell.w, cell.h);
        }
    });
}

// Find hovered cell on canvas
function getCellFromCoords(x, y) {
    return cells.find(cell => 
        x >= cell.x && x <= cell.x + cell.w &&
        y >= cell.y && y <= cell.y + cell.h
    );
}

// Mouse movement hover state
function handleCanvasHover(e) {
    if (!img) return;
    
    const rect = overlayCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoomLevel;
    const y = (e.clientY - rect.top) / zoomLevel;
    
    const hoveredCell = getCellFromCoords(x, y);
    if (hoveredCell) {
        overlayCanvas.style.cursor = 'pointer';
    } else {
        overlayCanvas.style.cursor = 'crosshair';
    }
}

// Canvas cell selection
function handleCanvasClick(e) {
    if (!img) return;

    const rect = overlayCanvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / zoomLevel;
    const y = (e.clientY - rect.top) / zoomLevel;
    
    const clickedCell = getCellFromCoords(x, y);
    if (clickedCell) {
        selectedCell = clickedCell;
        drawOverlay();
        showInspector(clickedCell);
    } else {
        selectedCell = null;
        drawOverlay();
        hideInspector();
    }
}

// Show selected item inspector drawer
function showInspector(cell) {
    cellInspector.classList.remove('hidden');
    
    // Fill text metadata
    inspectorIndex.textContent = `#${cell.index + 1} (Sütun: ${cell.col + 1}, Satır: ${cell.row + 1})`;
    inspectorCoords.textContent = `X: ${Math.round(cell.x)}px, Y: ${Math.round(cell.y)}px`;
    inspectorSize.textContent = `${Math.round(cell.w)}x${Math.round(cell.h)} px`;
    
    // Crop & render to preview canvas
    cellPreviewCanvas.width = cell.w;
    cellPreviewCanvas.height = cell.h;
    
    const pCtx = cellPreviewCanvas.getContext('2d');
    pCtx.clearRect(0, 0, cell.w, cell.h);
    pCtx.drawImage(
        img,
        cell.x, cell.y, cell.w, cell.h, // Source rectangle
        0, 0, cell.w, cell.h            // Target rectangle
    );
}

function hideInspector() {
    cellInspector.classList.add('hidden');
    selectedCell = null;
    drawOverlay();
}

// Download single sprite cell
function downloadSingleCell() {
    if (!selectedCell || !img) return;
    
    const format = formatSelect.value;
    const ext = format === 'image/jpeg' ? 'jpg' : 'png';
    const prefix = prefixInput.value || 'sprite_';
    const filename = `${prefix}${selectedCell.index + 1}.${ext}`;
    
    // Generate dataUrl
    const url = cellPreviewCanvas.toDataURL(format);
    
    // Auto download link
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// Export all items and generate ZIP file
async function exportAllSprites() {
    if (!img || cells.length === 0) return;
    
    if (typeof JSZip === 'undefined') {
        alert("Hata: JSZip kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.");
        return;
    }

    const format = formatSelect.value;
    const ext = format === 'image/jpeg' ? 'jpg' : 'png';
    const prefix = prefixInput.value || 'sprite_';
    
    // Show progress loader
    btnExportAll.disabled = true;
    btnExportAll.querySelector('.btn-text').classList.add('hidden');
    btnExportAll.querySelector('.btn-loading').classList.remove('hidden');
    progressContainer.classList.remove('hidden');
    
    // Create Zip
    const zip = new JSZip();
    const tempCanvas = document.createElement('canvas');
    const tCtx = tempCanvas.getContext('2d');
    
    const total = cells.length;
    
    // Render loop
    for (let i = 0; i < total; i++) {
        const cell = cells[i];
        
        tempCanvas.width = cell.w;
        tempCanvas.height = cell.h;
        tCtx.clearRect(0, 0, cell.w, cell.h);
        tCtx.drawImage(
            img,
            cell.x, cell.y, cell.w, cell.h,
            0, 0, cell.w, cell.h
        );
        
        // Convert to blob and add to ZIP
        await new Promise((resolve) => {
            tempCanvas.toBlob((blob) => {
                const filename = `${prefix}${cell.index + 1}.${ext}`;
                zip.file(filename, blob);
                
                // Update progress in UI
                const progress = Math.round(((i + 1) / total) * 100);
                progressFill.style.width = progress + '%';
                progressText.textContent = `%${progress} hazır (${i + 1}/${total})`;
                
                // Allow UI thread to breathe
                setTimeout(resolve, 0);
            }, format);
        });
    }
    
    // Compile and download Zip
    try {
        progressText.textContent = "ZIP paketi oluşturuluyor...";
        const content = await zip.generateAsync({ type: 'blob' }, (metadata) => {
            // Optional: JSZip compression progress can be hooked here
        });
        
        const zipName = `${prefix}spritesheet_pack.zip`;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(content);
        link.download = zipName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        progressText.textContent = "Tamamlandı!";
    } catch (err) {
        console.error(err);
        alert("Zip dosyası oluşturulurken hata meydana geldi.");
    } finally {
        // Reset buttons state
        setTimeout(() => {
            btnExportAll.disabled = false;
            btnExportAll.querySelector('.btn-text').classList.remove('hidden');
            btnExportAll.querySelector('.btn-loading').classList.add('hidden');
            progressContainer.classList.add('hidden');
            progressFill.style.width = '0%';
        }, 1500);
    }
}
