const Player = function (ctx, x, y, gameArea, map, spriteSheet, isPlayer2 = false, socket = null, playerNumber = null) {
    // Sprite sequences for both players
    const player1Sequences = {
        idleRight: { x: 0, y: 32, width: 32, height: 32, count: 3, timing: 2000, loop: false },
        idleDown: { x: 0, y: 64, width: 32, height: 32, count: 1, timing: 2000, loop: false },
        idleLeft: { x: 0, y: 96, width: 32, height: 32, count: 3, timing: 2000, loop: false },
        idleUp: { x: 0, y: 0, width: 32, height: 32, count: 3, timing: 2000, loop: false },

        moveRight: { x: 0, y: 32, width: 32, height: 32, count: 7, timing: 50, loop: true },
        moveDown: { x: 0, y: 64, width: 32, height: 32, count: 7, timing: 50, loop: true },
        moveLeft: { x: 0, y: 96, width: 32, height: 32, count: 7, timing: 50, loop: true },
        moveUp: { x: 0, y: 0, width: 32, height: 32, count: 7, timing: 50, loop: true }
    };

    const player2Sequences = {
        idleLeft: { x: 0, y: 25, width: 24, height: 25, count: 3, timing: 2000, loop: false },
        idleUp: { x: 0, y: 50, width: 24, height: 25, count: 1, timing: 2000, loop: false },
        idleRight: { x: 0, y: 75, width: 24, height: 25, count: 3, timing: 2000, loop: false },
        idleDown: { x: 0, y: 0, width: 24, height: 25, count: 3, timing: 2000, loop: false },

        moveLeft: { x: 0, y: 125, width: 24, height: 25, count: 10, timing: 50, loop: true },
        moveUp: { x: 0, y: 150, width: 24, height: 25, count: 10, timing: 50, loop: true },
        moveRight: { x: 0, y: 175, width: 24, height: 25, count: 10, timing: 50, loop: true },
        moveDown: { x: 0, y: 100, width: 24, height: 25, count: 10, timing: 50, loop: true }
    };

    const sequences = isPlayer2 ? player2Sequences : player1Sequences;
    const spriteScale = isPlayer2 ? 18 / 32 : 18 / 32;

    // Store socket and player number
    const _socket = socket;
    let playerNumberRef = playerNumber;

    // Create sprite
    const sprite = Sprite(ctx, x, y);
    sprite.setSequence(sequences.idleDown)
        .setScale(spriteScale)
        .setShadowScale({ x: 0.4, y: 0.12 })
        .useSheet(spriteSheet);

    // State variables
    let direction = 0;
    const NORMAL_SPEED = 20;
    const FAST_SPEED = 40;
    const SPEED_BUFF_DURATION = 10000; // 10 seconds in milliseconds
    let speed = NORMAL_SPEED;
    let speedBuffEndTime = 0;
    let networkPosition = { x, y };
    let isLocalPlayer = false;
    let lastUpdateTime = Date.now();
    const interpolationDelay = 100; // ms

    // Network sync methods
    const setAsLocalPlayer = function (local) {
        isLocalPlayer = local;
    };

    let lastValidDirection = 4; // Default facing down

    const updateNetworkPosition = function (newX, newY, dir) {
        networkPosition = { x: newX, y: newY };
        lastUpdateTime = Date.now();

        if (dir !== undefined && !isLocalPlayer) {
            // Update lastValidDirection when moving
            if (dir > 0) {
                lastValidDirection = dir;
            }

            // Only update animation if direction has changed
            if (direction !== dir) {
                direction = dir;

                if (dir > 0) { // Moving (dir 1-4)
                    switch (dir) {
                        case 1: sprite.setSequence(sequences.moveLeft); break;
                        case 2: sprite.setSequence(sequences.moveUp); break;
                        case 3: sprite.setSequence(sequences.moveRight); break;
                        case 4: sprite.setSequence(sequences.moveDown); break;
                    }
                } else { // Stopped (dir 0)
                    // Use lastValidDirection for idle animation
                    switch (lastValidDirection) {
                        case 1: sprite.setSequence(sequences.idleLeft); break;
                        case 2: sprite.setSequence(sequences.idleUp); break;
                        case 3: sprite.setSequence(sequences.idleRight); break;
                        case 4: sprite.setSequence(sequences.idleDown); break;
                    }
                }
            }
        }
    };

    const getNetworkState = function () {
        return {
            x: sprite.getXY().x,
            y: sprite.getXY().y,
            direction: direction
        };
    };

    // Movement methods
    const move = function (dir) {
        if (!isLocalPlayer) return;

        if (dir >= 1 && dir <= 4 && dir != direction) {
            switch (dir) {
                case 1: sprite.setSequence(sequences.moveLeft); break;
                case 2: sprite.setSequence(sequences.moveUp); break;
                case 3: sprite.setSequence(sequences.moveRight); break;
                case 4: sprite.setSequence(sequences.moveDown); break;
            }
            direction = dir;
        }
    };

    const stop = function (dir) {
        if (!isLocalPlayer) return;

        if (direction == dir) {
            // Update lastValidDirection before stopping
            lastValidDirection = dir;

            switch (dir) {
                case 1: sprite.setSequence(sequences.idleLeft); break;
                case 2: sprite.setSequence(sequences.idleUp); break;
                case 3: sprite.setSequence(sequences.idleRight); break;
                case 4: sprite.setSequence(sequences.idleDown); break;
            }
            direction = 0;
        }
    };

    const checkWallCollision = function (newX, newY, currentX, currentY) {
        const tileSize = 16;
        const hitboxWidth = 6;
        const hitboxHeight = 8;
        const verticalOffset = 6;

        // Bomb collision check
        for (const bomb of gameArea.getBombs()) {
            if (bomb.checkCollision(newX, newY)) {
                if (!bomb.checkCollision(currentX, currentY)) {
                    return true;
                }

                switch (direction) {
                    case 1: if (currentX < bomb.x) return true; break;
                    case 2: if (currentY < bomb.y) return true; break;
                    case 3: if (currentX > bomb.x) return true; break;
                    case 4: if (currentY > bomb.y) return true; break;
                }
            }
        }

        // Wall collision check points
        let checkPoints;
        switch (direction) {
            case 2: // Up
                checkPoints = [
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 2 },
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 2 }
                ];
                break;
            case 4: // Down
                checkPoints = [
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset },
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset }
                ];
                break;
            case 1: // Left
                checkPoints = [
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 2 },
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset }
                ];
                break;
            case 3: // Right
                checkPoints = [
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 2 },
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset }
                ];
                break;
            default:
                checkPoints = [
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 4 },
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset - hitboxHeight / 4 },
                    { x: newX - hitboxWidth / 2, y: newY + verticalOffset + hitboxHeight / 4 },
                    { x: newX + hitboxWidth / 2, y: newY + verticalOffset + hitboxHeight / 4 }
                ];
        }

        return checkPoints.some(point => {
            const tileX = Math.floor(point.x / tileSize);
            const tileY = Math.floor(point.y / tileSize);
            return map.checkCollision(tileX, tileY);
        });
    };

    // Update method
    const update = function (time) {
        // Check if speed buff should expire
        if (speedBuffEndTime > 0 && time >= speedBuffEndTime) {
            speed = NORMAL_SPEED;
            speedBuffEndTime = 0;
            // Notify the game that speed buff ended
            if (isLocalPlayer) {
                return { type: 'speedBuffEnded' };
            }
        }
        

        if (isLocalPlayer) {
            if (direction != 0) {
                let { x, y } = sprite.getXY();
                let newX = x;
                let newY = y;

                switch (direction) {
                    case 1: newX = x - speed / 60; break;
                    case 2: newY = y - speed / 60; break;
                    case 3: newX = x + speed / 60; break;
                    case 4: newY = y + speed / 60; break;
                }

                if (gameArea.isPointInBox(newX, newY) && !checkWallCollision(newX, newY, x, y)) {
                    sprite.setXY(newX, newY);
                }
            }
        } else {
            // Remote player interpolation
            const currentTime = Date.now();
            const timeDiff = currentTime - lastUpdateTime;

            if (timeDiff < interpolationDelay) {
                const { x: currentX, y: currentY } = sprite.getXY();
                const factor = timeDiff / interpolationDelay;

                const interpolatedX = currentX + (networkPosition.x - currentX) * factor;
                const interpolatedY = currentY + (networkPosition.y - currentY) * factor;

                sprite.setXY(interpolatedX, interpolatedY);
            } else {
                sprite.setXY(networkPosition.x, networkPosition.y);
            }
        }

        sprite.update(time);
        return null; // Return null if no special event occurred
    };

    // Utility methods
    const plantBomb = function () {
        const pos = sprite.getXY();
        return pos;
    };

    const getPosition = function () {
        return sprite.getXY();
    };

    const speedUp = function () {
        speed = FAST_SPEED;

        // If there's already an active speed buff, extend it by adding 10 seconds
        // instead of just resetting to 10 seconds from now
        if (speedBuffEndTime > 0) {
            speedBuffEndTime += SPEED_BUFF_DURATION; // Add 10 more seconds to existing buff
        } else {
            speedBuffEndTime = performance.now() + SPEED_BUFF_DURATION; // Set new 10 second buff
        }

        console.log(`Speed buff active until: ${new Date(speedBuffEndTime).toISOString()} (${getSpeedBuffTimeRemaining()}s remaining)`);
    };

    const slowDown = function () {
        speed = NORMAL_SPEED;
        speedBuffEndTime = 0;
    };

    const isSpeedBuffActive = function () {
        return speedBuffEndTime > 0;
    };

    // Get remaining buff time in seconds
    const getSpeedBuffTimeRemaining = function () {
        if (speedBuffEndTime > 0) {
            return Math.max(0, Math.ceil((speedBuffEndTime - performance.now()) / 1000));
        }
        return 0;
    };

    const checkExplosionCollision = function (explosionTiles) {
        const pos = sprite.getXY();
        const verticalOffset = 6;
        const hitboxWidth = 6;
        const hitboxHeight = 8;

        // Get player's hitbox coordinates
        const playerBox = {
            left: pos.x - hitboxWidth / 2,
            right: pos.x + hitboxWidth / 2,
            top: pos.y + verticalOffset - hitboxHeight / 2,
            bottom: pos.y + verticalOffset + hitboxHeight / 2
        };

        // Get player's grid position
        const gridX = Math.floor(pos.x / 16);
        const gridY = Math.floor((pos.y + verticalOffset) / 16);

        // Check if player's grid position matches any explosion tile
        return explosionTiles.some(tile =>
            tile.x === gridX && tile.y === gridY
        );
    };

    // Method to set player number
    const setPlayerNumber = function (number) {
        playerNumberRef = number;
    };


    // Public interface
    return {
        move,
        stop,
        speedUp,
        slowDown,
        getBoundingBox: sprite.getBoundingBox,
        getPosition,
        draw: sprite.draw,
        update,
        plantBomb,
        setAsLocalPlayer,
        updateNetworkPosition,
        getNetworkState,
        isSpeedBuffActive,
        getSpeedBuffTimeRemaining,
        checkExplosionCollision,
        setPlayerNumber
    };
};