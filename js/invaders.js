/**
 * Space Invaders Easter Egg
 *
 * Desktop Controls:
 * - Left/Right Arrow keys to move
 * - Spacebar to shoot
 * - ESC or Q to quit
 *
 * Mobile/Tablet Controls:
 * - Drag finger to move bow
 * - Tap to shoot
 * - Tap on game over screen to quit
 */

class SpaceInvadersGame {
    constructor() {
        this.active = false;
        this.canvas = null;
        this.ctx = null;
        this.width = 0;
        this.height = 0;

        // Game State
        this.player = null;
        this.bullets = [];
        this.enemyBullets = []; // Bullets fired by enemies
        this.lastEnemyShot = 0; // Time tracking for enemy fire rate
        this.particles = []; // Explosions
        this.enemies = []; // Classic aliens
        this.domTargets = []; // Website elements to destroy
        this.score = 0;
        this.level = 1;
        this.levelStartTime = 0; // For showing level announcement
        this.readyPhase = false;
        this.readyTime = 0;
        this.enemyDirection = 1; // 1 for right, -1 for left
        this.baseEnemySpeed = 100; // Base pixels per second
        this.baseFireRate = 1.0; // Base seconds between enemy shots
        this.enemySpeed = 100;
        this.enemyFireRate = 1.0;
        this.enemyDropDistance = 30;
        this.lastTime = 0;

        // UFO mystery ship
        this.ufo = null;
        this.nextUfoIn = 0; // Seconds until next UFO spawn
        this.ufoSound = null;
        this.scorePopups = []; // Floating "+300" style bonus texts

        // Lives and destructible bunkers
        this.lives = 3;
        this.invulnTime = 0; // Post-hit invulnerability, seconds remaining
        this.bunkers = [];
        this.pageClearedAwarded = false; // One-time bonus for shooting every DOM element
        this.clearedElements = []; // Page content hidden to keep the arena floor readable
        this.keys = {
            ArrowLeft: false,
            ArrowRight: false,
            Space: false
        };

        // Assets
        this.sprites = {
            player: null,
            alien1: null,
            alien2: null
        };

        // Touch state. Movement is relative, like a trackpad: the ship moves by
        // how far the steering finger slides (times dragGain), never jumps to
        // where the finger is, so a thumb can steer from anywhere on screen
        // without covering the ship and a plain tap only fires
        this.touch = {
            active: false,
            id: null,      // identifier of the steering finger
            lastX: 0,
            lastShot: 0
        };
        this.dragGain = 1.5;          // ship px per finger px
        this.holdFireInterval = 300;  // ms between shots while a finger is down

        // Detect touch capability
        this.isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

        // High score state
        this.highScores = this.loadHighScores();
        this.enteringName = false;
        this.playerName = ['A', 'A', 'A'];
        this.nameIndex = 0; // Which character is being edited (0-2)
        this.scoreSaved = false;

        // Audio
        this.audioCtx = null;
        this.rhythmInterval = null;
        this.rhythmNote = 0; // Alternates between 0 and 1
        this.baseRhythmSpeed = 500; // ms between notes at level 1

        // Bound event handlers (for proper cleanup)
        this.boundHandlers = {
            keydown: this.handleKeyDown.bind(this),
            keyup: this.handleKeyUp.bind(this),
            resize: this.handleResize.bind(this),
            touchstart: this.handleTouchStart.bind(this),
            touchmove: this.handleTouchMove.bind(this),
            touchend: this.handleTouchEnd.bind(this)
        };

        this.loadSprites();
    }

    addEventListeners() {
        window.addEventListener('keydown', this.boundHandlers.keydown);
        window.addEventListener('keyup', this.boundHandlers.keyup);
        window.addEventListener('resize', this.boundHandlers.resize);
        window.addEventListener('touchstart', this.boundHandlers.touchstart, { passive: false });
        window.addEventListener('touchmove', this.boundHandlers.touchmove, { passive: false });
        window.addEventListener('touchend', this.boundHandlers.touchend);
    }

    removeEventListeners() {
        window.removeEventListener('keydown', this.boundHandlers.keydown);
        window.removeEventListener('keyup', this.boundHandlers.keyup);
        window.removeEventListener('resize', this.boundHandlers.resize);
        window.removeEventListener('touchstart', this.boundHandlers.touchstart);
        window.removeEventListener('touchmove', this.boundHandlers.touchmove);
        window.removeEventListener('touchend', this.boundHandlers.touchend);
    }

    handleKeyDown(e) {
        if (!this.active) return;
        this.unlockAudio();

        // Skip ready screen on any key
        if (this.readyPhase) {
            this.beginGameplay();
            e.preventDefault();
            return;
        }

        // Handle name entry when game is over
        if (this.enteringName) {
            if (this.handleNameEntry(e.key)) {
                e.preventDefault();
                return;
            }
        }

        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') {
            this.keys[e.code] = true;
            e.preventDefault();
        } else if (e.key === 'Escape' || e.key.toLowerCase() === 'q') {
            if (this.enteringName) {
                // Skip name entry
                this.enteringName = false;
                this.scoreSaved = true;
            } else {
                this.stop();
            }
        }
    }

    handleKeyUp(e) {
        if (!this.active) return;
        if (Object.prototype.hasOwnProperty.call(this.keys, e.code)) {
            this.keys[e.code] = false;
        }
    }

    handleResize() {
        if (this.active) this.resizeCanvas();
    }

    handleTouchStart(e) {
        if (!this.active) return;
        e.preventDefault();

        const tx = e.touches[0].clientX;
        const ty = e.touches[0].clientY;

        // Skip ready screen on tap
        if (this.readyPhase) {
            this.beginGameplay();
            return;
        }

        // Quit button (top-right corner, below level display) - during gameplay
        if (tx > this.width - 55 && ty > 45 && ty < 95 && !this.gameOver) {
            this.stop();
            return;
        }

        if (this.gameOver) {
            if (this.enteringName) {
                this.handleNameTouch(tx, ty);
            } else {
                this.stop();
            }
            return;
        }

        // The first finger down steers; any new finger also fires
        if (!this.touch.active) {
            const t = e.changedTouches[0];
            this.touch.active = true;
            this.touch.id = t.identifier;
            this.touch.lastX = t.clientX;
        }

        const now = Date.now();
        if (now - this.touch.lastShot > 150) {
            this.fireBullet();
            this.touch.lastShot = now;
        }
    }

    handleTouchMove(e) {
        if (!this.active || !this.touch.active) return;
        e.preventDefault();
        if (this.readyPhase || this.gameOver) return;
        for (const t of e.changedTouches) {
            if (t.identifier !== this.touch.id) continue;
            const dx = t.clientX - this.touch.lastX;
            this.touch.lastX = t.clientX;
            this.player.x += dx * this.dragGain;
            this.player.x = Math.max(0, Math.min(this.width - this.player.width, this.player.x));
        }
    }

    handleTouchEnd(e) {
        if (!this.active) return;
        this.unlockAudio();
        const ended = [...e.changedTouches].some(t => t.identifier === this.touch.id);
        if (!ended) return;
        // Hand steering to another finger still on the glass, if any
        const next = e.touches[0];
        if (next) {
            this.touch.id = next.identifier;
            this.touch.lastX = next.clientX;
        } else {
            this.touch.active = false;
            this.touch.id = null;
        }
    }

    loadSprites() {
        // Create simple bitmap-like sprites using data URLs or just drawing them
        // For simplicity in a single file, we'll draw them procedurally or use emojis if lazy, 
        // but pixel drawing is better for the vibe.
        // Load the profile photo for the mosaic enemies
        this.sprites.profile = new Image();
        this.sprites.profile.src = 'images/profile-4-384.jpg';
    }

    start() {
        if (this.active) return;
        this.active = true;
        this.gameOver = false;
        this.readyPhase = true;
        this.readyTime = 0;

        // Hide the trigger button during gameplay
        const trigger = document.getElementById('startInvaders');
        if (trigger) trigger.style.display = 'none';

        // Add event listeners
        this.addEventListeners();

        // 1. Setup Canvas
        this.canvas = document.createElement('canvas');
        this.canvas.id = 'invaders-canvas';
        this.canvas.style.position = 'fixed';
        this.canvas.style.top = '0';
        this.canvas.style.left = '0';
        this.canvas.style.zIndex = '99999';
        this.canvas.style.pointerEvents = 'none';
        document.body.appendChild(this.canvas);

        this.ctx = this.canvas.getContext('2d');
        this.ctx.imageSmoothingEnabled = false;

        this.resizeCanvas();

        // 2. Apply Retro Mode
        document.body.classList.add('retro-mode');

        // 3. Initialize Game Objects
        this.player = {
            x: this.width / 2,
            y: this.height - 60,
            width: 40,
            height: 24,
            speed: 500
        };

        this.bullets = [];
        this.enemyBullets = [];
        this.lastEnemyShot = 0;
        this.enemies = [];
        this.particles = [];
        this.domTargets = [];
        this.ufo = null;
        this.scorePopups = [];
        this.lives = 3;
        this.invulnTime = 0;
        this.bunkers = [];
        this.pageClearedAwarded = false;
        this.gameTime = 0;
        this.score = 0;
        this.level = 1;
        this.levelStartTime = 0;
        this.enteringName = false;
        this.scoreSaved = false;
        this.highScores = this.loadHighScores(); // Refresh high scores

        // Set difficulty for level 1
        this.applyLevelDifficulty();

        // Preload enemies during ready phase
        const img = this.sprites.profile;
        if (img.complete && img.naturalWidth > 0) {
            this.generateEnemies();
        } else {
            img.onload = () => this.generateEnemies();
            img.onerror = () => this.generateEnemies();
        }

        // Init audio and play ready arpeggio
        this.initAudio();
        this.playReadySound();

        // Start render loop (ready phase draws its own screen)
        this.lastTime = performance.now();
        requestAnimationFrame((t) => this.loop(t));
    }

    beginGameplay() {
        this.readyPhase = false;

        // Clear page content out of the gameplay strip, then scan what's left
        this.clearArenaZone();
        this.scanDomTargets();

        // Build defensive bunkers
        this.generateBunkers();

        // Schedule the first UFO
        this.nextUfoIn = this.randomUfoDelay();

        // Start rhythm
        this.startRhythm();
    }

    stop() {
        this.active = false;

        // Stop audio
        this.stopUfoSound();
        this.stopAudio();
        this.ufo = null;

        // Remove event listeners to prevent memory leaks
        this.removeEventListeners();

        // Reset key states
        this.keys.ArrowLeft = false;
        this.keys.ArrowRight = false;
        this.keys.Space = false;
        this.touch.active = false;

        if (this.canvas) this.canvas.remove();
        this.canvas = null;
        this.ctx = null;
        this.scanlinePattern = null; // Reset pattern for next game
        document.body.classList.remove('retro-mode');

        // Restore trigger button
        const trigger = document.getElementById('startInvaders');
        if (trigger) {
            // Clear all inline styles that might interfere
            trigger.style.cssText = '';
            // Also reset the SVG inside
            const svg = trigger.querySelector('svg');
            if (svg) {
                svg.style.cssText = '';
            }
            // Re-trigger animation - Safari needs a more aggressive reset
            trigger.classList.remove('invader-trigger');
            // Use requestAnimationFrame for more reliable reflow in Safari
            requestAnimationFrame(() => {
                trigger.classList.add('invader-trigger');
            });
        }

        // Restore DOM elements
        this.domTargets.forEach(t => {
            if (t.element) {
                t.element.style.visibility = 'visible';
            }
        });
        this.domTargets = [];

        // Restore content hidden out of the gameplay strip
        this.clearedElements.forEach(el => {
            el.style.visibility = '';
        });
        this.clearedElements = [];
    }

    resizeCanvas() {
        const oldWidth = this.width;
        const oldHeight = this.height;
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width;
        this.canvas.height = this.height;
        // Size the element in px, not 100vw/100vh: on iOS Safari 100vh is the
        // toolbar-collapsed height, which stretches the canvas past the visible
        // area and pushes the ship and lives under the browser chrome
        this.canvas.style.width = this.width + 'px';
        this.canvas.style.height = this.height + 'px';
        if (this.ctx) this.ctx.imageSmoothingEnabled = false;
        if (this.player) {
            this.player.y = this.height - 60;
            this.player.x = Math.max(0, Math.min(this.width - this.player.width, this.player.x));
        }
        if (oldWidth && (oldWidth !== this.width || oldHeight !== this.height)) {
            this.relayoutAfterResize();
        }
    }

    // Vertical layout of the play field. Short screens (phones in landscape,
    // foldable inner displays) get smaller bunkers and a shorter alien grid
    // so the formation never spawns on top of the ship
    layoutMetrics() {
        const compact = this.height < 560;
        const playerY = this.height - 60;
        const bunkerPixel = compact ? 3 : 5;
        const bunkerY = compact ? playerY - 70 : playerY - 110;
        const startY = compact ? 56 : 80;
        return { compact, playerY, bunkerPixel, bunkerY, startY };
    }

    gridMetrics() {
        const { compact, bunkerY, startY } = this.layoutMetrics();
        // Grid takes at most 60% of the width and 65% of the space above the
        // bunkers, leaving room for the formation to descend
        const maxGridWidth = this.width * 0.6;
        const maxGridHeight = (bunkerY - startY) * 0.65;
        const cols = this.width < 500 ? 4 : 6;
        const rows = this.width < 500 ? 5 : 6;
        const padding = compact ? 4 : (this.width < 500 ? 6 : 10);
        const byWidth = (maxGridWidth - (cols - 1) * padding) / cols;
        const byHeight = (maxGridHeight - (rows - 1) * padding) / rows;
        const size = Math.max(8, Math.floor(Math.min(50, byWidth, byHeight)));
        const gridWidth = (cols * size) + ((cols - 1) * padding);
        return {
            cols, rows, padding, size, startY,
            startX: (this.width - gridWidth) / 2,
            drop: Math.max(10, Math.min(30, Math.round(size * 0.6)))
        };
    }

    // Re-fit an in-progress game to a new viewport (rotation, Safari toolbar
    // showing/hiding, folding/unfolding) without killing the player
    relayoutAfterResize() {
        if (this.readyPhase) {
            if (this.enemies.length) this.generateEnemies();
            return;
        }
        if (this.gameOver) return;

        // Page text reflows on rotation: un-hide what was cleared for the old
        // strip, clear the new one, and re-measure the shootable elements
        // (keeping already-shot ones listed so stop() restores them)
        this.clearedElements.forEach(el => { el.style.visibility = ''; });
        this.clearArenaZone();
        const shot = this.domTargets.filter(t => !t.alive);
        this.scanDomTargets();
        this.domTargets.push(...shot);

        const grid = this.lastGrid;
        if (grid && this.enemies.length === grid.cols * grid.rows) {
            // How far the formation has marched from its starting spot
            const ref = this.enemies.findIndex(e => e.alive);
            let dx = 0;
            let drops = 0;
            if (ref >= 0) {
                const r = Math.floor(ref / grid.cols);
                const c = ref % grid.cols;
                const e = this.enemies[ref];
                dx = e.x - (grid.startX + c * (grid.size + grid.padding));
                drops = Math.round((e.y - (grid.startY + r * (grid.size + grid.padding))) / grid.drop);
            }

            const next = this.gridMetrics();
            const { bunkerY } = this.layoutMetrics();
            const gridWidth = next.cols * next.size + (next.cols - 1) * next.padding;
            const gridHeight = next.rows * next.size + (next.rows - 1) * next.padding;
            // Keep the formation on screen and above the bunkers
            let shiftY = Math.max(0, drops) * next.drop;
            shiftY = Math.min(shiftY, Math.max(0, bunkerY - 10 - next.startY - gridHeight));
            let shiftX = dx * (this.width / Math.max(1, this.lastLayoutWidth || this.width));
            shiftX = Math.max(20 - next.startX, Math.min(this.width - 20 - next.startX - gridWidth, shiftX));

            if (grid.cols === next.cols && grid.rows === next.rows) {
                this.enemies.forEach((e, i) => {
                    const r = Math.floor(i / next.cols);
                    const c = i % next.cols;
                    e.x = next.startX + shiftX + c * (next.size + next.padding);
                    e.y = next.startY + shiftY + r * (next.size + next.padding);
                    e.width = next.size;
                    e.height = next.size;
                });
                this.lastGrid = next;
                this.enemyDropDistance = next.drop;
                this.lastLayoutWidth = this.width;
            } else {
                // Column/row count changed (crossed the 500px width line):
                // rebuild the grid, keeping the same fraction of aliens dead
                const deadShare = this.enemies.filter(e => !e.alive).length / this.enemies.length;
                this.generateEnemies();
                const kill = Math.round(deadShare * this.enemies.length);
                for (let i = 0; i < kill; i++) this.enemies[this.enemies.length - 1 - i].alive = false;
            }
        }

        // Bunkers: move them, keeping their damage if the shape still fits
        const { bunkerY, bunkerPixel } = this.layoutMetrics();
        const count = this.width < 500 ? 3 : 4;
        if (this.bunkers.length === count && this.bunkers[0].pixel === bunkerPixel) {
            const bunkerWidth = this.bunkers[0].cols * bunkerPixel;
            const slot = this.width / (count + 1);
            this.bunkers.forEach((b, i) => {
                b.x = slot * (i + 1) - bunkerWidth / 2;
                b.y = bunkerY;
            });
        } else if (this.bunkers.length) {
            this.generateBunkers();
        }
    }

    // Game-over/high-score overlay is ~420px tall; shrink it on short screens
    overlayScale() {
        return Math.min(1, (this.height - 20) / 450);
    }

    generateEnemies() {
        const grid = this.gridMetrics();
        const { cols, rows, padding, startX, startY } = grid;
        const enemyWidth = grid.size;
        const enemyHeight = enemyWidth;
        this.enemyDropDistance = grid.drop;
        this.lastGrid = grid;
        this.lastLayoutWidth = this.width;

        // Calculate source image slice size (use fallback if image not loaded)
        const img = this.sprites.profile;
        const imgWidth = img.naturalWidth || img.width || 300;
        const imgHeight = img.naturalHeight || img.height || 300;
        const srcW = imgWidth / cols;
        const srcH = imgHeight / rows;

        // Clear existing enemies before generating new ones
        this.enemies = [];

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                this.enemies.push({
                    x: startX + c * (enemyWidth + padding),
                    y: startY + r * (enemyHeight + padding),
                    width: enemyWidth,
                    height: enemyHeight,
                    type: 'profile_part',
                    alive: true,
                    srcX: c * srcW,
                    srcY: r * srcH,
                    srcW: srcW,
                    srcH: srcH
                });
            }
        }
    }

    generateBunkers() {
        this.bunkers = [];
        const count = this.width < 500 ? 3 : 4;
        const { bunkerY, bunkerPixel: pixel } = this.layoutMetrics();
        // Classic bunker silhouette with the arch notch underneath
        const pattern = [
            '0011111111111100',
            '0111111111111110',
            '1111111111111111',
            '1111111111111111',
            '1111111111111111',
            '1111111111111111',
            '1111100000011111',
            '1111000000001111',
            '1110000000000111'
        ];
        const bunkerWidth = pattern[0].length * pixel;
        const slot = this.width / (count + 1);

        for (let i = 0; i < count; i++) {
            this.bunkers.push({
                x: slot * (i + 1) - bunkerWidth / 2,
                y: bunkerY,
                pixel: pixel,
                cols: pattern[0].length,
                rows: pattern.length,
                grid: pattern.map(row => row.split('').map(ch => ch === '1'))
            });
        }
    }

    // Erode a ragged blast crater around the hit point
    damageBunker(bunker, hitX, hitY) {
        const c0 = Math.floor((hitX - bunker.x) / bunker.pixel);
        const r0 = Math.floor((hitY - bunker.y) / bunker.pixel);
        for (let r = r0 - 2; r <= r0 + 2; r++) {
            for (let c = c0 - 2; c <= c0 + 2; c++) {
                if (r < 0 || r >= bunker.rows || c < 0 || c >= bunker.cols) continue;
                const dist = Math.abs(r - r0) + Math.abs(c - c0);
                if (dist <= 1 || (dist === 2 && Math.random() < 0.7) || (dist > 2 && Math.random() < 0.25)) {
                    bunker.grid[r][c] = false;
                }
            }
        }
    }

    // Returns true if the point sits on a still-solid bunker cell (and erodes it)
    bunkerAbsorbs(x, y) {
        for (const bunker of this.bunkers) {
            if (x < bunker.x || x > bunker.x + bunker.cols * bunker.pixel ||
                y < bunker.y || y > bunker.y + bunker.rows * bunker.pixel) continue;
            const c = Math.floor((x - bunker.x) / bunker.pixel);
            const r = Math.floor((y - bunker.y) / bunker.pixel);
            if (bunker.grid[r] && bunker.grid[r][c]) {
                this.damageBunker(bunker, x, y);
                return true;
            }
        }
        return false;
    }

    // Hide page content that sits in the bottom gameplay strip (bunkers,
    // player ship, lives) so text doesn't overlap the arena; restored on stop()
    clearArenaZone() {
        this.clearedElements = [];
        const cutoff = this.layoutMetrics().bunkerY - 20;
        const selector = 'h1, h2, h3, p, img:not([src*="data:"]), a, button:not(#startInvaders), .writing-featured, .writing-item';

        document.querySelectorAll(selector).forEach(el => {
            if (el.closest('#invaders-canvas') || el.closest('.invader-trigger')) return;
            if (el.style.visibility === 'hidden') return;
            const rect = el.getBoundingClientRect();
            if (rect.height > 0 && rect.top < this.height && rect.bottom > cutoff) {
                el.style.visibility = 'hidden';
                this.clearedElements.push(el);
            }
        });
    }

    scanDomTargets() {
        // Clear existing targets
        this.domTargets = [];

        // Find visible elements to shoot (exclude game UI elements)
        const selector = 'h1, h2, h3, p, img:not([src*="data:"]), a, button:not(#startInvaders), .writing-featured, .writing-item';
        const elements = document.querySelectorAll(selector);

        elements.forEach(el => {
            // Skip elements that are part of the game or hidden
            if (el.closest('#invaders-canvas') || el.closest('.invader-trigger')) {
                return;
            }
            // Skip content hidden by clearArenaZone (or inside a hidden parent)
            if (getComputedStyle(el).visibility === 'hidden') {
                return;
            }

            const rect = el.getBoundingClientRect();
            // Check if visible and within viewport
            if (rect.width > 10 && rect.height > 10 &&
                rect.top >= 0 && rect.bottom <= this.height &&
                rect.left >= 0 && rect.right <= this.width) {
                this.domTargets.push({
                    element: el,
                    rect: rect,
                    alive: true
                });
            }
        });
    }

    update(dt) {
        // Ready phase - just track time, skip all game logic
        if (this.readyPhase) {
            this.readyTime += dt;
            return;
        }

        // Track game time for UI hints
        this.gameTime += dt;

        // Player Movement - Keyboard
        if (this.keys.ArrowLeft) this.player.x -= this.player.speed * dt;
        if (this.keys.ArrowRight) this.player.x += this.player.speed * dt;

        // Touch: movement happens in handleTouchMove; holding a finger down
        // keeps firing at a steady rate
        if (this.touch.active) {
            const now = Date.now();
            if (now - this.touch.lastShot > this.holdFireInterval) {
                this.fireBullet();
                this.touch.lastShot = now;
            }
        }

        // Clamp Player
        this.player.x = Math.max(0, Math.min(this.width - this.player.width, this.player.x));

        // Shooting
        if (this.keys.Space) {
            this.keys.Space = false; // Semi-automatic for now
            this.fireBullet();
        }

        // Bullets - update positions
        this.bullets.forEach(b => {
            b.y -= b.speed * dt;
        });
        // Remove off-screen bullets
        this.bullets = this.bullets.filter(b => b.y >= 0);

        // Collision Detection
        this.checkCollisions();

        // Helper to check edge collisions
        let hitEdge = false;

        // Enemy Movement
        this.enemies.forEach(e => {
            if (!e.alive) return;
            e.x += this.enemySpeed * dt * this.enemyDirection;

            // Check edges
            if ((this.enemyDirection === 1 && e.x + e.width > this.width - 20) ||
                (this.enemyDirection === -1 && e.x < 20)) {
                hitEdge = true;
            }
        });

        if (hitEdge) {
            this.enemyDirection *= -1;
            this.enemies.forEach(e => {
                e.y += this.enemyDropDistance;
            });
        }

        // Descending enemies grind away any bunker pixels they touch
        this.enemies.forEach(e => {
            if (!e.alive) return;
            this.bunkers.forEach(bunker => {
                const bbox = {
                    x: bunker.x, y: bunker.y,
                    width: bunker.cols * bunker.pixel,
                    height: bunker.rows * bunker.pixel
                };
                if (!this.rectIntersect(e, bbox)) return;
                for (let r = 0; r < bunker.rows; r++) {
                    for (let c = 0; c < bunker.cols; c++) {
                        if (!bunker.grid[r][c]) continue;
                        const px = bunker.x + c * bunker.pixel;
                        const py = bunker.y + r * bunker.pixel;
                        if (px + bunker.pixel > e.x && px < e.x + e.width &&
                            py + bunker.pixel > e.y && py < e.y + e.height) {
                            bunker.grid[r][c] = false;
                        }
                    }
                }
            });
        });

        // Enemy Shooting (rate varies by level)
        this.lastEnemyShot += dt;
        if (this.lastEnemyShot >= this.enemyFireRate && !this.gameOver) {
            const aliveEnemies = this.enemies.filter(e => e.alive);
            if (aliveEnemies.length > 0) {
                const shooter = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];
                this.enemyBullets.push({
                    x: shooter.x + shooter.width / 2,
                    y: shooter.y + shooter.height,
                    width: 4,
                    height: 12,
                    speed: 300
                });
                this.lastEnemyShot = 0;
            }
        }

        // Update enemy bullets
        this.enemyBullets.forEach(b => {
            b.y += b.speed * dt;
        });
        // Remove off-screen enemy bullets
        this.enemyBullets = this.enemyBullets.filter(b => b.y < this.height);

        // Enemy bullets vs bunkers
        for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
            const b = this.enemyBullets[i];
            if (this.bunkerAbsorbs(b.x + b.width / 2, b.y + b.height)) {
                this.enemyBullets.splice(i, 1);
            }
        }

        // Check enemy bullets hitting player (costs a life, not the game)
        if (!this.gameOver && this.invulnTime <= 0) {
            for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
                const b = this.enemyBullets[i];
                if (this.rectIntersect(b, this.player)) {
                    this.enemyBullets.splice(i, 1);
                    this.createExplosion(this.player.x + this.player.width / 2, this.player.y, '#22d3ee', 50);
                    this.playExplosionSound();
                    this.lives--;
                    if (this.lives <= 0) {
                        this.triggerGameOver();
                    } else {
                        this.invulnTime = 1.5;
                    }
                    break;
                }
            }
        }
        this.invulnTime = Math.max(0, this.invulnTime - dt);

        // UFO mystery ship - spawn, move, despawn
        if (!this.gameOver) {
            if (this.ufo) {
                this.ufo.x += this.ufo.speed * this.ufo.dir * dt;
                if ((this.ufo.dir === 1 && this.ufo.x > this.width + this.ufo.width) ||
                    (this.ufo.dir === -1 && this.ufo.x < -this.ufo.width * 2)) {
                    // Escaped off-screen
                    this.ufo = null;
                    this.stopUfoSound();
                    this.nextUfoIn = this.randomUfoDelay();
                }
            } else {
                this.nextUfoIn -= dt;
                if (this.nextUfoIn <= 0) {
                    this.spawnUfo();
                }
            }
        }

        // Score popups - float up and fade
        this.scorePopups.forEach(p => {
            p.life -= dt;
            p.y -= 35 * dt;
        });
        this.scorePopups = this.scorePopups.filter(p => p.life > 0);

        // Particles - update positions
        this.particles.forEach(p => {
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        });
        // Remove dead particles
        this.particles = this.particles.filter(p => p.life > 0);

        // Game Over Check: Player Collision
        if (!this.gameOver) {
            this.enemies.forEach(e => {
                if (e.alive && this.rectIntersect(e, this.player)) {
                    this.createExplosion(this.player.x, this.player.y, '#22d3ee', 50);
                    this.triggerGameOver();
                }
            });

            // Win Condition: All enemies dead - advance to next level
            if (this.enemies.length > 0 && this.enemies.every(e => !e.alive)) {
                this.startNextLevel();
            }
        }
    }

    applyLevelDifficulty() {
        // Increase speed by 20% per level, fire rate decreases (faster shooting)
        this.enemySpeed = this.baseEnemySpeed * (1 + (this.level - 1) * 0.2);
        this.enemyFireRate = Math.max(0.2, this.baseFireRate - (this.level - 1) * 0.15);
        this.enemyDirection = 1; // Reset direction
    }

    startNextLevel() {
        this.level++;
        this.levelStartTime = this.gameTime;

        // Clear bullets and any UFO in flight
        this.bullets = [];
        this.enemyBullets = [];
        this.lastEnemyShot = 0;
        this.ufo = null;
        this.stopUfoSound();
        this.nextUfoIn = this.randomUfoDelay();

        // Apply new difficulty
        this.applyLevelDifficulty();

        // Regenerate enemies and rebuild bunkers
        this.generateEnemies();
        this.generateBunkers();

        // Bonus points for completing a level
        this.score += 500 * (this.level - 1);
    }

    // The game-over dispatch, written once when the game ends so the day
    // of the week does not change under a player who leaves the screen open
    composeBulletin() {
        const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
        const points = this.score === 0
            ? 'no points'
            : `${this.score.toLocaleString('en-US')} ${this.score === 1 ? 'point' : 'points'}`;
        const lede = this.pageClearedAwarded
            ? `Invaders overran what was left of burtherman.com on ${day}, after its defender had already destroyed the site.`
            : `Invaders overran burtherman.com on ${day}.`;
        return `BROOKLYN, N.Y. \u2014 ${lede} The defense reached Level ${this.level} and scored ${points}.`;
    }

    // Break text into lines no wider than maxWidth, using the current ctx.font
    wrapText(text, maxWidth) {
        const lines = [];
        let line = '';
        for (const word of text.split(' ')) {
            const candidate = line ? `${line} ${word}` : word;
            if (line && this.ctx.measureText(candidate).width > maxWidth) {
                lines.push(line);
                line = word;
            } else {
                line = candidate;
            }
        }
        if (line) lines.push(line);
        return lines;
    }

    triggerGameOver() {
        this.gameOver = true;
        this.ufo = null;
        this.stopUfoSound();
        this.stopRhythm();
        this.playGameOverSound();
        this.bulletinText = this.composeBulletin();

        // Check if this is a high score
        if (this.score > 0 && this.isHighScore(this.score)) {
            this.enteringName = true;
            this.playerName = ['A', 'A', 'A'];
            this.nameIndex = 0;
            this.scoreSaved = false;
        } else {
            this.scoreSaved = true; // No name entry needed
        }
    }

    fireBullet() {
        if (this.gameOver) return;
        this.bullets.push({
            x: this.player.x + this.player.width / 2,
            y: this.player.y,
            width: 4,
            height: 10,
            speed: 600
        });

        this.playShootSound();
    }

    randomUfoDelay() {
        // 12-20 seconds between mystery ships
        return 12 + Math.random() * 8;
    }

    spawnUfo() {
        const dir = Math.random() < 0.5 ? 1 : -1;
        const width = 48;
        this.ufo = {
            x: dir === 1 ? -width : this.width,
            y: 54,
            width: width,
            height: 21,
            speed: 140 + (this.level - 1) * 15,
            dir: dir
        };
        this.startUfoSound();
    }

    checkCollisions() {
        // Player bullets vs bunkers (yes, you can shoot through your own cover)
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            if (this.bunkerAbsorbs(b.x + b.width / 2, b.y)) {
                this.bullets.splice(i, 1);
            }
        }

        // Bullets vs UFO
        if (this.ufo) {
            for (let i = this.bullets.length - 1; i >= 0; i--) {
                if (this.rectIntersect(this.bullets[i], this.ufo)) {
                    this.bullets.splice(i, 1);
                    const bonuses = [50, 100, 150, 300];
                    const bonus = bonuses[Math.floor(Math.random() * bonuses.length)];
                    this.score += bonus;
                    this.scorePopups.push({
                        x: this.ufo.x + this.ufo.width / 2,
                        y: this.ufo.y,
                        text: `+${bonus}`,
                        life: 1.2
                    });
                    this.createExplosion(
                        this.ufo.x + this.ufo.width / 2,
                        this.ufo.y + this.ufo.height / 2,
                        '#d94f48', 40);
                    this.playExplosionSound();
                    this.ufo = null;
                    this.stopUfoSound();
                    this.nextUfoIn = this.randomUfoDelay();
                    break;
                }
            }
        }

        // Bullets vs Enemies
        for (let i = this.bullets.length - 1; i >= 0; i--) {
            const b = this.bullets[i];
            let hit = false;

            // Check Space Invaders
            for (let e of this.enemies) {
                if (e.alive && this.rectIntersect(b, e)) {
                    e.alive = false;
                    hit = true;
                    this.score += 100;
                    this.createExplosion(e.x + e.width / 2, e.y + e.height / 2, '#00ff00');
                    this.playExplosionSound();
                    break;
                }
            }

            // Check DOM Targets
            if (!hit) {
                for (let t of this.domTargets) {
                    if (t.alive && this.rectIntersect(b, {
                        x: t.rect.left,
                        y: t.rect.top,
                        width: t.rect.width,
                        height: t.rect.height
                    })) {
                        t.alive = false;
                        t.element.style.visibility = 'hidden'; // Hide from DOM
                        hit = true;
                        this.score += 50;
                        // One-time bonus for wiping every element off the page
                        if (!this.pageClearedAwarded && this.domTargets.length >= 3 &&
                            this.domTargets.every(target => !target.alive)) {
                            this.pageClearedAwarded = true;
                            this.score += 1000;
                            this.scorePopups.push({
                                x: this.width / 2,
                                y: this.height / 2 - 100,
                                text: 'SITE DESTROYED +1000',
                                life: 2
                            });
                        }
                        this.createExplosion(
                            t.rect.left + t.rect.width / 2,
                            t.rect.top + t.rect.height / 2,
                            '#ffffff',
                            Math.min(t.rect.width, 100)
                        );
                        break;
                    }
                }
            }

            if (hit) {
                this.bullets.splice(i, 1);
            }
        }
    }

    rectIntersect(r1, r2) {
        return !(r2.x > r1.x + r1.width ||
            r2.x + r2.width < r1.x ||
            r2.y > r1.y + r1.height ||
            r2.y + r2.height < r1.y);
    }

    createExplosion(x, y, color, size = 20) {
        const count = 10;
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * 100;
            this.particles.push({
                x: x,
                y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 0.5,
                color: color,
                size: Math.random() * 3 + 1
            });
        }
    }

    loop(timestamp) {
        if (!this.active) return;
        const dt = (timestamp - this.lastTime) / 1000;
        this.lastTime = timestamp;

        this.update(dt);
        this.draw();

        requestAnimationFrame((t) => this.loop(t));
    }

    draw() {
        this.ctx.clearRect(0, 0, this.width, this.height);

        // Draw Ready Phase Screen
        if (this.readyPhase) {
            // Dim the page
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
            this.ctx.fillRect(0, 0, this.width, this.height);

            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';

            // "READY PLAYER ONE" with pulsing glow
            const pulse = Math.sin(this.readyTime * 3) * 0.2 + 0.8;
            const titleSize = this.width < 500 ? 30 : 52;

            this.ctx.globalAlpha = pulse;

            // Shadow/glow
            this.ctx.fillStyle = '#005500';
            this.ctx.font = `bold ${titleSize}px "Courier New", monospace`;
            this.ctx.fillText("READY PLAYER ONE", this.width / 2 + 2, this.height / 2 - 48);

            // Main text
            this.ctx.fillStyle = '#00ff00';
            this.ctx.fillText("READY PLAYER ONE", this.width / 2, this.height / 2 - 50);

            this.ctx.globalAlpha = 1;

            // Control instructions
            const instrSize = this.width < 500 ? 14 : 20;
            this.ctx.fillStyle = '#ffffff';
            this.ctx.font = `${instrSize}px "Courier New", monospace`;
            if (this.isTouchDevice) {
                this.ctx.fillText("DRAG anywhere to move \u2022 TAP to shoot", this.width / 2, this.height / 2 + 15);
            } else {
                this.ctx.fillText("\u2190 \u2192 to move \u2022 SPACE to shoot \u2022 ESC to quit", this.width / 2, this.height / 2 + 15);
            }

            // Blinking "press to start" prompt
            const blink = Math.sin(this.readyTime * 4) > 0;
            if (blink) {
                this.ctx.fillStyle = '#aaaaaa';
                this.ctx.font = `${this.width < 500 ? 13 : 18}px "Courier New", monospace`;
                const startText = this.isTouchDevice ? "TAP TO START" : "PRESS ANY KEY TO START";
                this.ctx.fillText(startText, this.width / 2, this.height / 2 + 65);
            }

            // Scanlines on top of ready screen
            if (!this.scanlinePattern) {
                const patternCanvas = document.createElement('canvas');
                patternCanvas.width = 1;
                patternCanvas.height = 4;
                const pCtx = patternCanvas.getContext('2d');
                pCtx.fillStyle = 'rgba(0, 20, 0, 0.1)';
                pCtx.fillRect(0, 0, 1, 1);
                this.scanlinePattern = this.ctx.createPattern(patternCanvas, 'repeat');
            }
            this.ctx.fillStyle = this.scanlinePattern;
            this.ctx.fillRect(0, 0, this.width, this.height);

            return; // Don't draw game elements during ready phase
        }

        // Draw Score (bitmap style); smaller on narrow screens so SCORE and
        // LEVEL don't collide
        this.ctx.save();
        this.ctx.font = `bold ${this.width < 500 ? 20 : 32}px "Courier New", monospace`;
        this.ctx.textAlign = 'left';
        this.ctx.textBaseline = 'top';
        // Shadow for depth
        this.ctx.fillStyle = '#005500';
        this.ctx.fillText(`SCORE ${String(this.score).padStart(6, '0')}`, 22, 22);
        // Main text
        this.ctx.fillStyle = '#00ff00';
        this.ctx.fillText(`SCORE ${String(this.score).padStart(6, '0')}`, 20, 20);

        // Draw Level (top right)
        this.ctx.textAlign = 'right';
        this.ctx.fillStyle = '#005555';
        this.ctx.fillText(`LEVEL ${this.level}`, this.width - 18, 22);
        this.ctx.fillStyle = '#22d3ee';
        this.ctx.fillText(`LEVEL ${this.level}`, this.width - 20, 20);
        this.ctx.restore();

        // Draw quit button (X) for touch devices - below level display
        if (this.isTouchDevice && !this.gameOver) {
            this.ctx.save();
            this.ctx.fillStyle = 'rgba(255, 0, 0, 0.25)';
            this.ctx.fillRect(this.width - 52, 48, 44, 44);
            this.ctx.strokeStyle = 'rgba(255, 100, 100, 0.5)';
            this.ctx.lineWidth = 1;
            this.ctx.strokeRect(this.width - 52, 48, 44, 44);
            this.ctx.fillStyle = 'rgba(255, 100, 100, 0.8)';
            this.ctx.font = 'bold 26px "Courier New", monospace';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText('X', this.width - 30, 70);
            this.ctx.restore();
        }

        // Draw Bunkers
        this.ctx.fillStyle = '#00ff00';
        this.bunkers.forEach(bunker => {
            for (let r = 0; r < bunker.rows; r++) {
                for (let c = 0; c < bunker.cols; c++) {
                    if (bunker.grid[r][c]) {
                        this.ctx.fillRect(
                            bunker.x + c * bunker.pixel,
                            bunker.y + r * bunker.pixel,
                            bunker.pixel, bunker.pixel);
                    }
                }
            }
        });

        // Draw Player (blinks while invulnerable after losing a life)
        const blinking = this.invulnTime > 0 && Math.floor(this.invulnTime * 8) % 2 === 1;
        if (!this.gameOver && !blinking) {
            this.ctx.fillStyle = '#00ff00';
            this.drawSprite(this.player.x, this.player.y, 40, 24, 'player');
        }

        // Draw Lives (reserve bows, bottom-left)
        if (!this.gameOver) {
            for (let i = 0; i < this.lives; i++) {
                this.drawSprite(20 + i * 34, this.height - 34, 24, 14, 'player');
            }
        }

        // Draw Enemies (Photo Mosaic)
        this.enemies.forEach(e => {
            if (e.alive) {
                if (this.sprites.profile && this.sprites.profile.complete) {
                    this.ctx.drawImage(this.sprites.profile,
                        e.srcX, e.srcY, e.srcW, e.srcH,
                        e.x, e.y, e.width, e.height);
                } else {
                    // Fallback if image not loaded
                    this.ctx.fillStyle = '#ffffff';
                    this.ctx.fillRect(e.x, e.y, e.width, e.height);
                }
            }
        });

        // Draw UFO mystery ship (pixel saucer in the masthead red)
        if (this.ufo) {
            this.drawUfo(this.ufo);
        }

        // Draw Player Arrows
        this.bullets.forEach(b => {
            const ax = b.x + b.width / 2;
            const ay = b.y;
            const aLen = b.height + 6;

            // Arrow shaft
            this.ctx.strokeStyle = '#b45309';
            this.ctx.lineWidth = 1.5;
            this.ctx.beginPath();
            this.ctx.moveTo(ax, ay);
            this.ctx.lineTo(ax, ay + aLen);
            this.ctx.stroke();

            // Arrowhead
            this.ctx.fillStyle = '#c0c0c0';
            this.ctx.beginPath();
            this.ctx.moveTo(ax, ay - 3);
            this.ctx.lineTo(ax - 3, ay + 4);
            this.ctx.lineTo(ax + 3, ay + 4);
            this.ctx.closePath();
            this.ctx.fill();

            // Fletching
            this.ctx.strokeStyle = '#22d3ee';
            this.ctx.lineWidth = 1;
            this.ctx.beginPath();
            this.ctx.moveTo(ax - 3, ay + aLen - 1);
            this.ctx.lineTo(ax, ay + aLen - 4);
            this.ctx.lineTo(ax + 3, ay + aLen - 1);
            this.ctx.stroke();
        });

        // Draw Enemy Bullets
        this.ctx.fillStyle = '#ff0000';
        this.enemyBullets.forEach(b => {
            this.ctx.fillRect(b.x, b.y, b.width, b.height);
        });

        // Draw Particles
        this.particles.forEach(p => {
            this.ctx.globalAlpha = p.life * 2;
            this.ctx.fillStyle = p.color;
            this.ctx.fillRect(p.x, p.y, p.size, p.size);
            this.ctx.globalAlpha = 1.0;
        });

        // Draw Score Popups (floating bonus points)
        this.scorePopups.forEach(p => {
            this.ctx.globalAlpha = Math.min(1, p.life);
            this.ctx.fillStyle = '#ffff00';
            this.ctx.font = 'bold 20px "Courier New", monospace';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(p.text, p.x, p.y);
            this.ctx.globalAlpha = 1.0;
        });

        // Scanlines Overlay (using cached pattern for performance)
        if (!this.scanlinePattern) {
            const patternCanvas = document.createElement('canvas');
            patternCanvas.width = 1;
            patternCanvas.height = 4;
            const pCtx = patternCanvas.getContext('2d');
            pCtx.fillStyle = 'rgba(0, 20, 0, 0.1)';
            pCtx.fillRect(0, 0, 1, 1);
            this.scanlinePattern = this.ctx.createPattern(patternCanvas, 'repeat');
        }
        this.ctx.fillStyle = this.scanlinePattern;
        this.ctx.fillRect(0, 0, this.width, this.height);

        // Draw Level Announcement (shows for 2 seconds when level starts)
        const timeSinceLevelStart = this.gameTime - this.levelStartTime;
        if (this.level > 1 && timeSinceLevelStart < 2) {
            const alpha = timeSinceLevelStart > 1.5 ? 1 - (timeSinceLevelStart - 1.5) * 2 : 1;

            this.ctx.globalAlpha = alpha;
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
            this.ctx.fillRect(this.width / 2 - 150, this.height / 2 - 50, 300, 100);

            this.ctx.fillStyle = '#ffff00';
            this.ctx.font = 'bold 48px "Courier New", monospace';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';
            this.ctx.fillText(`LEVEL ${this.level}`, this.width / 2, this.height / 2);
            this.ctx.globalAlpha = 1;
        }

        // Draw Game Over Screen
        if (this.gameOver) {
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
            this.ctx.fillRect(0, 0, this.width, this.height);

            // Scale the overlay around the center so it fits short screens
            const s = this.overlayScale();
            this.ctx.save();
            this.ctx.translate(this.width / 2, this.height / 2);
            this.ctx.scale(s, s);
            this.ctx.translate(-this.width / 2, -this.height / 2);

            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';

            // Wire-bulletin ending: a slug, then a one-sentence dispatch with the
            // site's dateline, set flush left in a block centred on the screen
            const bodySize = this.width < 500 ? 15 : 18;
            const lineHeight = bodySize + 6;
            const blockWidth = Math.min(520, this.width - 40);
            const blockX = this.width / 2 - blockWidth / 2;
            this.ctx.textAlign = 'left';
            this.ctx.font = `${bodySize}px "Courier New", monospace`;
            const lines = this.wrapText(this.bulletinText, blockWidth);
            // The last line always ends just above the name entry / high scores
            const firstLineY = this.height / 2 - 68 - (lines.length - 1) * lineHeight;

            this.ctx.fillStyle = '#d94f48';
            this.ctx.font = 'bold 20px "Courier New", monospace';
            this.ctx.fillText('BULLETIN', blockX, firstLineY - 32);

            this.ctx.fillStyle = '#ebe8e1';
            this.ctx.font = `${bodySize}px "Courier New", monospace`;
            lines.forEach((line, i) => {
                this.ctx.fillText(line, blockX, firstLineY + i * lineHeight);
            });
            this.ctx.textAlign = 'center';

            if (this.enteringName) {
                // Name entry UI
                this.ctx.fillStyle = '#ffff00';
                this.ctx.font = '20px "Courier New", monospace';
                this.ctx.fillText("NEW HIGH SCORE!", this.width / 2, this.height / 2 - 30);

                this.ctx.fillStyle = '#aaaaaa';
                this.ctx.font = '16px "Courier New", monospace';
                this.ctx.fillText("ENTER YOUR NAME", this.width / 2, this.height / 2);

                // Draw the 3 letters
                this.ctx.font = 'bold 36px "Courier New", monospace';
                const letterSpacing = 50;
                const startX = this.width / 2 - letterSpacing;

                for (let i = 0; i < 3; i++) {
                    const x = startX + i * letterSpacing;
                    const y = this.height / 2 + 50;

                    // On touch: show arrows on all letters; on desktop: only current
                    const showArrows = this.isTouchDevice || i === this.nameIndex;

                    if (i === this.nameIndex) {
                        this.ctx.fillStyle = '#00ff00';
                    } else {
                        this.ctx.fillStyle = '#ffffff';
                    }

                    if (showArrows) {
                        this.ctx.font = '18px "Courier New", monospace';
                        this.ctx.fillText('\u25B2', x, y - 30);
                        this.ctx.fillText('\u25BC', x, y + 35);
                    }

                    this.ctx.font = 'bold 36px "Courier New", monospace';
                    this.ctx.fillText(this.playerName[i], x, y);
                }

                if (this.isTouchDevice) {
                    // Draw SUBMIT button for touch
                    const submitY = this.height / 2 + 110;
                    this.ctx.fillStyle = '#00ff00';
                    this.ctx.strokeStyle = '#00ff00';
                    this.ctx.lineWidth = 2;
                    this.ctx.strokeRect(this.width / 2 - 70, submitY - 18, 140, 36);
                    this.ctx.font = 'bold 20px "Courier New", monospace';
                    this.ctx.fillText("SUBMIT", this.width / 2, submitY);
                } else {
                    this.ctx.fillStyle = '#aaaaaa';
                    this.ctx.font = '14px "Courier New", monospace';
                    this.ctx.fillText("\u2190 \u2192 to select \u2022 \u2191 \u2193 to change \u2022 ENTER to submit", this.width / 2, this.height / 2 + 100);
                }
            } else {
                // Show high scores
                this.ctx.fillStyle = '#ffff00';
                this.ctx.font = 'bold 28px "Courier New", monospace';
                this.ctx.fillText("HIGH SCORES", this.width / 2, this.height / 2 - 20);

                this.ctx.font = 'bold 24px "Courier New", monospace';
                const scores = this.highScores.length > 0 ? this.highScores : [{ name: '---', score: 0 }];

                scores.slice(0, 5).forEach((entry, i) => {
                    const y = this.height / 2 + 25 + i * 36;
                    const isCurrentScore = this.scoreSaved && entry.score === this.score;
                    this.ctx.fillStyle = isCurrentScore ? '#00ff00' : '#ffffff';
                    this.ctx.fillText(`${i + 1}. ${entry.name}  ${String(entry.score).padStart(6, '0')}`, this.width / 2, y);
                });

                // Exit instructions
                this.ctx.fillStyle = '#aaaaaa';
                this.ctx.font = '18px "Courier New", monospace';
                const exitText = this.isTouchDevice ? "Tap anywhere to return" : "Press 'ESC' or 'Q' to return";
                this.ctx.fillText(exitText, this.width / 2, this.height / 2 + 220);
            }
            this.ctx.restore();
        }

        // Show instructions briefly at game start (first 4 seconds)
        if (!this.gameOver && this.gameTime < 4) {
            // Fade out during the last second
            const alpha = this.gameTime > 3 ? 1 - (this.gameTime - 3) : 1;

            // Semi-transparent backdrop centered on screen
            const boxWidth = 400;
            const boxHeight = 60;
            const boxX = (this.width - boxWidth) / 2;
            const boxY = (this.height - boxHeight) / 2;

            this.ctx.fillStyle = `rgba(0, 0, 0, ${0.7 * alpha})`;
            this.ctx.fillRect(boxX, boxY, boxWidth, boxHeight);

            this.ctx.globalAlpha = alpha;
            this.ctx.fillStyle = '#ffffff';
            this.ctx.font = 'bold 18px "Courier New", monospace';
            this.ctx.textAlign = 'center';
            this.ctx.textBaseline = 'middle';

            if (this.isTouchDevice) {
                this.ctx.fillText("DRAG to move • TAP to shoot", this.width / 2, this.height / 2);
            } else {
                this.ctx.fillText("← → to move • SPACE to shoot • ESC to quit", this.width / 2, this.height / 2);
            }
            this.ctx.globalAlpha = 1;
        }
    }

    drawUfo(ufo) {
        // Classic mystery-ship sprite, 16x7 pixel grid
        const pattern = [
            '0000011111100000',
            '0001111111111000',
            '0011111111111100',
            '0110011001100110',
            '1111111111111111',
            '0011100110011100',
            '0001000000001000'
        ];
        const px = ufo.width / 16;
        this.ctx.fillStyle = '#d94f48';
        for (let r = 0; r < pattern.length; r++) {
            for (let c = 0; c < 16; c++) {
                if (pattern[r][c] === '1') {
                    this.ctx.fillRect(ufo.x + c * px, ufo.y + r * px, px + 0.5, px + 0.5);
                }
            }
        }
    }

    drawSprite(x, y, w, h, type) {
        // Proceedural pixel art can go here

        // Bow shape (player)
        if (type === 'player') {
            const cx = x + w / 2;
            const cy = y + h / 2;
            const bowW = w * 0.9;
            const bowH = h * 0.95;

            // Bow limbs (curved arc opening upward)
            this.ctx.strokeStyle = '#22d3ee';
            this.ctx.lineWidth = 2.5;
            this.ctx.lineCap = 'round';
            this.ctx.beginPath();
            this.ctx.moveTo(cx - bowW / 2, cy + bowH * 0.35);
            this.ctx.quadraticCurveTo(cx - bowW * 0.55, cy - bowH * 0.3,
                                       cx, cy - bowH * 0.48);
            this.ctx.quadraticCurveTo(cx + bowW * 0.55, cy - bowH * 0.3,
                                       cx + bowW / 2, cy + bowH * 0.35);
            this.ctx.stroke();

            // Bowstring
            this.ctx.strokeStyle = 'rgba(34,211,238,0.5)';
            this.ctx.lineWidth = 1;
            this.ctx.beginPath();
            this.ctx.moveTo(cx - bowW / 2, cy + bowH * 0.35);
            this.ctx.lineTo(cx, cy + bowH * 0.1);
            this.ctx.lineTo(cx + bowW / 2, cy + bowH * 0.35);
            this.ctx.stroke();

            // Grip (small wrap at center of bow)
            this.ctx.fillStyle = '#b45309';
            this.ctx.fillRect(cx - 2, cy - bowH * 0.08, 4, bowH * 0.16);
        }
    }

    // High Score Methods
    loadHighScores() {
        try {
            const stored = localStorage.getItem('spaceInvadersHighScores');
            return stored ? JSON.parse(stored) : [];
        } catch (e) {
            return [];
        }
    }

    saveHighScores() {
        try {
            localStorage.setItem('spaceInvadersHighScores', JSON.stringify(this.highScores));
        } catch (e) {
            // Storage might be full or disabled
        }
    }

    isHighScore(score) {
        if (this.highScores.length < 5) return true;
        return score > this.highScores[this.highScores.length - 1].score;
    }

    addHighScore(name, score) {
        this.highScores.push({ name, score });
        this.highScores.sort((a, b) => b.score - a.score);
        this.highScores = this.highScores.slice(0, 5); // Keep top 5
        this.saveHighScores();
    }

    handleNameEntry(key) {
        if (!this.enteringName) return false;

        // Character set: A-Z plus space
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ';

        if (key === 'ArrowUp') {
            // Cycle character up
            let char = this.playerName[this.nameIndex];
            let idx = chars.indexOf(char);
            idx = (idx + 1) % chars.length;
            this.playerName[this.nameIndex] = chars[idx];
            return true;
        } else if (key === 'ArrowDown') {
            // Cycle character down
            let char = this.playerName[this.nameIndex];
            let idx = chars.indexOf(char);
            idx = (idx - 1 + chars.length) % chars.length;
            this.playerName[this.nameIndex] = chars[idx];
            return true;
        } else if (key === 'ArrowRight') {
            this.nameIndex = Math.min(2, this.nameIndex + 1);
            return true;
        } else if (key === 'ArrowLeft') {
            this.nameIndex = Math.max(0, this.nameIndex - 1);
            return true;
        } else if (key === 'Enter') {
            // Submit name
            this.addHighScore(this.playerName.join(''), this.score);
            this.enteringName = false;
            this.scoreSaved = true;
            return true;
        }
        return false;
    }

    handleNameTouch(tx, ty) {
        if (!this.enteringName) return;

        // Map the tap into the (possibly scaled) overlay's coordinates
        const s = this.overlayScale();
        tx = this.width / 2 + (tx - this.width / 2) / s;
        ty = this.height / 2 + (ty - this.height / 2) / s;

        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ';
        const letterSpacing = 50;
        const startX = this.width / 2 - letterSpacing;
        const letterY = this.height / 2 + 50;

        // Check if tap is on a letter column (select it)
        for (let i = 0; i < 3; i++) {
            const x = startX + i * letterSpacing;
            if (Math.abs(tx - x) < 30) {
                // Tap on up arrow region (above letter)
                if (ty > letterY - 50 && ty < letterY - 10) {
                    this.nameIndex = i;
                    let idx = chars.indexOf(this.playerName[i]);
                    idx = (idx + 1) % chars.length;
                    this.playerName[i] = chars[idx];
                    return;
                }
                // Tap on down arrow region (below letter)
                if (ty > letterY + 15 && ty < letterY + 55) {
                    this.nameIndex = i;
                    let idx = chars.indexOf(this.playerName[i]);
                    idx = (idx - 1 + chars.length) % chars.length;
                    this.playerName[i] = chars[idx];
                    return;
                }
                // Tap on the letter itself - select this position
                if (ty >= letterY - 10 && ty <= letterY + 15) {
                    this.nameIndex = i;
                    return;
                }
            }
        }

        // Check submit button tap
        const submitY = this.height / 2 + 110;
        if (ty > submitY - 20 && ty < submitY + 20 && Math.abs(tx - this.width / 2) < 80) {
            this.addHighScore(this.playerName.join(''), this.score);
            this.enteringName = false;
            this.scoreSaved = true;
        }
    }

    // Audio Methods
    // iOS Safari only lets an AudioContext make sound if it is created or
    // resumed inside a user gesture (click, touchend, keydown; touchstart
    // doesn't count). script.js calls this from the launch click, and the
    // game's touchend/keydown handlers call unlockAudio() as a fallback.
    initAudio() {
        if (!this.audioCtx || this.audioCtx.state === 'closed') {
            try {
                this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            } catch (e) {
                // Audio not supported
                this.audioCtx = null;
                return;
            }
        }
        this.unlockAudio();
    }

    unlockAudio() {
        const ctx = this.audioCtx;
        if (!ctx || ctx.state === 'running') return;
        ctx.resume().catch(() => {});
        // Older iOS also wants a sound started during the gesture
        try {
            const src = ctx.createBufferSource();
            src.buffer = ctx.createBuffer(1, 1, 22050);
            src.connect(ctx.destination);
            src.start(0);
        } catch (e) { /* ignore */ }
    }

    playReadySound() {
        if (!this.audioCtx) return;

        // Ascending arpeggio - C major through two octaves
        const notes = [262, 330, 392, 523, 659, 784, 1047];
        const noteLength = 0.12;
        const gap = 0.02;
        const now = this.audioCtx.currentTime;

        notes.forEach((freq, i) => {
            const osc = this.audioCtx.createOscillator();
            const gain = this.audioCtx.createGain();

            osc.connect(gain);
            gain.connect(this.audioCtx.destination);

            osc.type = 'square';
            osc.frequency.setValueAtTime(freq, now);

            const start = now + i * (noteLength + gap);
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.15, start + 0.01);
            gain.gain.setValueAtTime(0.15, start + noteLength - 0.03);
            gain.gain.linearRampToValueAtTime(0, start + noteLength);

            osc.start(start);
            osc.stop(start + noteLength);
        });
    }

    playShootSound() {
        if (!this.audioCtx) return;

        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.type = 'square';
        osc.frequency.setValueAtTime(880, this.audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(110, this.audioCtx.currentTime + 0.1);

        gain.gain.setValueAtTime(0.15, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.1);

        osc.start(this.audioCtx.currentTime);
        osc.stop(this.audioCtx.currentTime + 0.1);
    }

    playExplosionSound() {
        if (!this.audioCtx) return;

        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, this.audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(30, this.audioCtx.currentTime + 0.2);

        gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.2);

        osc.start(this.audioCtx.currentTime);
        osc.stop(this.audioCtx.currentTime + 0.2);
    }

    playGameOverSound() {
        if (!this.audioCtx) return;

        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.type = 'square';
        // Long dramatic descent from high to very low
        osc.frequency.setValueAtTime(1200, this.audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, this.audioCtx.currentTime + 1.5);

        gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime);
        gain.gain.setValueAtTime(0.2, this.audioCtx.currentTime + 1.2);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 1.5);

        osc.start(this.audioCtx.currentTime);
        osc.stop(this.audioCtx.currentTime + 1.5);
    }

    startUfoSound() {
        if (!this.audioCtx || this.ufoSound) return;

        // Classic warbling siren: an LFO wobbling the oscillator pitch
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        const lfo = this.audioCtx.createOscillator();
        const lfoGain = this.audioCtx.createGain();

        osc.type = 'triangle';
        osc.frequency.value = 340;
        lfo.type = 'sine';
        lfo.frequency.value = 9;
        lfoGain.gain.value = 70;

        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        gain.gain.value = 0.045;

        osc.start();
        lfo.start();
        this.ufoSound = { osc, lfo, gain };
    }

    stopUfoSound() {
        if (!this.ufoSound) return;
        try {
            this.ufoSound.osc.stop();
            this.ufoSound.lfo.stop();
        } catch (e) {
            // Already stopped or context closed
        }
        this.ufoSound = null;
    }

    playRhythmNote() {
        if (!this.audioCtx || this.gameOver) return;

        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.type = 'square';
        // Alternate between two notes a half step apart (e.g., E and F)
        const baseFreq = 82.41; // E2
        const freq = this.rhythmNote === 0 ? baseFreq : baseFreq * Math.pow(2, 1/12); // Half step up
        osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);

        gain.gain.setValueAtTime(0.1, this.audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.audioCtx.currentTime + 0.08);

        osc.start(this.audioCtx.currentTime);
        osc.stop(this.audioCtx.currentTime + 0.08);

        this.rhythmNote = 1 - this.rhythmNote; // Toggle between 0 and 1
    }

    startRhythm() {
        this.stopRhythm(); // Clear any existing rhythm

        const updateRhythm = () => {
            if (!this.active) return;

            this.playRhythmNote();

            // Speed up based on level and remaining enemies
            const aliveCount = this.enemies.filter(e => e.alive).length;
            const totalEnemies = this.enemies.length || 1;
            const enemyFactor = 1 - (aliveCount / totalEnemies) * 0.5; // Speeds up as enemies die
            const levelFactor = 1 - (this.level - 1) * 0.1; // Speeds up with level
            const speed = Math.max(100, this.baseRhythmSpeed * levelFactor * enemyFactor);

            this.rhythmInterval = setTimeout(updateRhythm, speed);
        };

        updateRhythm();
    }

    stopRhythm() {
        if (this.rhythmInterval) {
            clearTimeout(this.rhythmInterval);
            this.rhythmInterval = null;
        }
    }

    stopAudio() {
        this.stopRhythm();
        this.stopUfoSound();
        if (this.audioCtx) {
            this.audioCtx.close().catch(() => {});
            this.audioCtx = null;
        }
    }
}

// Global instance to be accessible
window.spaceInvaders = new SpaceInvadersGame();
