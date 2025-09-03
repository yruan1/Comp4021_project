const BombermanMap = function (ctx, tileSize = 16, socket = null) {
    const MAP_WIDTH = 15;
    const MAP_HEIGHT = 15;
    const EMPTY = 0;
    const WALL = 1;
    const WOOD = 2;
    const BOMB_ITEM = 3;
    const SPEED_ITEM = 4;

    // Load all images
    const wallImage = new Image();
    const floorImage = new Image();
    const woodImage = new Image();
    const bombItemImage = new Image();
    const speedItemImage = new Image();

    const _socket = socket;

    // Set image sources
    wallImage.src = 'img/wall.png';
    floorImage.src = 'img/floor.png';
    woodImage.src = 'img/wood.jpg';
    bombItemImage.src = 'img/bombIncreaseItem.png';
    speedItemImage.src = 'img/speedUPItem.png';

    // Store the original map data as a template for resets
    const originalMapData = [
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
        [1, 0, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 0, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 0, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 1],
        [1, 0, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 0, 1],
        [1, 0, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 0, 1],
        [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
    ];

    // Create a copy of the original map data
    let mapData = JSON.parse(JSON.stringify(originalMapData));

    const items = new Map();
    let wallBoxes = [];
    let woodBoxes = [];

    const initializeBoxes = function () {
        // Clear existing boxes
        wallBoxes = [];
        woodBoxes = [];

        // Initialize new boxes based on current mapData
        for (let y = 0; y < MAP_HEIGHT; y++) {
            for (let x = 0; x < MAP_WIDTH; x++) {
                if (mapData[y][x] === WALL) {
                    wallBoxes.push({
                        x: x,
                        y: y,
                        box: BoundingBox(ctx, y * tileSize, x * tileSize,
                            (y + 1) * tileSize, (x + 1) * tileSize)
                    });
                } else if (mapData[y][x] === WOOD) {
                    woodBoxes.push({
                        x: x,
                        y: y,
                        box: BoundingBox(ctx, y * tileSize, x * tileSize,
                            (y + 1) * tileSize, (x + 1) * tileSize)
                    });
                }
            }
        }
    };

    // Modify the draw function to handle items correctly
    const draw = function () {
        // Draw map tiles
        for (let y = 0; y < MAP_HEIGHT; y++) {
            for (let x = 0; x < MAP_WIDTH; x++) {
                const tile = mapData[y][x];
                const xPos = x * tileSize;
                const yPos = y * tileSize;

                // Draw floor first
                ctx.drawImage(floorImage, xPos, yPos);

                // Draw wall or wood
                if (tile === WALL) {
                    ctx.drawImage(wallImage, xPos, yPos);
                } else if (tile === WOOD) {
                    ctx.drawImage(
                        woodImage,
                        0, 0, 33, 33,
                        xPos, yPos, tileSize, tileSize
                    );
                }
            }
        }

        // Draw items
        // Draw visible items
        for (const [key, item] of items) {
            if (!key.startsWith('hidden_')) {
                const itemImage = item.type === BOMB_ITEM ? bombItemImage : speedItemImage;
                ctx.drawImage(
                    itemImage,
                    item.x * tileSize,
                    item.y * tileSize,
                    tileSize,
                    tileSize
                );
            }
        }
    };


    const fullReset = function () {
        mapData = JSON.parse(JSON.stringify(originalMapData));
        items.clear();
        initializeMapItems();
        initializeBoxes();
        console.log("Map fully reset with new items!");
    };


    const initializeMapItems = function () {
        items.clear();

        // Create a serializable items object
        const itemsData = {};

        for (let y = 0; y < MAP_HEIGHT; y++) {
            for (let x = 0; x < MAP_WIDTH; x++) {
                if (mapData[y][x] === WOOD) {
                    const itemType = Math.random() < 0.5 ? BOMB_ITEM : SPEED_ITEM;
                    const key = `hidden_${x},${y}`;
                    const item = {
                        type: itemType,
                        x: x,
                        y: y,
                        hidden: true
                    };
                    items.set(key, item);
                    itemsData[key] = item;
                }
            }
        }

        // Emit the initial items state
        if (socket) {
            socket.emit('initializeItems', itemsData);
        }
    };

    // const placeRandomItem = function (x, y) {
    //     const chance =  1; // 30% chance to spawn an item
    //     if (Math.random() < chance) {
    //         const itemType = Math.random() < 0.5 ? BOMB_ITEM : SPEED_ITEM;
    //         items.set(`${x},${y}`, {
    //             type: itemType,
    //             x: x,
    //             y: y
    //         });
    //     }
    // };

    // // Function to place initial items
    // const placeInitialItems = function () {
    //     // Clear any existing items
    //     items.clear();

    //     // Place fixed items at spawn points
    //     items.set("1,2", {
    //         type: SPEED_ITEM,
    //         x: 1,
    //         y: 2
    //     });

    //     items.set("13,2", {
    //         type: SPEED_ITEM,
    //         x: 13,
    //         y: 2
    //     });
    // };

    // // Initialize initial items
    // placeInitialItems();

    const checkCollision = function (tileX, tileY) {
        if (tileX < 0 || tileX >= MAP_WIDTH || tileY < 0 || tileY >= MAP_HEIGHT) {
            return true;
        }
        const tileType = mapData[tileY][tileX];
        return tileType === WALL || tileType === WOOD;
    };

    const isDestructible = function (tileX, tileY) {
        if (tileX >= 0 && tileX < MAP_WIDTH && tileY >= 0 && tileY < MAP_HEIGHT) {
            return mapData[tileY][tileX] === WOOD;
        }
        return false;
    };

    const checkAndCollectItem = function (playerX, playerY) {
        const verticalOffset = 6;
        const playerAdjustedY = playerY + verticalOffset;

        for (const [key, item] of items.entries()) {
            if (key.startsWith('hidden_')) continue;

            const itemCenterX = (item.x * tileSize) + (tileSize / 2);
            const itemCenterY = (item.y * tileSize) + (tileSize / 2);

            const horizontalDistance = Math.abs(playerX - itemCenterX);
            const verticalDistance = Math.abs(playerAdjustedY - itemCenterY);

            const horizontalThreshold = tileSize * 0.45;
            const verticalThreshold = tileSize * 0.45;

            if (horizontalDistance < horizontalThreshold &&
                verticalDistance < verticalThreshold) {
                const collectedItem = item.type;

                // Remove the item locally
                items.delete(key);

                // Emit item collected event
                if (_socket) {
                    _socket.emit('itemCollected', {
                        key: key,
                        x: item.x,
                        y: item.y,
                        type: item.type
                    });
                }

                console.log(`Item collected: ${key}`); // Debug log
                return collectedItem;
            }
        }
        return null;
    };

    // Add a method to handle remote item collection
    const removeItem = function (key) {
        if (items.has(key)) {
            items.delete(key);
            console.log(`Item removed: ${key}`); // Debug log
        }
    };

    const syncItemsFromData = function (itemsData) {
        // For new items, add them to the map
        for (const [key, value] of Object.entries(itemsData)) {
            items.set(key, value);
        }
        console.log('Items synced:', items); // Debug log
    };


  

    const destroyBlock = function (tileX, tileY) {
        if (isDestructible(tileX, tileY)) {
            mapData[tileY][tileX] = EMPTY;
            const index = woodBoxes.findIndex(box => box.x === tileX && box.y === tileY);
            if (index !== -1) {
                woodBoxes.splice(index, 1);
    
                // Emit wood destruction event
                if (socket) {
                    socket.emit('woodDestroyed', {
                        x: tileX,
                        y: tileY
                    });
                }
    
                const hiddenKey = `hidden_${tileX},${tileY}`;
                const hiddenItem = items.get(hiddenKey);
                if (hiddenItem) {
                    items.delete(hiddenKey);
                    const visibleKey = `${tileX},${tileY}`;
                    items.set(visibleKey, {
                        type: hiddenItem.type,
                        x: tileX,
                        y: tileY
                    });
    
                    // Emit item revealed
                    if (socket) {
                        socket.emit('itemDestroyed', {
                            hiddenKey,
                            visibleKey,
                            item: hiddenItem
                        });
                    }
                }
                return true;
            }
        }
        return false;
    };

    const syncWoodDestruction = function (tileX, tileY) {
        if (isDestructible(tileX, tileY)) {
            mapData[tileY][tileX] = EMPTY;
            const index = woodBoxes.findIndex(box => box.x === tileX && box.y === tileY);
            if (index !== -1) {
                woodBoxes.splice(index, 1);
            }
        }
    };

    const getTileCoords = function (x, y) {
        return {
            tileX: Math.floor(x / tileSize),
            tileY: Math.floor(y / tileSize)
        };
    };

    const isReady = function () {
        return new Promise((resolve) => {
            Promise.all([
                new Promise(resolve => wallImage.onload = resolve),
                new Promise(resolve => floorImage.onload = resolve),
                new Promise(resolve => woodImage.onload = resolve),
                new Promise(resolve => bombItemImage.onload = resolve),
                new Promise(resolve => speedItemImage.onload = resolve)
            ]).then(() => resolve(true));
        });
    };

    // New reset method for restarting the game

    const reset = function () {
        mapData = JSON.parse(JSON.stringify(originalMapData));
        items.clear();
        initializeMapItems();
        initializeBoxes();
    };
    initializeBoxes();
    initializeMapItems();  // Make sure this is called at initialization

    return {
        draw,
        checkCollision,
        getTileCoords,
        isReady,
        destroyBlock,
        isDestructible,
        checkAndCollectItem,
        reset,
        fullReset,
        syncItemsFromData,
        removeItem,
        syncWoodDestruction,
        tileSize,
        width: MAP_WIDTH * tileSize,
        height: MAP_HEIGHT * tileSize,
        EMPTY,
        WALL,
        WOOD,
        BOMB_ITEM,
        SPEED_ITEM
    };
};