// bomb.js
const Bomb = function (ctx, x, y, map, player) {
    const BOMB_SIZE = 16;
    const BOMB_TIMER = 3000; // 3 seconds before explosion
    const EXPLOSION_DURATION = 1000; // 1 second explosion duration
    
    let planted = false;
    let plantTime = 0;
    let playerCanPassThrough = true;
    let initialDirection = null;
    let exploding = false;
    let explosionTime = 0;
    let explosionRange = 1; // Number of tiles the explosion reaches

    // After defining your sounds object
    window.gameSounds = sounds;

    // Load bomb images - assuming these exist
    const bombImages = [];
    for (let i = 1; i <= 4; i++) {
        const img = new Image();
        // Use direct path based on your file structure
        img.src = `img/bomb_0${i}.png`;
        bombImages.push(img);
    }

    // Load explosion animation images
    const explosionImages = {
        center: [],
        horizontal: [],
        vertical: [],
        left: [],
        right: [],
        up: [],
        down: []
    };

    // Load animation sequences by directly referencing the files as shown in your file browser
    for (let i = 1; i <= 4; i++) {
        const numStr = i < 10 ? `0${i}` : `${i}`;

        const middleImg = new Image();
        middleImg.src = `Booms/middle_${numStr}.png`;  // Direct reference, no folder path
        explosionImages.center.push(middleImg);

        const levelImg = new Image();
        levelImg.src = `Booms/level_${numStr}.png`;  // Direct reference
        explosionImages.horizontal.push(levelImg);

        const verticalImg = new Image();
        verticalImg.src = `Booms/vertical_${numStr}.png`;  // Direct reference
        explosionImages.vertical.push(verticalImg);

        const leftImg = new Image();
        leftImg.src = `Booms/left_${numStr}.png`;  // Direct reference
        explosionImages.left.push(leftImg);

        const rightImg = new Image();
        rightImg.src = `Booms/right_${numStr}.png`;  // Direct reference
        explosionImages.right.push(rightImg);

        const upImg = new Image();
        upImg.src = `Booms/up_${numStr}.png`;  // Direct reference
        explosionImages.up.push(upImg);

        const downImg = new Image();
        downImg.src = `Booms/down_${numStr}.png`;  // Direct reference
        explosionImages.down.push(downImg);
    }

    // Add event listeners to track image loading
    const imageLoadPromises = [];

    // Function to create load promise for an image
    const createLoadPromise = (img) => {
        return new Promise((resolve, reject) => {
            img.onload = () => resolve(img);
            img.onerror = (e) => {
                console.error(`Failed to load: ${img.src}`);
                // Still resolve so we don't block execution
                resolve(null);
            };
        });
    };

    // Create promises for all images to track loading
    Object.values(explosionImages).forEach(imgArray => {
        imgArray.forEach(img => {
            imageLoadPromises.push(createLoadPromise(img));
        });
    });

    bombImages.forEach(img => {
        imageLoadPromises.push(createLoadPromise(img));
    });

    // When all images loaded (or failed), log status
    Promise.all(imageLoadPromises).then(results => {
        const loadedCount = results.filter(r => r !== null).length;
        console.log(`Loaded ${loadedCount}/${imageLoadPromises.length} explosion/bomb images`);
    });

    let currentFrame = 0;
    let lastFrameTime = 0;
    const FRAME_DURATION = 250;
    let explosionTiles = []; // Will store coordinates of explosion tiles
    let explosionAnimFrame = 0;

    // Rest of the code remains the same

    const getGridPosition = function () {
        return {
            x: Math.floor(x / BOMB_SIZE),
            y: Math.floor(y / BOMB_SIZE)
        };
    };

    const plant = function (playerX, playerY) {
        // Add offset to account for player's hitbox
        const verticalOffset = 6; // Same offset used in player collision detection
        const adjustedY = playerY + verticalOffset;
        
        // Calculate grid position using adjusted coordinates
        const gridX = Math.floor(playerX / BOMB_SIZE);
        const gridY = Math.floor(adjustedY / BOMB_SIZE);
    
        // Place bomb at center of grid cell
        x = gridX * BOMB_SIZE + BOMB_SIZE / 2;
        y = gridY * BOMB_SIZE + BOMB_SIZE / 2;
    
        planted = true;
        plantTime = performance.now();
        lastPlayerPosition = { x: playerX, y: playerY };
        playerCanPassThrough = true;
        initialDirection = null;
        exploding = false;
        explosionTiles = [];
        explosionAnimFrame = 0;
    
        console.log("Bomb planted at", x, y, "time:", plantTime);
    };

    const checkCollision = function (posX, posY, direction) {
        if (!planted) return false;

        // Remove explosion collision check
        if (exploding) {
            return false;  // Always return false during explosion
        }

        // Regular bomb collision check
        const hitboxWidth = 6;
        const verticalOffset = 6;
        const checkY = posY + verticalOffset;

        // Get bomb and player grid positions
        const bombGrid = getGridPosition();
        const playerGrid = {
            x: Math.floor(posX / BOMB_SIZE),
            y: Math.floor(checkY / BOMB_SIZE)
        };

        // If in the same grid cell
        if (bombGrid.x === playerGrid.x && bombGrid.y === playerGrid.y) {
            if (playerCanPassThrough) {
                // Record initial direction of movement only if we don't have one yet
                if (initialDirection === null && direction) {
                    initialDirection = direction;
                    // Consider primary directions only (up, down, left, right)
                    // This helps prevent small deviations from blocking movement
                    if (initialDirection === "up-left" || initialDirection === "up-right") {
                        initialDirection = "up";
                    } else if (initialDirection === "down-left" || initialDirection === "down-right") {
                        initialDirection = "down";
                    }
                }

                // More lenient direction checking - only care about general direction
                let currentMainDirection = direction;
                if (direction === "up-left" || direction === "up-right") {
                    currentMainDirection = "up";
                } else if (direction === "down-left" || direction === "down-right") {
                    currentMainDirection = "down";
                }

                // Only block if we completely change direction
                if (initialDirection !== null &&
                    currentMainDirection !== initialDirection &&
                    (
                        (initialDirection === "up" && currentMainDirection !== "up") ||
                        (initialDirection === "down" && currentMainDirection !== "down") ||
                        (initialDirection === "left" && currentMainDirection !== "left") ||
                        (initialDirection === "right" && currentMainDirection !== "right")
                    )) {
                    playerCanPassThrough = false;
                    return true;
                }

                return false;
            }
            return true;
        } else {
            // Player left the bomb's grid cell
            playerCanPassThrough = false;
        }

        return false;
    };

    const calculateExplosion = function () {
        const bombGrid = getGridPosition();
        explosionTiles = [{
            x: bombGrid.x,
            y: bombGrid.y,
            type: 'center'
        }];

        console.log("Calculating explosion at grid position:", bombGrid);

        const directions = [
            { dx: 1, dy: 0, type: 'horizontal', end: 'right' },
            { dx: -1, dy: 0, type: 'horizontal', end: 'left' },
            { dx: 0, dy: -1, type: 'vertical', end: 'up' },
            { dx: 0, dy: 1, type: 'vertical', end: 'down' }
        ];

        for (const dir of directions) {
            for (let i = 1; i <= explosionRange; i++) {
                const checkX = bombGrid.x + (dir.dx * i);
                const checkY = bombGrid.y + (dir.dy * i);

                console.log("Checking position:", checkX, checkY);

                // Check if this tile is a wall
                if (map && typeof map.checkCollision === 'function') {
                    // Check specifically for wall (not wood)
                    if (checkX < 0 || checkX >= map.width / map.tileSize ||
                        checkY < 0 || checkY >= map.height / map.tileSize) {
                        break; // Out of bounds
                    }
                }

                // Check for destructible blocks
                const isDestructible = map && typeof map.isDestructible === 'function' &&
                    map.isDestructible(checkX, checkY);

                // Add this tile to explosion
                explosionTiles.push({
                    x: checkX,
                    y: checkY,
                    type: (i === explosionRange || isDestructible) ? dir.end : dir.type
                });

                // If we hit a wall or destructible, stop after this tile
                if (map.checkCollision(checkX, checkY)) {
                    if (!isDestructible) {
                        // If it's a wall (not wood), don't include this tile
                        explosionTiles.pop();
                    }
                    break;
                }
            }
        }

        console.log("Final explosion tiles:", explosionTiles);
    };

    const update = function (currentTime) {
        if (planted) {
            if (!exploding) {
                // Update bomb animation
                if (currentTime - lastFrameTime > FRAME_DURATION) {
                    currentFrame = (currentFrame + 1) % 4;
                    lastFrameTime = currentTime;
                }
    
                // When the bomb is about to explode
                if (currentTime - plantTime >= BOMB_TIMER) {
                    exploding = true;
                    explosionTime = currentTime;
                    calculateExplosion();
                    lastFrameTime = currentTime;
                    explosionAnimFrame = 0;
    
                    // Play explosion sound with a slight delay
                    setTimeout(() => {
                        // Access the global sounds object
                        if (window.gameSounds && window.gameSounds.bomb_explosion) {
                            window.gameSounds.bomb_explosion.play();
                        }
                    }, 100); // 100ms delay (adjust as needed)
    
                    // Rest of explosion handling code...
                    console.log("Bomb exploding, checking for destructible blocks...");
    
                    // Destroy blocks
                    if (map && typeof map.destroyBlock === 'function') {
                        for (const tile of explosionTiles) {
                            console.log("Checking tile:", tile.x, tile.y);
                            if (map.isDestructible && map.isDestructible(tile.x, tile.y)) {
                                console.log("Found destructible block at", tile.x, tile.y);
                                map.destroyBlock(tile.x, tile.y);
                            }
                        }
                    }
                }
            } else {
                // Update explosion animation
                if (currentTime - lastFrameTime > FRAME_DURATION) {
                    explosionAnimFrame = (explosionAnimFrame + 1) % 4;
                    lastFrameTime = currentTime;
                }

                // Check if explosion should end
                if (currentTime - explosionTime >= EXPLOSION_DURATION) {
                    return true; // Signal to remove this bomb
                }
            }
        }
        return false;
    };

    const draw = function () {
        if (!planted) return;

        if (exploding) {
            // Draw explosion
            for (const tile of explosionTiles) {
                const drawX = tile.x * BOMB_SIZE;
                const drawY = tile.y * BOMB_SIZE;

                // Make sure this tile type exists in our images
                if (!explosionImages[tile.type]) {
                    console.error("Missing explosion image type:", tile.type);
                    // Remove the placeholder color
                    continue;
                }

                // Safe drawing - check if image exists and is loaded
                const imgArray = explosionImages[tile.type];
                if (imgArray && explosionAnimFrame < imgArray.length) {
                    const img = imgArray[explosionAnimFrame];

                    // Remove the red square fallback

                    // Only try to draw the image if it's loaded
                    if (img && img.complete && img.naturalHeight !== 0) {
                        try {
                            ctx.drawImage(img, drawX, drawY, BOMB_SIZE, BOMB_SIZE);
                        } catch (e) {
                            console.error("Error drawing explosion:", e);
                        }
                    }
                }
                // Remove the orange placeholder
            }
        } else {
            // Remove the black square fallback

            // Try to draw the bomb image if loaded
            if (bombImages[currentFrame] && bombImages[currentFrame].complete && bombImages[currentFrame].naturalHeight !== 0) {
                try {
                    ctx.drawImage(
                        bombImages[currentFrame],
                        x - BOMB_SIZE / 2,
                        y - BOMB_SIZE / 2,
                        BOMB_SIZE,
                        BOMB_SIZE
                    );
                } catch (e) {
                    console.error("Error drawing bomb:", e);
                }
            }
        }
    };

    const getExplosionTiles = function () {
        return explosionTiles;
    };

    const isExploding = function () {
        return exploding;
    };

    return {
        plant,
        update,
        draw,
        checkCollision,
        getExplosionTiles,
        isExploding
    };
};