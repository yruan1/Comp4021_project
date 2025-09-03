// Authentication check
(function () {
    // Check URL parameters for forced logout message
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('error') && urlParams.get('error') === 'force_logout') {
        alert('You have been logged out because someone logged in from another device');
        // Clear URL parameter
        window.history.replaceState({}, document.title, '/');
    }

    fetch('/api/checkauth')
        .then(response => {
            if (!response.ok) {
                throw new Error('Not authenticated');
            }
            return response.json();
        })
        .then(data => {
            if (data.authenticated) {
                // User is authenticated, show username
                document.getElementById('username').textContent = data.user.username;
            } else {
                // Not authenticated or session expired, redirect to login
                if (data.message && data.message.includes('session is no longer active')) {
                    alert('Your session has ended because you logged in from another device or browser.');
                }
                window.location.href = '/';
            }
        })
        .catch(error => {
            console.error('Authentication check failed:', error);
            // Redirect to login page
            window.location.href = '/';
        });

    // Periodic session check (every 30 seconds)
    const sessionCheckInterval = setInterval(() => {
        fetch('/api/checkauth')
            .then(response => response.json())
            .then(data => {
                if (!data.authenticated) {
                    if (data.message && data.message.includes('session is no longer active')) {
                        alert('Your session has ended because you logged in from another device or browser.');
                    }
                    window.location.href = '/';
                }
            })
            .catch(() => {
                window.location.href = '/';
            });
    }, 30000);
})();

// Logout functionality
document.getElementById('logoutBtn').addEventListener('click', async () => {
    // Clear saved player number on logout
    localStorage.removeItem('bombermanPlayerNumber');

    try {
        const response = await fetch('/api/logout', {
            method: 'POST'
        });

        if (response.ok) {
            // Redirect to login page after logout
            window.location.href = '/';
        } else {
            console.error('Logout failed');
            // Try to redirect anyway
            window.location.href = '/';
        }
    } catch (error) {
        console.error('Logout error:', error);
        // Try to redirect anyway
        window.location.href = '/';
    }
});

// Initialize Socket.IO and game variables
const socket = io();
let playerNumber = null;
let isReady = false;
let lastUpdateTime = 0;
const UPDATE_INTERVAL = 50; // Send position updates every 50ms
let playerMapping = {}; // Store player information including usernames
let socketInitialized = false; // Flag to prevent double initialization

// Load the previously assigned player number if available
const savedPlayerNumber = localStorage.getItem('bombermanPlayerNumber');
if (savedPlayerNumber) {
    console.log(`Found saved player number: ${savedPlayerNumber}`);
}

// Game statistics tracker - improved for synchronization
let gameStatistics = {
    startTime: 0,
    bombsPlaced: 0,
    powerupsCollected: 0,
    gameEndTime: 0,
    gameStarted: false
};

// Global events handler for statistics tracking
window.gameEvents = {
    bombPlaced: function () {
        gameStatistics.bombsPlaced++;
        console.log(`Bomb placed. Total: ${gameStatistics.bombsPlaced}`);
    },
    powerupCollected: function () {
        gameStatistics.powerupsCollected++;
        console.log(`Powerup collected. Total: ${gameStatistics.powerupsCollected}`);
    }
};

// Make player number available globally for bomb.js
window.playerNumber = null;

// Get username helper function
function findUsernameByPlayerNumber(playerNum) {
    // Look through playerMapping to find the username
    const player = Object.values(playerMapping).find(p => p.number === playerNum);
    return player && player.username ? player.username : `Player ${playerNum}`;
}

// Create confetti effect for winners
function createConfetti() {
    const colors = ['#ff9900', '#ffcc00', '#ff5500', '#ffaa33', '#ffffff'];
    const confettiCount = 150; // Increase number of confetti pieces

    for (let i = 0; i < confettiCount; i++) {
        setTimeout(() => {
            const confetti = document.createElement('div');
            confetti.className = 'confetti';

            // Random sizing and positioning
            const size = Math.random() * 10 + 5;
            confetti.style.left = `${Math.random() * 100}vw`;
            confetti.style.width = `${size}px`;
            confetti.style.height = `${size}px`;

            // Random shape (circle or square)
            confetti.style.borderRadius = Math.random() > 0.5 ? '50%' : '0';

            // Random color
            confetti.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];

            // Random animation duration and delay
            const duration = Math.random() * 3 + 2;
            confetti.style.animationDuration = `${duration}s`;

            document.body.appendChild(confetti);

            // Remove confetti element after animation completes
            setTimeout(() => {
                confetti.remove();
            }, duration * 1000 + 500); // Add buffer time
        }, i * 10); // Stagger confetti creation
    }
}

// Format seconds to MM:SS - Fixed to handle invalid values correctly
function formatTime(seconds) {
    if (typeof seconds !== 'number' || isNaN(seconds) || seconds < 0) {
        console.error("Invalid time value:", seconds);
        return "0:00";
    }

    try {
        const minutes = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    } catch (e) {
        console.error("Error formatting time:", e);
        return "0:00";
    }
}

// Modified player title function without reliance on crates
function determinePlayerTitle(stats, isWinner) {
    // If player won
    if (isWinner) {
        if (stats.bombsPlaced >= 15) return "BOMB MASTER";
        if (stats.powerupsCollected >= 5) return "POWER COLLECTOR";
        return "VICTORY BOMBER";
    }
    // If player lost
    else {
        if (stats.bombsPlaced >= 10) return "SKILLED BOMBER";
        if (stats.powerupsCollected >= 3) return "RESOURCEFUL";
        return "NOVICE";
    }
}

// Listen for force disconnect events
socket.on('forceDisconnect', (data) => {
    // Clear saved player number on force disconnect
    localStorage.removeItem('bombermanPlayerNumber');

    alert(data.message || 'You have been logged out because someone logged in from another device');
    window.location.href = '/?error=force_logout';
});

// DOM Elements
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const waitingRoom = document.getElementById('waitingRoom');
const playerList = document.getElementById('playerList');
const readyButton = document.getElementById('readyButton');
const countdownElement = document.getElementById('countdown');
const roomFullMessage = document.getElementById('roomFullMessage');
const gameOverScreen = document.getElementById('gameOverScreen');
const resultHeader = document.getElementById('resultHeader');
const winnerText = document.getElementById('winnerText');
const nextButton = document.getElementById('nextButton');
const gameInfo = document.getElementById('gameInfo');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const dots = document.querySelectorAll('.dot');

// Game state
let gameOver = false;
let gameRunning = true;
let player1 = null;
let player2 = null;
const map = BombermanMap(ctx, 16, socket);
canvas.width = map.width;
canvas.height = map.height;

const sounds = {
    bomb_explosion: new Audio("sounds/explosion.mp3"),
    put_bomb: new Audio("sounds/put-bomb.wav"),
    player_death: new Audio("sounds/just-died.mp3")
};

// Instruction navigation state
const sections = ["objective", "player1", "powerups", "tips"];
let currentSectionIndex = 0;

// Function to update instruction sections visibility
function updateInstructionSection() {
    // Hide all sections
    document.querySelectorAll('.info-section').forEach(section => {
        section.classList.remove('active');
        section.classList.add('hidden');
    });

    // Show current section
    const currentSection = document.querySelector(`.info-section[data-section="${sections[currentSectionIndex]}"]`);
    currentSection.classList.remove('hidden');
    currentSection.classList.add('active');

    // Update dots
    dots.forEach((dot, index) => {
        if (index === currentSectionIndex) {
            dot.classList.add('active');
        } else {
            dot.classList.remove('active');
        }
    });

    // Update button states
    prevBtn.disabled = currentSectionIndex === 0;
    nextBtn.disabled = currentSectionIndex === sections.length - 1;
}

// Add event listeners for navigation
prevBtn.addEventListener('click', () => {
    if (currentSectionIndex > 0) {
        currentSectionIndex--;
        updateInstructionSection();
    }
});

nextBtn.addEventListener('click', () => {
    if (currentSectionIndex < sections.length - 1) {
        currentSectionIndex++;
        updateInstructionSection();
    }
});

// Allow clicking on dots to navigate
dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
        currentSectionIndex = index;
        updateInstructionSection();
    });
});

const statsElements = {
    p1: {
        bombs: document.getElementById('p1-bombs'),
        speed: document.getElementById('p1-speed')
    },
    p2: {
        bombs: document.getElementById('p2-bombs'),
        speed: document.getElementById('p2-speed')
    }
};

let playerStates = {
    p1: {
        maxBombs: 1,
        activeBombs: [],
        isSpeedUp: false,
        speedMultiplier: 1,
        isAlive: true,
        keys: { left: false, right: false, up: false, down: false, bomb: false }
    },
    p2: {
        maxBombs: 1,
        activeBombs: [],
        isSpeedUp: false,
        speedMultiplier: 1,
        isAlive: true,
        keys: { left: false, right: false, up: false, down: false, bomb: false }
    }
};

const gameArea = {
    isPointInBox: (x, y) => x >= 0 && x < map.width && y >= 0 && y < map.height,
    getBombs: () => [...playerStates.p1.activeBombs, ...playerStates.p2.activeBombs]
};


// UI Event handlers
readyButton.addEventListener('click', () => {
    if (!playerNumber) {
        console.warn('Player number not assigned yet');
        return;
    }

    isReady = !isReady;
    socket.emit('playerReady', isReady);
    console.log(`Sent ready state: ${isReady}`);
});

// IMPROVED: Updated Next button handler to restart the game
nextButton.addEventListener('click', () => {
    // Hide game over screen and show waiting room
    gameOverScreen.style.display = 'none';
    waitingRoom.style.display = 'flex';

    // Reset ready button state
    readyButton.classList.remove('clicked');
    readyButton.textContent = 'Ready';
    isReady = false;

    // Tell the server the game is over and we want to reset
    socket.emit('gameOver');

    // Reset the local game state
    resetGame();
});

// Socket handler for reset
socket.on('resetGame', () => {
    resetGame();
});

socket.on('syncItemDestroyed', (data) => {
    console.log('Received syncItemDestroyed event:', data); // Debug log
    if (map) {
        const { hiddenKey, visibleKey, item } = data;
        map.removeItem(hiddenKey);
        // Use a method to add the visible item
        map.syncItemsFromData({ [visibleKey]: item });
    }
});

socket.on('syncItemCollected', (data) => {
    const { key } = data;
    map.items.delete(key);
});

socket.on('syncItems', (itemsData) => {
    console.log('Received syncItems event:', itemsData); // Debug log
    if (map) {
        map.syncItemsFromData(itemsData);
    }
});


// Key mappings and input handling
const keyMappings = {
    p1: {
        'a': 'left',
        'w': 'up',
        'd': 'right',
        's': 'down',
        'shift': 'bomb'
    },
    p2: {
        'a': 'left',
        'w': 'up',
        'd': 'right',
        's': 'down',
        'shift': 'bomb'
    }
};

// Update speed buff display
function updateSpeedBuffDisplay() {
    if (player1) {
        const p1TimeLeft = player1.getSpeedBuffTimeRemaining();
        if (p1TimeLeft > 0) {
            statsElements.p1.speed.textContent = `Fast (${p1TimeLeft}s)`;
        } else {
            statsElements.p1.speed.textContent = 'Normal';
        }
    }

    if (player2) {
        const p2TimeLeft = player2.getSpeedBuffTimeRemaining();
        if (p2TimeLeft > 0) {
            statsElements.p2.speed.textContent = `Fast (${p2TimeLeft}s)`;
        } else {
            statsElements.p2.speed.textContent = 'Normal';
        }
    }
}

document.addEventListener('keydown', function (event) {
    // Game normal control logic
    const key = event.key.toLowerCase();
    const playerKey = playerNumber === 1 ? 'p1' : 'p2';

    // Handle cheat keys (only valid when game is running and not over)
    if (gameRunning && !gameOver && event.ctrlKey) {
        // Ctrl+B: Increase bomb count
        if (key === 'b') {
            event.preventDefault();

            if (playerNumber) {
                const playerState = playerNumber === 1 ? playerStates.p1 : playerStates.p2;
                playerState.maxBombs++;

                // Update UI
                updateStatsDisplay();

                // Send update to server
                socket.emit('statsUpdate', {
                    playerNumber: playerNumber,
                    maxBombs: playerState.maxBombs,
                    isSpeedUp: playerState.isSpeedUp
                });

                console.log('Bomb count increased to:', playerState.maxBombs);
            }
            return;
        }

        // Ctrl+S: Speed boost for 10 seconds
        if (key === 's') {
            event.preventDefault();

            if (playerNumber) {
                const playerState = playerNumber === 1 ? playerStates.p1 : playerStates.p2;
                const localPlayer = playerNumber === 1 ? player1 : player2;

                if (localPlayer) {
                    // Check if a speed buff is already active
                    if (!playerState.isSpeedUp) {
                        playerState.isSpeedUp = true;
                        localPlayer.speedUp();

                        // Update UI
                        updateStatsDisplay();

                        // Send update to server
                        socket.emit('statsUpdate', {
                            playerNumber: playerNumber,
                            maxBombs: playerState.maxBombs,
                            isSpeedUp: true
                        });

                        console.log('Speed boosted');
                    } else {
                        // If speed is already active, just extend the duration
                        localPlayer.speedUp();
                        console.log('Speed boost extended');
                    }

                    // The Player object will handle the buff duration automatically
                }
            }
            return;
        }
    }

    // Normal game control logic - ONLY PROCESS IF GAME IS RUNNING
    if (waitingRoom.style.display === 'none' && gameRunning && !gameOver && key in keyMappings[playerKey]) {
        event.preventDefault();
        const action = keyMappings[playerKey][key];
        const player = playerNumber === 1 ? player1 : player2;
        const playerState = playerNumber === 1 ? playerStates.p1 : playerStates.p2;

        if (action === 'bomb') {
            if (playerState.activeBombs.length < playerState.maxBombs) {
                // Track bomb placement for statistics
                window.gameEvents.bombPlaced();

                // Play the bomb placement sound ONLY IF GAME IS RUNNING
                sounds.put_bomb.currentTime = 0; // Reset the sound to start
                sounds.put_bomb.play().catch(e => console.error("Error playing sound:", e));

                const pos = player.plantBomb();
                const newBomb = Bomb(ctx, pos.x, pos.y, map, socket, playerNumber);
                newBomb.plant(pos.x, pos.y);
                playerState.activeBombs.push(newBomb);

                socket.emit('bombPlaced', { playerNumber, x: pos.x, y: pos.y });
            }
        } else {
            playerState.keys[action] = true;
            const direction = action === 'left' ? 1 : action === 'up' ? 2 : action === 'right' ? 3 : 4;
            player.move(direction);
        }
    }
});

document.addEventListener('keyup', function (event) {
    const key = event.key.toLowerCase();
    const playerKey = playerNumber === 1 ? 'p1' : 'p2';

    if (key in keyMappings[playerKey]) {
        event.preventDefault();
        const action = keyMappings[playerKey][key];
        const player = playerNumber === 1 ? player1 : player2;
        const playerState = playerNumber === 1 ? playerStates.p1 : playerStates.p2;

        if (action !== 'bomb') {
            playerState.keys[action] = false;
            const direction = action === 'left' ? 1 : action === 'up' ? 2 : action === 'right' ? 3 : action === 'down' ? 4 : 0;

            // Update player position to server
            if (player) {
                player.stop(direction);

                // Manually send stop message
                const pos = player.getPosition();
                socket.emit('playerMove', {
                    playerNumber: playerNumber,
                    x: pos.x,
                    y: pos.y,
                    direction: 0,
                    facingDirection: direction
                });
            }
        }
    }
});

function updatePlayerList(players) {
    playerList.innerHTML = '';
    playerMapping = players;

    if (Object.keys(players).length === 0) {
        const playerItem = document.createElement('div');
        playerItem.className = 'player-item';
        playerItem.textContent = 'Waiting for players...';
        playerList.appendChild(playerItem);
        return;
    }

    Object.entries(players).forEach(([id, player]) => {
        const playerItem = document.createElement('div');
        playerItem.className = 'player-item';
        playerItem.dataset.playerNumber = player.number;

        const displayName = player.username || `Player ${player.number}`;

        // Update local ready state if this is the current player
        if (player.number === playerNumber) {
            isReady = player.ready;
            readyButton.classList.toggle('clicked', isReady);
            readyButton.textContent = isReady ? 'Not Ready' : 'Ready';
        }

        playerItem.innerHTML = `
    ${displayName}
    <div class="ready-status ${player.ready ? 'ready' : 'not-ready'}"></div>
`;
        playerList.appendChild(playerItem);
    });
}

function resetGame() {
    gameOver = false;
    gameRunning = true;
    player1 = null;
    player2 = null;
    playerStates = {
        p1: {
            maxBombs: 1,
            activeBombs: [],
            isSpeedUp: false,
            speedMultiplier: 1,
            isAlive: true,
            keys: { left: false, right: false, up: false, down: false, bomb: false }
        },
        p2: {
            maxBombs: 1,
            activeBombs: [],
            isSpeedUp: false,
            speedMultiplier: 1,
            isAlive: true,
            keys: { left: false, right: false, up: false, down: false, bomb: false }
        }
    };

    // Reset game statistics
    gameStatistics = {
        startTime: 0,
        bombsPlaced: 0,
        powerupsCollected: 0,
        gameEndTime: 0,
        gameStarted: false
    };
    console.log("Game statistics reset");

    // Emit stats reset
    if (playerNumber) {
        socket.emit('statsUpdate', {
            playerNumber: playerNumber,
            maxBombs: 1,
            isSpeedUp: false
        });
    }

    if (map.fullReset) {
        map.fullReset();
    } else {
        map.reset();
    }

    updateStatsDisplay();
}

// Update your updateStatsDisplay function to ensure it shows correct values
function updateStatsDisplay() {
    statsElements.p1.bombs.textContent = playerStates.p1.maxBombs;
    statsElements.p2.bombs.textContent = playerStates.p2.maxBombs;

    statsElements.p1.speed.textContent = playerStates.p1.isSpeedUp ? 'Fast' : 'Normal';
    statsElements.p2.speed.textContent = playerStates.p2.isSpeedUp ? 'Fast' : 'Normal';
}

function startGame() {
    console.log("Game starting...");

    // Initialize game statistics with the current timestamp - no cratesDestroyed
    const currentTime = Date.now();
    gameStatistics = {
        startTime: currentTime,
        bombsPlaced: 0,
        powerupsCollected: 0,
        gameEndTime: 0,
        gameStarted: true
    };
    console.log(`Game start time set to: ${currentTime} (${new Date(currentTime).toISOString()})`);

    player1 = Player(ctx, map.tileSize * 1.5, map.tileSize * 1.5, gameArea, map, "img/NeoEarlyBomberman.gif", false, socket, 1);
    player2 = Player(ctx, map.width - map.tileSize * 1.5, map.height - map.tileSize * 1.5, gameArea, map, "img/player_sprite.png", true, socket, 2);

    if (playerNumber === 1) {
        player1.setAsLocalPlayer(true);
        player2.setAsLocalPlayer(false);
    } else {
        player1.setAsLocalPlayer(false);
        player2.setAsLocalPlayer(true);
    }

    // Update global playerNumber
    window.playerNumber = playerNumber;

    gameOver = false;
    gameRunning = true;
    lastUpdateTime = 0;
    gameLoop(0);
}

function checkPlayerExplosionCollision(player, bombs) {
    const pos = player.getPosition();
    const verticalOffset = 6;
    const adjustedY = pos.y + verticalOffset;
    const gridX = Math.floor(pos.x / map.tileSize);
    const gridY = Math.floor(adjustedY / map.tileSize);

    for (const bomb of bombs) {
        if (bomb.isExploding()) {
            const explosionTiles = bomb.getExplosionTiles();
            for (const tile of explosionTiles) {
                if (tile.x === gridX && tile.y === gridY) {
                    return true;
                }
            }
        }
    }
    return false;
}

// UPDATED: Improved handleGameOver function with server-side stat synchronization
function handleGameOver(winner) {
    if (gameOver) return; // Prevent double execution

    gameOver = true;
    gameRunning = false;

    // Record game end time
    gameStatistics.gameEndTime = Date.now();

    // Calculate game duration in seconds
    let gameDuration = 0;
    if (gameStatistics.startTime > 0 && gameStatistics.gameStarted) {
        gameDuration = Math.max(0, (gameStatistics.gameEndTime - gameStatistics.startTime) / 1000);
        console.log(`Game stats - Start: ${gameStatistics.startTime}, End: ${gameStatistics.gameEndTime}, Duration: ${gameDuration}s`);
    } else {
        console.warn('Invalid game timing data:', gameStatistics);
    }

    // Format the duration as MM:SS for local reference
    const formattedDuration = formatTime(gameDuration);
    console.log(`Formatted duration: ${formattedDuration}`);

    // Play death sound
    try {
        sounds.player_death.currentTime = 0;
        sounds.player_death.play().catch(e => console.error("Error playing sound:", e));
    } catch (e) {
        console.error("Error with death sound:", e);
    }

    // Ensure all statistics are valid numbers
    const safeStats = {
        bombsPlaced: parseInt(gameStatistics.bombsPlaced) || 0,
        powerupsCollected: parseInt(gameStatistics.powerupsCollected) || 0,
        duration: gameDuration || 0
    };

    // Send statistics to server first and wait for the synchronized response
    socket.emit('gameStats', {
        playerNumber: playerNumber,
        statistics: safeStats,
        winner: winner.number
    });

    console.log('Sent game statistics to server:', safeStats);
    // The actual UI update will happen when the server sends back 'gameStatsSync'
}

// Add event handler for synchronized game statistics
socket.on('gameStatsSync', (data) => {
    console.log('Received synchronized game stats:', data);

    // Get the game duration from the server (most accurate)
    const gameDuration = data.duration;
    const formattedDuration = formatTime(gameDuration);

    // Get username of the current player
    const localPlayerName = document.getElementById('username').textContent ||
        `Player ${playerNumber}`;

    // Get the winner's username
    const winnerNum = data.winner;
    const winnerUsername = findUsernameByPlayerNumber(winnerNum);

    // Determine if local player won
    const isWinner = winnerNum === playerNumber;

    // Show game over screen with the right header
    if (!playerStates.p1.isAlive && !playerStates.p2.isAlive) {
        // It's a draw
        resultHeader.textContent = "DRAW";
        resultHeader.className = "draw";
        winnerText.textContent = "It's a Draw!";
    } else if (isWinner) {
        // Local player won
        resultHeader.textContent = "VICTORY";
        resultHeader.className = "win";
        winnerText.textContent = `${localPlayerName} Wins!`;

        // Add confetti for winners
        createConfetti();
    } else {
        // Local player lost
        resultHeader.textContent = "DEFEAT";
        resultHeader.className = "lose";
        winnerText.textContent = `${winnerUsername} Wins!`;
    }

    // Get this player's stats from the synchronized data
    const playerStats = data.players[playerNumber] || {
        bombsPlaced: 0,
        powerupsCollected: 0
    };

    // Set player title based on stats
    document.getElementById('playerTitle').textContent = determinePlayerTitle(playerStats, isWinner);

    // Update statistics display with synchronized values
    document.getElementById('bombsPlaced').textContent = playerStats.bombsPlaced;
    document.getElementById('powerupsCollected').textContent = playerStats.powerupsCollected;
    document.getElementById('gameDuration').textContent = formattedDuration;

    // Show game over screen
    gameOverScreen.style.display = 'flex';

    // Notify server that we've processed the statistics
    socket.emit('statsProcessed');
});

// Handle synchronized game start time
socket.on('gameStarted', (data) => {
    // Synchronize game start time across clients
    gameStatistics.startTime = data.startTime;
    gameStatistics.gameStarted = true;
    gameStatistics.bombsPlaced = 0;
    gameStatistics.powerupsCollected = 0;
    console.log(`Game start time synchronized: ${gameStatistics.startTime} (${new Date(gameStatistics.startTime).toISOString()})`);
});

function checkPlayerExplosions() {
    const allBombs = [...playerStates.p1.activeBombs, ...playerStates.p2.activeBombs];

    for (const bomb of allBombs) {
        if (bomb.isExploding()) {
            const explosionTiles = bomb.getExplosionTiles();

            // Check Player 1
            if (player1 && playerStates.p1.isAlive && player1.checkExplosionCollision(explosionTiles)) {
                playerStates.p1.isAlive = false;
                // Send player number and the bomb's owner (killer)
                socket.emit('playerDied', {
                    playerNumber: 1,
                    killedBy: bomb.playerNumber
                });

                // Local handling until server response arrives
                const winnerInfo = {
                    number: 2,
                    username: findUsernameByPlayerNumber(2)
                };
                handleGameOver(winnerInfo);
            }

            // Check Player 2
            if (player2 && playerStates.p2.isAlive && player2.checkExplosionCollision(explosionTiles)) {
                playerStates.p2.isAlive = false;
                // Send player number and the bomb's owner (killer)
                socket.emit('playerDied', {
                    playerNumber: 2,
                    killedBy: bomb.playerNumber
                });

                // Local handling until server response arrives
                const winnerInfo = {
                    number: 1,
                    username: findUsernameByPlayerNumber(1)
                };
                handleGameOver(winnerInfo);
            }
        }
    }
}

function gameLoop(time) {
    if (!gameRunning) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    map.draw();
    updateSpeedBuffDisplay();

    // Update and send position if enough time has passed
    if (time - lastUpdateTime > UPDATE_INTERVAL) {
        const localPlayer = playerNumber === 1 ? player1 : player2;
        if (localPlayer) {
            const state = localPlayer.getNetworkState();
            socket.emit('playerMove', {
                playerNumber,
                x: state.x,
                y: state.y,
                direction: state.direction
            });
        }
        lastUpdateTime = time;
    }

    // Update and draw bombs
    for (const playerState of [playerStates.p1, playerStates.p2]) {
        for (let i = playerState.activeBombs.length - 1; i >= 0; i--) {
            if (playerState.activeBombs[i].update(time)) {
                playerState.activeBombs.splice(i, 1);
            } else {
                playerState.activeBombs[i].draw();
            }
        }
    }

    // Check for item collection
    // Check for item collection
    if (!gameOver) {
        const localPlayer = playerNumber === 1 ? player1 : player2;
        if (localPlayer) {
            const pos = localPlayer.getPosition();
            const collectedItem = map.checkAndCollectItem(pos.x, pos.y);
            if (collectedItem) {
                // Track powerup collection
                window.gameEvents.powerupCollected();

                const playerState = playerNumber === 1 ? playerStates.p1 : playerStates.p2;
                if (collectedItem === map.BOMB_ITEM) {
                    playerState.maxBombs++;
                    // Emit stats update
                    socket.emit('statsUpdate', {
                        playerNumber: playerNumber,
                        maxBombs: playerNumber === 1 ? playerStates.p1.maxBombs : playerStates.p2.maxBombs,
                        isSpeedUp: playerNumber === 1 ? playerStates.p1.isSpeedUp : playerStates.p2.isSpeedUp
                    });
                } else if (collectedItem === map.SPEED_ITEM) {
                    playerState.isSpeedUp = true;
                    localPlayer.speedUp(); // This will set the end time in the player object

                    // Emit stats update
                    socket.emit('statsUpdate', {
                        playerNumber: playerNumber,
                        maxBombs: playerState.maxBombs,
                        isSpeedUp: true
                    });

                    // REMOVE this setTimeout - let the Player object handle the timing 
                    /* 
                    setTimeout(() => {
                        playerState.isSpeedUp = false;
                        localPlayer.slowDown();
                        updateStatsDisplay();
                        // Emit stats update when speed buff ends
                        socket.emit('statsUpdate', {
                            playerNumber: playerNumber,
                            maxBombs: playerState.maxBombs,
                            isSpeedUp: false
                        });
                    }, 10000); // 10 seconds
                    */
                }
                updateStatsDisplay();
            }
        }
    }

    // Update and draw players
    // Update and draw players
    if (player1 && playerStates.p1.isAlive) {
        const result = player1.update(time);
        if (result && result.type === 'speedBuffEnded' && playerNumber === 1) {
            playerStates.p1.isSpeedUp = false;
            updateStatsDisplay();
            // Emit stats update when speed buff ends
            socket.emit('statsUpdate', {
                playerNumber: 1,
                maxBombs: playerStates.p1.maxBombs,
                isSpeedUp: false
            });
        }
        player1.draw();
    }

    if (player2 && playerStates.p2.isAlive) {
        const result = player2.update(time);
        if (result && result.type === 'speedBuffEnded' && playerNumber === 2) {
            playerStates.p2.isSpeedUp = false;
            updateStatsDisplay();
            // Emit stats update when speed buff ends
            socket.emit('statsUpdate', {
                playerNumber: 2,
                maxBombs: playerStates.p2.maxBombs,
                isSpeedUp: false
            });
        }
        player2.draw();
    }

    checkPlayerExplosions();

    requestAnimationFrame(gameLoop);
}

// IMPROVED: Socket connection handler with better player persistence
socket.on('connect', () => {
    console.log('Connected to server');

    if (socketInitialized) return;
    socketInitialized = true;

    // If we have a saved player number, request it explicitly
    if (savedPlayerNumber) {
        console.log(`Requesting saved player number: ${savedPlayerNumber}`);
        socket.emit('requestPlayerNumber', parseInt(savedPlayerNumber));
    }
});

socket.on('playerNumber', (number) => {
    // Check if we already have a player number and it's different
    if (playerNumber !== null && playerNumber !== number) {
        console.log(`WARNING: Player number changed from ${playerNumber} to ${number}`);
    }

    // Set the player number
    playerNumber = number;
    window.playerNumber = number; // Make it available globally
    console.log(`You are player ${playerNumber} (socket ID: ${socket.id})`);

    // Update our own username in the player display
    const currentUsername = document.getElementById('username').textContent;
    if (currentUsername) {
        // Send our username to the server
        socket.emit('updateUsername', {
            playerNumber: number,
            username: currentUsername
        });
    }
});

socket.on('syncPlayerDeath', (data) => {
    // Check if a winner was specified in the data
    const winnerInfo = data.winner || {
        number: data.playerNumber === 1 ? 2 : 1,
        username: findUsernameByPlayerNumber(data.playerNumber === 1 ? 2 : 1)
    };

    if (data.playerNumber === 1) {
        playerStates.p1.isAlive = false;
        handleGameOver(winnerInfo);
    } else if (data.playerNumber === 2) {
        playerStates.p2.isAlive = false;
        handleGameOver(winnerInfo);
    }
});

socket.on('bombExploded', (data) => {
    const playerState = data.playerNumber === 1 ? playerStates.p1 : playerStates.p2;
    if (playerState) {
        // Remove the exploded bomb
        const bombIndex = playerState.activeBombs.findIndex(bomb =>
            bomb.x === data.x && bomb.y === data.y
        );
        if (bombIndex !== -1) {
            playerState.activeBombs.splice(bombIndex, 1);
        }
    }
});


// Chat functionality
const chatMessages = document.getElementById('chatMessages');
const messageInput = document.getElementById('messageInput');
const sendMessage = document.getElementById('sendMessage');

// Function to add a message to the chat
function addChatMessage(username, message) {
    const messageElement = document.createElement('div');
    messageElement.className = 'chat-message';
    messageElement.innerHTML = `<span class="chat-username">${username}:</span> ${message}`;
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Send message handler
function sendChatMessage() {
    const message = messageInput.value.trim();
    if (message) {
        // Get the current username
        const username = document.getElementById('username').textContent;

        // Emit the message to server
        socket.emit('chatMessage', {
            playerNumber: playerNumber,
            message: message
        });

        messageInput.value = '';
    }
}

// Event listeners for chat
sendMessage.addEventListener('click', sendChatMessage);
messageInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendChatMessage();
    }
});

// Listen for chat messages from server
socket.on('chatMessage', (data) => {
    addChatMessage(data.username, data.message);
});

// Add system messages function
function addSystemMessage(message) {
    const messageElement = document.createElement('div');
    messageElement.className = 'chat-message';
    messageElement.innerHTML = `<span style="color: #ffcc00">System:</span> ${message}`;
    chatMessages.appendChild(messageElement);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Add system messages for player events
socket.on('playerJoined', (data) => {
    addSystemMessage(`${data.username} joined the game`);
});

socket.on('playerLeft', (data) => {
    addSystemMessage(`${data.username} left the game`);
});

socket.on('gameStarting', (countdown) => {
    if (countdown === 3) {
        addSystemMessage('Game starting...');
    }
});

socket.on('itemCollected', (data) => {
    console.log('Received itemCollected event:', data);
    if (map) {
        map.removeItem(data.key);
    }
});

socket.on('roomFull', () => {
    waitingRoom.style.display = 'none';
    roomFullMessage.style.display = 'block';
});

// Add a countdown canceled handler
socket.on('countdownCanceled', () => {
    countdownElement.textContent = '';
    console.log('Countdown canceled');
});

socket.on('updatePlayers', (players) => {
    playerMapping = players; // Store the complete player information
    updatePlayerList(players);
});

socket.on('gameStarting', (countdown) => {
    countdownElement.textContent = countdown;
    if (countdown === 0) {
        waitingRoom.style.display = 'none';
        startGame();
    }
});

socket.on('syncWoodDestroyed', (data) => {
    if (map) {
        map.syncWoodDestruction(data.x, data.y);
        // Removed crate destruction tracking
    }
});

socket.on('playerMove', (data) => {
    if (data.playerNumber === 1 && player1 && playerNumber !== 1) {
        player1.updateNetworkPosition(data.x, data.y, data.direction);
    } else if (data.playerNumber === 2 && player2 && playerNumber !== 2) {
        player2.updateNetworkPosition(data.x, data.y, data.direction);
    }
});

socket.on('bombPlaced', (data) => {
    const playerState = data.playerNumber === 1 ? playerStates.p1 : playerStates.p2;
    if (playerState && playerNumber !== data.playerNumber) {
        const newBomb = Bomb(ctx, data.x, data.y, map, socket, data.playerNumber);
        newBomb.plant(data.x, data.y);
        playerState.activeBombs.push(newBomb);
    }
});

socket.on('syncStats', (data) => {
    const playerState = data.playerNumber === 1 ? playerStates.p1 : playerStates.p2;
    const player = data.playerNumber === 1 ? player1 : player2;

    if (playerState) {
        playerState.maxBombs = data.maxBombs;
        playerState.isSpeedUp = data.isSpeedUp;

        if (player) {
            if (data.isSpeedUp) {
                player.speedUp();
            } else {
                player.slowDown();
            }
        }

        updateStatsDisplay();
    }
});

// Initialize game
Promise.all([
    map.isReady(),
    new Promise(resolve => {
        const img1 = new Image();
        img1.onload = resolve;
        img1.src = 'NeoEarlyBomberman.gif';
    }),
    new Promise(resolve => {
        const img2 = new Image();
        img2.onload = resolve;
        img2.src = 'img/player_sprite.png';
    })
]).then(() => {
    updateStatsDisplay();
    updateInstructionSection();
});