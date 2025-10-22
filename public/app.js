// TracePattern - FreeSewin Pattern Viewer
class TracePatternApp {
    constructor() {
        this.currentPattern = null;
        this.patternSections = [];
        this.currentSection = 0;
        this.scaleFactor = 1.0;
        this.sectionGrid = { rows: 1, cols: 1 };
        this.canvas = null;
        this.ctx = null;

        // Enhanced features
        this.userMarkers = [];
        this.marginWidth = 30;
        this.isMarkerMode = false;
        this.selectedMarker = null;
        this.marginCanvas = null;
        this.marginCtx = null;

        // Lock system
        this.isScaleLocked = false;

        this.init();
    }

    init() {
        this.registerServiceWorker();
        this.setupEventListeners();
        this.showSection('upload');

        // Include PDF.js from CDN
        this.loadPDFJS();
    }

    async loadPDFJS() {
        try {
            // Try to load PDF.js from CDN
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
            script.onload = () => {
                console.log('PDF.js loaded successfully');
                if (window.pdfjsLib) {
                    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                }
            };
            script.onerror = () => {
                console.warn('Failed to load PDF.js from CDN');
            };
            document.head.appendChild(script);
        } catch (error) {
            console.warn('Error loading PDF.js:', error);
        }
    }

    async registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            try {
                await navigator.serviceWorker.register('/sw.js');
                console.log('Service Worker registered');
            } catch (error) {
                console.log('Service Worker registration failed:', error);
            }
        }
    }

    setupEventListeners() {
        // File upload
        const dropZone = document.getElementById('drop-zone');
        const fileInput = document.getElementById('file-input');

        dropZone.addEventListener('click', () => fileInput.click());
        dropZone.addEventListener('dragover', this.handleDragOver.bind(this));
        dropZone.addEventListener('dragleave', this.handleDragLeave.bind(this));
        dropZone.addEventListener('drop', this.handleDrop.bind(this));
        fileInput.addEventListener('change', this.handleFileSelect.bind(this));

        // Calibration
        document.getElementById('preview-btn').addEventListener('click', this.showPreview.bind(this));
        document.getElementById('calibrate-btn').addEventListener('click', this.calibrateScale.bind(this));
        document.getElementById('start-viewing-btn').addEventListener('click', () => this.showSection('viewer'));

        // Navigation
        document.getElementById('nav-left').addEventListener('click', () => this.navigateDirection('left'));
        document.getElementById('nav-right').addEventListener('click', () => this.navigateDirection('right'));
        document.getElementById('nav-up').addEventListener('click', () => this.navigateDirection('top'));
        document.getElementById('nav-down').addEventListener('click', () => this.navigateDirection('bottom'));
        document.getElementById('back-to-calibration').addEventListener('click', () => this.showSection('calibration'));
        document.getElementById('grid-view-btn').addEventListener('click', () => this.showSection('grid'));
        document.getElementById('back-to-viewer').addEventListener('click', () => this.showSection('viewer'));

        // Enhanced controls
        document.getElementById('marker-toggle').addEventListener('click', this.toggleMarkerMode.bind(this));
        document.getElementById('clear-markers').addEventListener('click', this.clearMarkers.bind(this));
        document.getElementById('margin-slider').addEventListener('input', this.updateMarginWidth.bind(this));

        // Lock controls
        document.getElementById('lock-scale-btn').addEventListener('click', this.toggleScaleLock.bind(this));
        document.getElementById('viewer-lock-btn').addEventListener('click', this.toggleScaleLock.bind(this));

        // Keyboard navigation
        document.addEventListener('keydown', this.handleKeyboard.bind(this));
    }

    handleDragOver(e) {
        e.preventDefault();
        document.getElementById('drop-zone').classList.add('dragover');
    }

    handleDragLeave(e) {
        e.preventDefault();
        document.getElementById('drop-zone').classList.remove('dragover');
    }

    handleDrop(e) {
        e.preventDefault();
        document.getElementById('drop-zone').classList.remove('dragover');
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            this.processFile(files[0]);
        }
    }

    handleFileSelect(e) {
        const files = e.target.files;
        if (files.length > 0) {
            this.processFile(files[0]);
        }
    }

    async processFile(file) {
        const fileType = file.type;
        const fileName = file.name.toLowerCase();

        if (fileType === 'application/pdf' || fileName.endsWith('.pdf')) {
            await this.processPDF(file);
        } else if (fileType === 'image/svg+xml' || fileName.endsWith('.svg')) {
            await this.processSVG(file);
        } else {
            alert('Please upload a PDF or SVG file');
            return;
        }

        this.showSection('calibration');
    }

    async processPDF(file) {
        try {
            const arrayBuffer = await file.arrayBuffer();

            if (!window.pdfjsLib) {
                throw new Error('PDF.js not available');
            }

            const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
            const page = await pdf.getPage(1); // Get first page

            const viewport = page.getViewport({ scale: 2.0 });
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');

            canvas.width = viewport.width;
            canvas.height = viewport.height;

            await page.render({
                canvasContext: ctx,
                viewport: viewport
            }).promise;

            this.currentPattern = {
                type: 'pdf',
                canvas: canvas,
                width: viewport.width,
                height: viewport.height,
                originalFile: file
            };

            this.calculateInitialSections();

        } catch (error) {
            console.error('Error processing PDF:', error);
            alert('Error loading PDF. Please try a different file.');
        }
    }

    async processSVG(file) {
        try {
            const text = await file.text();
            const parser = new DOMParser();
            const svgDoc = parser.parseFromString(text, 'image/svg+xml');
            const svgElement = svgDoc.querySelector('svg');

            if (!svgElement) {
                throw new Error('Invalid SVG file');
            }

            // Get SVG dimensions
            const viewBox = svgElement.getAttribute('viewBox');
            let width, height;

            if (viewBox) {
                const values = viewBox.split(' ').map(Number);
                width = values[2];
                height = values[3];
            } else {
                width = parseFloat(svgElement.getAttribute('width')) || 800;
                height = parseFloat(svgElement.getAttribute('height')) || 600;
            }

            this.currentPattern = {
                type: 'svg',
                element: svgElement,
                width: width,
                height: height,
                originalFile: file
            };

            this.calculateInitialSections();

        } catch (error) {
            console.error('Error processing SVG:', error);
            alert('Error loading SVG. Please try a different file.');
        }
    }

    calculateInitialSections() {
        if (!this.currentPattern) return;

        // Default section calculation before calibration
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight - 120; // Account for header/footer

        const cols = Math.ceil(this.currentPattern.width / screenWidth);
        const rows = Math.ceil(this.currentPattern.height / screenHeight);

        this.sectionGrid = { rows, cols };
        this.updateSectionDisplay();
    }

    calibrateScale() {
        // Check if scale is locked
        if (this.isScaleLocked && this.scaleFactor !== 1.0) {
            const confirmed = confirm(
                'Scale settings are locked to prevent accidental changes.\n\n' +
                'Changing the scale will re-section your pattern and may affect marker positions.\n\n' +
                'Are you sure you want to recalibrate the scale?'
            );
            if (!confirmed) {
                return;
            }
        }

        const measuredSize = parseFloat(document.getElementById('measured-size').value);

        if (!measuredSize || measuredSize <= 0) {
            alert('Please enter a valid measurement');
            return;
        }

        // Calculate scale factor
        // Reference square is displayed at 96px (1 inch at 96 DPI)
        // User measures it as measuredSize inches
        this.scaleFactor = measuredSize / 1.0; // 1.0 is the intended inch

        // Recalculate sections based on calibrated scale
        this.recalculateSections();

        document.getElementById('scale-factor').textContent = this.scaleFactor.toFixed(3);
        document.getElementById('start-viewing-btn').disabled = false;
        document.getElementById('lock-scale-btn').disabled = false;
    }

    showPreview() {
        const measuredSize = parseFloat(document.getElementById('measured-size').value);

        if (!measuredSize || measuredSize <= 0) {
            alert('Please enter a valid measurement to preview sectioning');
            return;
        }

        if (!this.currentPattern) {
            alert('Please upload a pattern first');
            return;
        }

        // Calculate preview scale factor
        const previewScaleFactor = measuredSize / 1.0;

        // Calculate preview sectioning
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight - 120;
        const marginInPatternUnits = this.marginWidth / previewScaleFactor;
        const effectiveScreenWidth = screenWidth / previewScaleFactor;
        const effectiveScreenHeight = screenHeight / previewScaleFactor;
        const effectiveSectionWidth = effectiveScreenWidth - (2 * marginInPatternUnits);
        const effectiveSectionHeight = effectiveScreenHeight - (2 * marginInPatternUnits);

        const cols = Math.ceil(this.currentPattern.width / effectiveSectionWidth);
        const rows = Math.ceil(this.currentPattern.height / effectiveSectionHeight);

        // Show preview container
        const previewContainer = document.getElementById('preview-container');
        previewContainer.style.display = 'block';

        // Update preview info
        document.getElementById('preview-grid').textContent = `${cols} × ${rows} sections`;
        document.getElementById('preview-margin').textContent = `${this.marginWidth}px`;

        // Render preview
        this.renderSectioningPreview(cols, rows, previewScaleFactor);
    }

    renderSectioningPreview(cols, rows, previewScaleFactor) {
        const canvas = document.getElementById('preview-canvas');
        const ctx = canvas.getContext('2d');
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;

        // Clear canvas
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);

        // Calculate scaling to fit pattern in preview canvas
        const scaleX = canvasWidth / this.currentPattern.width;
        const scaleY = canvasHeight / this.currentPattern.height;
        const scale = Math.min(scaleX, scaleY) * 0.8; // 80% to leave some margin

        const displayWidth = this.currentPattern.width * scale;
        const displayHeight = this.currentPattern.height * scale;
        const offsetX = (canvasWidth - displayWidth) / 2;
        const offsetY = (canvasHeight - displayHeight) / 2;

        // Draw pattern outline
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(offsetX, offsetY, displayWidth, displayHeight);
        ctx.strokeStyle = '#6b7280';
        ctx.lineWidth = 2;
        ctx.strokeRect(offsetX, offsetY, displayWidth, displayHeight);

        // Draw section grid
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);

        // Vertical lines
        for (let col = 1; col < cols; col++) {
            const x = offsetX + (displayWidth / cols) * col;
            ctx.beginPath();
            ctx.moveTo(x, offsetY);
            ctx.lineTo(x, offsetY + displayHeight);
            ctx.stroke();
        }

        // Horizontal lines
        for (let row = 1; row < rows; row++) {
            const y = offsetY + (displayHeight / rows) * row;
            ctx.beginPath();
            ctx.moveTo(offsetX, y);
            ctx.lineTo(offsetX + displayWidth, y);
            ctx.stroke();
        }

        ctx.setLineDash([]);

        // Add section numbers
        ctx.fillStyle = '#374151';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const sectionNum = row * cols + col + 1;
                const x = offsetX + (displayWidth / cols) * (col + 0.5);
                const y = offsetY + (displayHeight / rows) * (row + 0.5);
                ctx.fillText(sectionNum.toString(), x, y);
            }
        }

        // Add title
        ctx.fillStyle = '#1f2937';
        ctx.font = 'bold 14px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(`Scale: ${previewScaleFactor.toFixed(2)}x | ${cols}×${rows} sections`, canvasWidth / 2, 20);
    }

    recalculateSections() {
        if (!this.currentPattern) return;

        // Use the new margin-aware sectioning method
        this.recalculateSectionsWithMargin();
    }

    generateSections() {
        this.patternSections = [];
        const { rows, cols } = this.sectionGrid;

        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight - 120;

        const sectionWidth = this.currentPattern.width / cols;
        const sectionHeight = this.currentPattern.height / rows;

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const section = {
                    id: row * cols + col,
                    row: row,
                    col: col,
                    x: col * sectionWidth,
                    y: row * sectionHeight,
                    width: sectionWidth,
                    height: sectionHeight,
                    screenWidth: screenWidth,
                    screenHeight: screenHeight
                };

                // Add alignment markers
                section.markers = this.generateAlignmentMarkers(section, row, col, rows, cols);
                this.patternSections.push(section);
            }
        }
    }

    generateAlignmentMarkers(section, row, col, totalRows, totalCols) {
        const markers = [];

        // Add markers for section connections
        if (col > 0) {
            markers.push({ type: 'left', label: `L${row}-${col}`, position: 'center-v' });
        }
        if (col < totalCols - 1) {
            markers.push({ type: 'right', label: `R${row}-${col}`, position: 'center-v' });
        }
        if (row > 0) {
            markers.push({ type: 'top', label: `T${row}-${col}`, position: 'center-h' });
        }
        if (row < totalRows - 1) {
            markers.push({ type: 'bottom', label: `B${row}-${col}`, position: 'center-h' });
        }

        return markers;
    }

    updateSectionDisplay() {
        if (!this.sectionGrid) return;

        const total = this.sectionGrid.rows * this.sectionGrid.cols;
        document.getElementById('section-count').textContent = `${this.sectionGrid.cols} × ${this.sectionGrid.rows} = ${total} sections`;
        document.getElementById('total-sections').textContent = total;
    }

    showSection(sectionName) {
        // Hide all sections
        document.querySelectorAll('.section').forEach(section => {
            section.classList.remove('active');
        });

        // Show target section
        document.getElementById(`${sectionName}-section`).classList.add('active');

        if (sectionName === 'viewer') {
            this.initializeViewer();
        } else if (sectionName === 'grid') {
            this.initializeGrid();
        }
    }

    initializeViewer() {
        const canvas = document.getElementById('pattern-canvas');
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');

        // Set canvas size to screen size
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight - 120;

        // Initialize margin canvas for overlay
        this.initializeMarginCanvas();

        // Add canvas event listeners for markers
        this.setupCanvasEvents();

        // Load user markers and lock state
        this.loadUserMarkers();
        this.loadLockState();

        this.renderCurrentSection();
        this.updateNavigationButtons();
    }

    renderCurrentSection() {
        if (!this.currentPattern || !this.patternSections.length || !this.ctx) return;

        const section = this.patternSections[this.currentSection];
        const canvas = this.canvas;
        const ctx = this.ctx;

        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (this.currentPattern.type === 'pdf') {
            this.renderPDFSection(section);
        } else if (this.currentPattern.type === 'svg') {
            this.renderSVGSection(section);
        }

        this.renderAlignmentMarkers(section);
        this.renderUserMarkers();
        this.renderMarginOverlay();
        this.updateSectionInfo();
    }

    renderPDFSection(section) {
        const sourceCanvas = this.currentPattern.canvas;
        const ctx = this.ctx;

        // Calculate scaling to fit screen while maintaining aspect ratio
        const scaleX = section.screenWidth / section.width;
        const scaleY = section.screenHeight / section.height;
        const scale = Math.min(scaleX, scaleY) * this.scaleFactor;

        // Calculate position to center the section
        const displayWidth = section.width * scale;
        const displayHeight = section.height * scale;
        const offsetX = (section.screenWidth - displayWidth) / 2;
        const offsetY = (section.screenHeight - displayHeight) / 2;

        ctx.drawImage(
            sourceCanvas,
            section.x, section.y, section.width, section.height,
            offsetX, offsetY, displayWidth, displayHeight
        );
    }

    renderSVGSection(section) {
        // For SVG, we need to create a temporary canvas to render the section
        const tempCanvas = document.createElement('canvas');
        const tempCtx = tempCanvas.getContext('2d');

        tempCanvas.width = section.width;
        tempCanvas.height = section.height;

        // Create SVG data URL with viewport
        const svgElement = this.currentPattern.element.cloneNode(true);
        svgElement.setAttribute('viewBox', `${section.x} ${section.y} ${section.width} ${section.height}`);
        svgElement.setAttribute('width', section.width);
        svgElement.setAttribute('height', section.height);

        const svgString = new XMLSerializer().serializeToString(svgElement);
        const img = new Image();

        img.onload = () => {
            const scaleX = section.screenWidth / section.width;
            const scaleY = section.screenHeight / section.height;
            const scale = Math.min(scaleX, scaleY) * this.scaleFactor;

            const displayWidth = section.width * scale;
            const displayHeight = section.height * scale;
            const offsetX = (section.screenWidth - displayWidth) / 2;
            const offsetY = (section.screenHeight - displayHeight) / 2;

            this.ctx.drawImage(img, offsetX, offsetY, displayWidth, displayHeight);
        };

        img.src = 'data:image/svg+xml;base64,' + btoa(svgString);
    }

    renderAlignmentMarkers(section) {
        const markerContainer = document.getElementById('alignment-markers');
        markerContainer.innerHTML = '';

        section.markers.forEach(marker => {
            const markerEl = document.createElement('div');
            markerEl.className = `alignment-marker marker-${marker.type} marker-${marker.position}`;
            markerEl.textContent = marker.label;
            markerContainer.appendChild(markerEl);
        });
    }

    updateSectionInfo() {
        document.getElementById('current-section').textContent = this.currentSection + 1;
        document.getElementById('current-scale').textContent = `${(this.scaleFactor * 100).toFixed(1)}%`;
    }

    updateNavigationButtons() {
        if (!this.patternSections.length || !this.sectionGrid) return;

        const currentSection = this.patternSections[this.currentSection];
        const { row, col } = currentSection;
        const { rows, cols } = this.sectionGrid;

        // Update all directional buttons
        const leftBtn = document.getElementById('nav-left');
        const rightBtn = document.getElementById('nav-right');
        const upBtn = document.getElementById('nav-up');
        const downBtn = document.getElementById('nav-down');

        leftBtn.disabled = col === 0;
        rightBtn.disabled = col === cols - 1;
        upBtn.disabled = row === 0;
        downBtn.disabled = row === rows - 1;
    }

    navigateSection(direction) {
        const newSection = this.currentSection + direction;

        if (newSection >= 0 && newSection < this.patternSections.length) {
            this.currentSection = newSection;
            this.renderCurrentSection();
            this.updateNavigationButtons();
        }
    }

    initializeGrid() {
        const gridContainer = document.getElementById('grid-container');
        gridContainer.innerHTML = '';

        this.patternSections.forEach((section, index) => {
            const gridItem = document.createElement('div');
            gridItem.className = `grid-item ${index === this.currentSection ? 'current' : ''}`;

            // Create canvas for pattern preview
            const previewCanvas = document.createElement('canvas');
            previewCanvas.width = 200;
            previewCanvas.height = 150;
            previewCanvas.className = 'grid-preview-canvas';

            // Render pattern preview
            this.renderPatternPreview(previewCanvas, section);

            const label = document.createElement('div');
            label.className = 'grid-item-label';
            label.textContent = `${index + 1}`;

            gridItem.appendChild(previewCanvas);
            gridItem.appendChild(label);
            gridItem.addEventListener('click', () => {
                this.currentSection = index;
                this.showSection('viewer');
            });

            gridContainer.appendChild(gridItem);
        });
    }

    renderPatternPreview(canvas, section) {
        if (!this.currentPattern) return;

        const ctx = canvas.getContext('2d');
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;

        // Clear canvas
        ctx.clearRect(0, 0, canvasWidth, canvasHeight);

        // Calculate scaling to fit preview
        const scaleX = canvasWidth / section.width;
        const scaleY = canvasHeight / section.height;
        const scale = Math.min(scaleX, scaleY);

        const displayWidth = section.width * scale;
        const displayHeight = section.height * scale;
        const offsetX = (canvasWidth - displayWidth) / 2;
        const offsetY = (canvasHeight - displayHeight) / 2;

        if (this.currentPattern.type === 'pdf') {
            // Render PDF section preview
            const sourceCanvas = this.currentPattern.canvas;
            ctx.drawImage(
                sourceCanvas,
                section.x, section.y, section.width, section.height,
                offsetX, offsetY, displayWidth, displayHeight
            );
        } else if (this.currentPattern.type === 'svg') {
            // Render SVG section preview
            this.renderSVGPreview(ctx, section, offsetX, offsetY, displayWidth, displayHeight);
        }

        // Draw border around preview
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, canvasWidth, canvasHeight);
    }

    renderSVGPreview(ctx, section, offsetX, offsetY, displayWidth, displayHeight) {
        // Create a temporary canvas for SVG rendering
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = section.width;
        tempCanvas.height = section.height;

        const svgElement = this.currentPattern.element.cloneNode(true);
        svgElement.setAttribute('viewBox', `${section.x} ${section.y} ${section.width} ${section.height}`);
        svgElement.setAttribute('width', section.width);
        svgElement.setAttribute('height', section.height);

        const svgString = new XMLSerializer().serializeToString(svgElement);
        const img = new Image();

        img.onload = () => {
            ctx.drawImage(img, offsetX, offsetY, displayWidth, displayHeight);
        };

        img.src = 'data:image/svg+xml;base64,' + btoa(svgString);
    }

    handleKeyboard(e) {
        if (document.getElementById('viewer-section').classList.contains('active')) {
            switch (e.key) {
                case 'ArrowLeft':
                    e.preventDefault();
                    this.navigateDirection('left');
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    this.navigateDirection('right');
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    this.navigateDirection('top');
                    break;
                case 'ArrowDown':
                    e.preventDefault();
                    this.navigateDirection('bottom');
                    break;
                case 'Escape':
                    this.showSection('calibration');
                    break;
            }
        }
    }

    // Enhanced features - Margin and Marker System

    initializeMarginCanvas() {
        // Create margin overlay canvas
        const marginCanvas = document.createElement('canvas');
        marginCanvas.id = 'margin-canvas';
        marginCanvas.style.position = 'absolute';
        marginCanvas.style.top = '0';
        marginCanvas.style.left = '0';
        marginCanvas.style.pointerEvents = 'none';
        marginCanvas.style.zIndex = '15';

        marginCanvas.width = window.innerWidth;
        marginCanvas.height = window.innerHeight - 120;

        const patternDisplay = document.getElementById('pattern-display');
        patternDisplay.appendChild(marginCanvas);

        this.marginCanvas = marginCanvas;
        this.marginCtx = marginCanvas.getContext('2d');
    }

    setupCanvasEvents() {
        const canvas = this.canvas;

        // Mouse/touch events for marker placement
        canvas.addEventListener('click', this.handleCanvasClick.bind(this));
        canvas.addEventListener('mousedown', this.handleCanvasMouseDown.bind(this));
        canvas.addEventListener('mousemove', this.handleCanvasMouseMove.bind(this));
        canvas.addEventListener('mouseup', this.handleCanvasMouseUp.bind(this));

        // Touch events for mobile
        canvas.addEventListener('touchstart', this.handleCanvasTouchStart.bind(this));
        canvas.addEventListener('touchmove', this.handleCanvasTouchMove.bind(this));
        canvas.addEventListener('touchend', this.handleCanvasTouchEnd.bind(this));

        // Re-enable pointer events for margin navigation
        this.marginCanvas.style.pointerEvents = 'auto';
        this.marginCanvas.addEventListener('click', this.handleMarginClick.bind(this));
    }

    handleCanvasClick(e) {
        if (!this.isMarkerMode) return;

        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        this.addUserMarker(x, y);
    }

    handleCanvasMouseDown(e) {
        if (!this.isMarkerMode) return;

        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        // Check if clicking on existing marker
        this.selectedMarker = this.findMarkerAt(x, y);
    }

    handleCanvasMouseMove(e) {
        if (!this.selectedMarker) return;

        const rect = this.canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        this.selectedMarker.x = x;
        this.selectedMarker.y = y;
        this.renderCurrentSection();
    }

    handleCanvasMouseUp(e) {
        if (this.selectedMarker) {
            this.saveUserMarkers();
            this.selectedMarker = null;
        }
    }

    handleCanvasTouchStart(e) {
        e.preventDefault();
        const touch = e.touches[0];
        this.handleCanvasMouseDown({ clientX: touch.clientX, clientY: touch.clientY });
    }

    handleCanvasTouchMove(e) {
        e.preventDefault();
        const touch = e.touches[0];
        this.handleCanvasMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    }

    handleCanvasTouchEnd(e) {
        e.preventDefault();
        this.handleCanvasMouseUp({});
    }

    handleMarginClick(e) {
        const rect = this.marginCanvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        const direction = this.getMarginDirection(x, y);
        if (direction) {
            this.navigateToDirection(direction);
        }
    }

    getMarginDirection(x, y) {
        if (!this.patternSections.length) return null;

        const currentSection = this.patternSections[this.currentSection];
        const sectionBounds = this.calculateSectionBounds(currentSection);
        const { row, col } = currentSection;
        const { rows, cols } = this.sectionGrid;

        // Check if click is in actual margin areas based on section boundaries
        if (col > 0 && x < sectionBounds.leftEdge) return 'left';
        if (col < cols - 1 && x > sectionBounds.rightEdge) return 'right';
        if (row > 0 && y < sectionBounds.topEdge) return 'top';
        if (row < rows - 1 && y > sectionBounds.bottomEdge) return 'bottom';

        return null;
    }

    navigateToDirection(direction) {
        const currentSection = this.patternSections[this.currentSection];
        const { row, col } = currentSection;
        const { rows, cols } = this.sectionGrid;

        let newRow = row;
        let newCol = col;

        switch (direction) {
            case 'left':
                newCol = Math.max(0, col - 1);
                break;
            case 'right':
                newCol = Math.min(cols - 1, col + 1);
                break;
            case 'top':
                newRow = Math.max(0, row - 1);
                break;
            case 'bottom':
                newRow = Math.min(rows - 1, row + 1);
                break;
        }

        const newIndex = newRow * cols + newCol;
        if (newIndex !== this.currentSection) {
            this.currentSection = newIndex;
            this.renderCurrentSection();
            this.updateNavigationButtons();
        }
    }

    navigateDirection(direction) {
        // Alias for navigateToDirection to match button event handlers
        this.navigateToDirection(direction);
    }

    addUserMarker(x, y) {
        const marker = {
            id: Date.now(),
            x: x,
            y: y,
            sectionId: this.currentSection,
            type: 'user',
            label: `M${this.userMarkers.length + 1}`,
            color: '#ff4444'
        };

        this.userMarkers.push(marker);
        this.saveUserMarkers();
        this.renderCurrentSection();
    }

    findMarkerAt(x, y) {
        const tolerance = 20;
        return this.userMarkers.find(marker => {
            if (marker.sectionId !== this.currentSection) return false;
            const dx = marker.x - x;
            const dy = marker.y - y;
            return Math.sqrt(dx * dx + dy * dy) < tolerance;
        });
    }

    toggleMarkerMode() {
        this.isMarkerMode = !this.isMarkerMode;
        const btn = document.getElementById('marker-toggle');
        btn.textContent = this.isMarkerMode ? '✓ Marker Mode' : '📍 Marker Mode';
        btn.style.backgroundColor = this.isMarkerMode ? '#059669' : '#6b7280';

        this.canvas.style.cursor = this.isMarkerMode ? 'crosshair' : 'default';
    }

    clearMarkers() {
        this.userMarkers = [];
        this.saveUserMarkers();
        this.renderCurrentSection();
    }

    updateMarginWidth(e) {
        // Check if scale is locked
        if (this.isScaleLocked) {
            const confirmed = confirm(
                'Scale settings are locked to prevent accidental changes.\n\n' +
                'Changing margins will re-section your pattern and may affect the layout.\n\n' +
                'Are you sure you want to change the margin size?'
            );
            if (!confirmed) {
                // Reset slider to previous value
                e.target.value = this.marginWidth;
                return;
            }
        }

        this.marginWidth = parseInt(e.target.value);

        // Re-calculate sections with new margin size
        this.recalculateSectionsWithMargin();

        // Re-render current section
        this.renderCurrentSection();
        this.updateNavigationButtons();
    }

    toggleScaleLock() {
        this.isScaleLocked = !this.isScaleLocked;
        this.updateLockUI();

        // Save lock state
        localStorage.setItem('tracepattern-scale-locked', this.isScaleLocked);
    }

    updateLockUI() {
        const lockBtnCalibration = document.getElementById('lock-scale-btn');
        const lockBtnViewer = document.getElementById('viewer-lock-btn');
        const lockStatusText = document.getElementById('lock-status-text');
        const measuredSizeInput = document.getElementById('measured-size');
        const calibrateBtn = document.getElementById('calibrate-btn');
        const marginSlider = document.getElementById('margin-slider');

        if (this.isScaleLocked) {
            // Update button appearances
            lockBtnCalibration.textContent = '🔒 Locked';
            lockBtnCalibration.classList.add('locked');
            lockBtnViewer.textContent = '🔒';
            lockBtnViewer.classList.add('locked');
            lockStatusText.textContent = 'locked';

            // Disable scale-affecting controls
            measuredSizeInput.disabled = true;
            calibrateBtn.disabled = true;
            marginSlider.style.opacity = '0.6';
            marginSlider.style.cursor = 'not-allowed';
        } else {
            // Update button appearances
            lockBtnCalibration.textContent = '🔓 Unlocked';
            lockBtnCalibration.classList.remove('locked');
            lockBtnViewer.textContent = '🔓';
            lockBtnViewer.classList.remove('locked');
            lockStatusText.textContent = 'unlocked';

            // Enable scale-affecting controls
            measuredSizeInput.disabled = false;
            calibrateBtn.disabled = false;
            marginSlider.style.opacity = '1';
            marginSlider.style.cursor = 'pointer';
        }
    }

    loadLockState() {
        try {
            const saved = localStorage.getItem('tracepattern-scale-locked');
            if (saved !== null) {
                this.isScaleLocked = saved === 'true';
                this.updateLockUI();
            }
        } catch (error) {
            console.warn('Error loading lock state:', error);
        }
    }

    recalculateSectionsWithMargin() {
        if (!this.currentPattern) return;

        // Calculate screen dimensions in pattern units
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight - 120;

        // Convert screen pixels to pattern units using scale factor
        const effectiveScreenWidth = screenWidth / this.scaleFactor;
        const effectiveScreenHeight = screenHeight / this.scaleFactor;

        // Convert margin pixels to pattern units
        const marginInPatternUnits = this.marginWidth / this.scaleFactor;

        // Calculate effective section size (reducing by margin overlap)
        const effectiveSectionWidth = effectiveScreenWidth - (2 * marginInPatternUnits);
        const effectiveSectionHeight = effectiveScreenHeight - (2 * marginInPatternUnits);

        // Calculate number of sections needed with overlap
        const cols = Math.ceil(this.currentPattern.width / effectiveSectionWidth);
        const rows = Math.ceil(this.currentPattern.height / effectiveSectionHeight);

        this.sectionGrid = { rows, cols };
        this.generateSectionsWithOverlap();
        this.updateSectionDisplay();
    }

    generateSectionsWithOverlap() {
        this.patternSections = [];
        const { rows, cols } = this.sectionGrid;

        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight - 120;

        // Convert margin to pattern units
        const marginInPatternUnits = this.marginWidth / this.scaleFactor;

        // Calculate section dimensions with overlap
        const effectiveSectionWidth = (screenWidth / this.scaleFactor) - (2 * marginInPatternUnits);
        const effectiveSectionHeight = (screenHeight / this.scaleFactor) - (2 * marginInPatternUnits);

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                // Calculate section position with overlap
                const sectionX = col * effectiveSectionWidth;
                const sectionY = row * effectiveSectionHeight;

                // Calculate actual section size (including overlap areas)
                let sectionWidth = effectiveSectionWidth + (2 * marginInPatternUnits);
                let sectionHeight = effectiveSectionHeight + (2 * marginInPatternUnits);

                // Adjust for pattern boundaries
                const maxX = Math.min(sectionX + sectionWidth, this.currentPattern.width);
                const maxY = Math.min(sectionY + sectionHeight, this.currentPattern.height);

                sectionWidth = maxX - sectionX;
                sectionHeight = maxY - sectionY;

                const section = {
                    id: row * cols + col,
                    row: row,
                    col: col,
                    x: sectionX,
                    y: sectionY,
                    width: sectionWidth,
                    height: sectionHeight,
                    screenWidth: screenWidth,
                    screenHeight: screenHeight,
                    marginInPatternUnits: marginInPatternUnits
                };

                // Add alignment markers
                section.markers = this.generateAlignmentMarkers(section, row, col, rows, cols);
                this.patternSections.push(section);
            }
        }
    }

    loadUserMarkers() {
        try {
            const saved = localStorage.getItem('tracepattern-markers');
            if (saved) {
                this.userMarkers = JSON.parse(saved);
            }
        } catch (error) {
            console.warn('Error loading markers:', error);
            this.userMarkers = [];
        }
    }

    saveUserMarkers() {
        try {
            localStorage.setItem('tracepattern-markers', JSON.stringify(this.userMarkers));
        } catch (error) {
            console.warn('Error saving markers:', error);
        }
    }

    renderMarginOverlay() {
        if (!this.marginCtx) return;

        const ctx = this.marginCtx;
        const width = this.marginCanvas.width;
        const height = this.marginCanvas.height;

        ctx.clearRect(0, 0, width, height);

        // Only draw cross indicators showing pattern edges
        this.drawPatternEdges();
    }

    drawPatternEdges() {
        if (!this.currentPattern) return;

        const ctx = this.marginCtx;
        const width = this.marginCanvas.width;
        const height = this.marginCanvas.height;
        const currentSection = this.patternSections[this.currentSection];
        const { row, col } = currentSection;
        const { rows, cols } = this.sectionGrid;

        // Calculate actual section boundaries on screen
        const sectionBounds = this.calculateSectionBounds(currentSection);

        // Draw clickable margin areas (transparent)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';

        // Left margin (if not leftmost section)
        if (col > 0) {
            const marginWidth = Math.max(this.marginWidth, sectionBounds.leftEdge);
            ctx.fillRect(0, 0, marginWidth, height);
            // Draw edge line
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sectionBounds.leftEdge, 0);
            ctx.lineTo(sectionBounds.leftEdge, height);
            ctx.stroke();
        }

        // Right margin (if not rightmost section)
        if (col < cols - 1) {
            const marginWidth = Math.max(this.marginWidth, width - sectionBounds.rightEdge);
            ctx.fillRect(sectionBounds.rightEdge, 0, marginWidth, height);
            // Draw edge line
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sectionBounds.rightEdge, 0);
            ctx.lineTo(sectionBounds.rightEdge, height);
            ctx.stroke();
        }

        // Top margin (if not topmost section)
        if (row > 0) {
            const marginHeight = Math.max(this.marginWidth, sectionBounds.topEdge);
            ctx.fillRect(0, 0, width, marginHeight);
            // Draw edge line
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, sectionBounds.topEdge);
            ctx.lineTo(width, sectionBounds.topEdge);
            ctx.stroke();
        }

        // Bottom margin (if not bottommost section)
        if (row < rows - 1) {
            const marginHeight = Math.max(this.marginWidth, height - sectionBounds.bottomEdge);
            ctx.fillRect(0, sectionBounds.bottomEdge, width, marginHeight);
            // Draw edge line
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, sectionBounds.bottomEdge);
            ctx.lineTo(width, sectionBounds.bottomEdge);
            ctx.stroke();
        }

        // Draw cross indicators at intersections
        this.drawCrossIndicators(sectionBounds);
    }

    calculateSectionBounds(currentSection) {
        // Calculate where the pattern section actually appears on screen
        const canvas = this.canvas;
        const canvasWidth = canvas.width;
        const canvasHeight = canvas.height;

        // Get section dimensions and scaling
        const scaleX = canvasWidth / currentSection.width;
        const scaleY = canvasHeight / currentSection.height;
        const scale = Math.min(scaleX, scaleY) * this.scaleFactor;

        const displayWidth = currentSection.width * scale;
        const displayHeight = currentSection.height * scale;
        const offsetX = (canvasWidth - displayWidth) / 2;
        const offsetY = (canvasHeight - displayHeight) / 2;

        // Calculate margin in screen pixels
        const marginInScreenPixels = (currentSection.marginInPatternUnits || 0) * scale;

        return {
            leftEdge: offsetX + marginInScreenPixels,
            rightEdge: offsetX + displayWidth - marginInScreenPixels,
            topEdge: offsetY + marginInScreenPixels,
            bottomEdge: offsetY + displayHeight - marginInScreenPixels,
            displayWidth: displayWidth - (2 * marginInScreenPixels),
            displayHeight: displayHeight - (2 * marginInScreenPixels),
            fullDisplayWidth: displayWidth,
            fullDisplayHeight: displayHeight,
            fullOffsetX: offsetX,
            fullOffsetY: offsetY
        };
    }

    drawCrossIndicators(sectionBounds) {
        const ctx = this.marginCtx;
        const width = this.marginCanvas.width;
        const height = this.marginCanvas.height;
        const currentSection = this.patternSections[this.currentSection];
        const { row, col } = currentSection;
        const { rows, cols } = this.sectionGrid;

        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 3;

        // Draw crosses at actual section boundary intersections
        if (col > 0 && row > 0) {
            this.drawCross(ctx, sectionBounds.leftEdge, sectionBounds.topEdge, 10);
        }
        if (col < cols - 1 && row > 0) {
            this.drawCross(ctx, sectionBounds.rightEdge, sectionBounds.topEdge, 10);
        }
        if (col > 0 && row < rows - 1) {
            this.drawCross(ctx, sectionBounds.leftEdge, sectionBounds.bottomEdge, 10);
        }
        if (col < cols - 1 && row < rows - 1) {
            this.drawCross(ctx, sectionBounds.rightEdge, sectionBounds.bottomEdge, 10);
        }

        // Edge center crosses on actual section boundaries
        if (row > 0) {
            this.drawCross(ctx, sectionBounds.leftEdge + sectionBounds.displayWidth / 2, sectionBounds.topEdge, 8);
        }
        if (row < rows - 1) {
            this.drawCross(ctx, sectionBounds.leftEdge + sectionBounds.displayWidth / 2, sectionBounds.bottomEdge, 8);
        }
        if (col > 0) {
            this.drawCross(ctx, sectionBounds.leftEdge, sectionBounds.topEdge + sectionBounds.displayHeight / 2, 8);
        }
        if (col < cols - 1) {
            this.drawCross(ctx, sectionBounds.rightEdge, sectionBounds.topEdge + sectionBounds.displayHeight / 2, 8);
        }
    }

    drawCross(ctx, x, y, size) {
        ctx.beginPath();
        ctx.moveTo(x - size, y - size);
        ctx.lineTo(x + size, y + size);
        ctx.moveTo(x + size, y - size);
        ctx.lineTo(x - size, y + size);
        ctx.stroke();
    }

    renderUserMarkers() {
        const ctx = this.ctx;
        const currentSectionMarkers = this.userMarkers.filter(
            marker => marker.sectionId === this.currentSection
        );

        currentSectionMarkers.forEach(marker => {
            // Draw marker circle
            ctx.fillStyle = marker.color;
            ctx.beginPath();
            ctx.arc(marker.x, marker.y, 8, 0, 2 * Math.PI);
            ctx.fill();

            // Draw marker border
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Draw marker label
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(marker.label, marker.x, marker.y + 4);
        });
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new TracePatternApp();
});