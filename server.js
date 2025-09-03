const express = require("express");
const http = require('http');
const socketIo = require('socket.io');
const fs = require("fs");
const path = require('path');
const bcrypt = require("bcrypt");
const session = require("express-session");

// Initialize express
const app = express();
const server = http.createServer(app);
const io = socketIo(server);

// Enable debugging
const debug = console.log;

// Track active user sessions and their socket connections
const activeSessions = {};
const userSockets = {}; // Map user IDs to socket IDs

// Configure session middleware
const sessionMiddleware = session({
  secret: 'bomberman-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false, // set to true if using https
    maxAge: 3600000 // 1 hour
  }
});

// Apply session middleware to Express
app.use(sessionMiddleware);

// Share session middleware with Socket.IO
io.use((socket, next) => {
  sessionMiddleware(socket.request, {}, next);
});

// Middleware setup
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Path to users.json file
const USERS_FILE = path.join(__dirname, 'users.json');

// Helper function to read users from JSON file
function readUsers() {
  try {
    if (!fs.existsSync(USERS_FILE)) {
      const initialData = { users: [] };
      fs.writeFileSync(USERS_FILE, JSON.stringify(initialData, null, 2), 'utf8');
      return initialData;
    }
    const data = fs.readFileSync(USERS_FILE, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    debug('Error reading users file:', err);
    // If file is invalid, create an empty users array
    const initialData = { users: [] };
    fs.writeFileSync(USERS_FILE, JSON.stringify(initialData, null, 2), 'utf8');
    return initialData;
  }
}

// Helper function to write users to JSON file
function writeUsers(userData) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(userData, null, 2), 'utf8');
}

// Authentication routes
app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;

  // Basic validation
  if (!username || !email || !password) {
    return res.status(400).json({ success: false, message: 'All fields are required' });
  }

  // Email format validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ success: false, message: 'Invalid email format' });
  }

  // Password strength validation
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 8 characters with letters and numbers'
    });
  }

  try {
    // Read current users
    const userData = readUsers();

    // Check if username or email already exists
    if (userData.users.some(user => user.username === username)) {
      return res.status(400).json({ success: false, message: 'Username already taken' });
    }

    if (userData.users.some(user => user.email === email)) {
      return res.status(400).json({ success: false, message: 'Email already registered' });
    }

    // Hash the password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create new user
    const newUser = {
      id: Date.now().toString(),
      username,
      email,
      password: hashedPassword,
      created: new Date().toISOString()
    };

    // Add to users array
    userData.users.push(newUser);

    // Save to file
    writeUsers(userData);

    return res.status(201).json({ success: true, message: 'Registration successful' });
  } catch (error) {
    debug('Registration error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password, force } = req.body;

  // Basic validation
  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username and password are required' });
  }

  try {
    // Read users
    const userData = readUsers();

    // Find user
    const user = userData.users.find(u => u.username === username);

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    // Compare password
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid username or password' });
    }

    // Check if user is already logged in elsewhere
    if (activeSessions[user.id] && activeSessions[user.id] !== req.sessionID && !force) {
      return res.status(403).json({
        success: false,
        message: 'This account is already logged in on another device or browser'
      });
    }

    // If forcing login, disconnect the existing session
    if (force && activeSessions[user.id] && activeSessions[user.id] !== req.sessionID) {
      // Send force disconnect to the existing socket
      if (userSockets[user.id]) {
        const socketId = userSockets[user.id];
        const socket = io.sockets.sockets.get(socketId);
        if (socket) {
          debug('Forcing disconnect of existing session for user:', user.username);
          socket.emit('forceDisconnect', { message: 'You have been logged out because someone logged in from another device' });
          socket.disconnect(true);
        }
      }
    }

    // Set user in session
    req.session.user = {
      id: user.id,
      username: user.username,
      email: user.email
    };

    // Register this session as the active one for this user
    activeSessions[user.id] = req.sessionID;

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      user: { username: user.username }
    });
  } catch (error) {
    debug('Login error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

app.get('/api/checkauth', (req, res) => {
  if (req.session.user) {
    // Verify this is still the active session for this user
    if (activeSessions[req.session.user.id] === req.sessionID) {
      return res.status(200).json({
        authenticated: true,
        user: { username: req.session.user.username }
      });
    } else {
      // This is no longer the active session
      req.session.destroy();
      return res.status(401).json({
        authenticated: false,
        message: 'Your session is no longer active. You may have logged in elsewhere.'
      });
    }
  } else {
    return res.status(401).json({ authenticated: false });
  }
});

app.post('/api/logout', (req, res) => {
  if (req.session.user) {
    const userId = req.session.user.id;
    // Remove from active sessions
    if (activeSessions[userId] === req.sessionID) {
      delete activeSessions[userId];
    }
  }

  req.session.destroy(err => {
    if (err) {
      return res.status(500).json({ success: false, message: 'Logout failed' });
    }
    return res.status(200).json({ success: true, message: 'Logged out successfully' });
  });
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/game.html', (req, res) => {
  if (req.session.user) {
    // Verify this is still the active session for this user
    if (activeSessions[req.session.user.id] === req.sessionID) {
      res.sendFile(path.join(__dirname, 'public', 'game.html'));
    } else {
      // This is no longer the active session
      req.session.destroy();
      res.redirect('/?error=session_expired');
    }
  } else {
    res.redirect('/');
  }
});

app.get('/game', (req, res) => {
  if (req.session.user) {
    // Verify this is still the active session for this user
    if (activeSessions[req.session.user.id] === req.sessionID) {
      res.sendFile(path.join(__dirname, 'public', 'game.html'));
    } else {
      // This is no longer the active session
      req.session.destroy();
      res.redirect('/?error=session_expired');
    }
  } else {
    res.redirect('/');
  }
});

// Game state
let players = {};
let readyPlayers = 0;
let gameStarted = false;
let countdown = 3;
let countdownInterval;
let gameStartTime = 0; // Track when the game starts

// NEW: Game statistics tracking
const gameStatistics = {
  players: {}
};

let gameState = {
  items: new Map(),
  woodBlocks: []
};

// Debug helper function
function logGameState() {
  debug('Current Game State:');
  debug('Players:', players);
  debug('Ready Players:', readyPlayers);
  debug('Game Started:', gameStarted);
  debug('Countdown:', countdown);
  debug('Game Start Time:', gameStartTime);
}

// Helper function to find username by player number
function findUsernameByPlayerNumber(playerNum) {
  for (const socketId in players) {
    if (players[socketId].number === playerNum) {
      return players[socketId].username;
    }
  }
  return `Player ${playerNum}`;
}

// Socket.IO connection handling
io.on('connection', (socket) => {
  debug('New connection:', socket.id);

  // Add a flag to track if we've handled player assignment
  socket.request._handledPlayerAssignment = false;

  // Associate this socket with the user (if authenticated)
  if (socket.request.session && socket.request.session.user) {
    const userId = socket.request.session.user.id;
    const username = socket.request.session.user.username;
    userSockets[userId] = socket.id;
    debug(`User ${username} connected with socket ${socket.id}`);

    // Clean up when socket disconnects
    socket.on('disconnect', () => {
      if (userSockets[userId] === socket.id) {
        delete userSockets[userId];
        debug(`Removed socket association for user ${userId}`);
      }
    });
  }

  // IMPROVED: Better handler for player number requests
  socket.on('requestPlayerNumber', (requestedNumber) => {
    // Only process if this socket hasn't been assigned a player number yet
    if (socket.request._handledPlayerAssignment) {
      debug(`Socket ${socket.id} already has player number assignment, ignoring request`);
      return;
    }

    debug(`Player requested specific number: ${requestedNumber} (socket: ${socket.id})`);

    // Mark this socket as having been handled
    socket.request._handledPlayerAssignment = true;

    // Check if this socket already has a player assignment (shouldn't happen)
    if (players[socket.id]) {
      debug(`Socket ${socket.id} already has player assignment: ${players[socket.id].number}, not reassigning`);
      socket.emit('playerNumber', players[socket.id].number);
      return;
    }

    // Check if the requested number is valid (1 or 2) and not already assigned
    if ((requestedNumber === 1 || requestedNumber === 2) &&
      !Object.values(players).some(p => p.number === requestedNumber)) {

      // Assign the requested number
      players[socket.id] = {
        number: requestedNumber,
        username: socket.request.session?.user?.username || `Player ${requestedNumber}`,
        ready: false
      };

      socket.emit('playerNumber', requestedNumber);
      io.emit('updatePlayers', players);
      debug(`Assigned requested player number: ${requestedNumber} to ${socket.id}`);
      logGameState();
    } else {
      // If requested number is already taken, try to assign the other number
      const otherNumber = requestedNumber === 1 ? 2 : 1;
      if (!Object.values(players).some(p => p.number === otherNumber)) {
        players[socket.id] = {
          number: otherNumber,
          username: socket.request.session?.user?.username || `Player ${otherNumber}`,
          ready: false
        };
        socket.emit('playerNumber', otherNumber);
        io.emit('updatePlayers', players);
        debug(`Requested number ${requestedNumber} was taken, assigned ${otherNumber} instead to ${socket.id}`);
        logGameState();
      } else {
        // Both numbers are taken - assign next available (should be rare)
        let playerNumber = Object.keys(players).length + 1;

        if (playerNumber <= 2) {
          players[socket.id] = {
            number: playerNumber,
            username: socket.request.session?.user?.username || `Player ${playerNumber}`,
            ready: false
          };
          socket.emit('playerNumber', playerNumber);
          io.emit('updatePlayers', players);
          debug(`All requested numbers taken. Assigned fallback number: ${playerNumber} to ${socket.id}`);
          logGameState();
        } else {
          debug('Room full, rejecting connection:', socket.id);
          socket.emit('roomFull');
          socket.disconnect();
          return;
        }
      }
    }
  });

  // Handle username updates from client
  socket.on('updateUsername', (data) => {
    if (players[socket.id]) {
      players[socket.id].username = data.username;
      io.emit('updatePlayers', players);
      debug(`Updated username for player ${data.playerNumber} to ${data.username}`);
    }
  });

  // Handle game statistics
  socket.on('gameStats', (data) => {
    debug('Received game stats:', data);

    // Store statistics for this player
    gameStatistics.players[data.playerNumber] = {
      bombsPlaced: data.statistics.bombsPlaced,
      powerupsCollected: data.statistics.powerupsCollected,
      duration: data.statistics.duration
    };

    // Check if we have stats from all players
    const playerIds = Object.keys(gameStatistics.players);
    if (playerIds.length >= Object.keys(players).length) {
      // Calculate the most accurate game duration (take the max)
      let maxDuration = 0;
      playerIds.forEach(playerId => {
        maxDuration = Math.max(maxDuration, gameStatistics.players[playerId].duration || 0);
      });

      // Now broadcast the synchronized stats to all players
      io.emit('gameStatsSync', {
        players: gameStatistics.players,
        duration: maxDuration,
        winner: data.winner
      });

      debug('Sent synchronized game stats to all players');
    }
  });

  // Add a specific event to reset game statistics after they've been used
  socket.on('statsProcessed', () => {
    // Only clear the game statistics if this player's stats were included
    if (gameStatistics.players[players[socket.id]?.number]) {
      debug('Clearing game statistics after processing');
      gameStatistics.players = {};
    }
  });

  socket.on('playerDied', (data) => {
    // Add winner information to the death notification
    let winnerNum = data.playerNumber === 1 ? 2 : 1;
    let winnerInfo = {
      number: winnerNum,
      username: findUsernameByPlayerNumber(winnerNum)
    };

    // Broadcast death to all clients with winner info
    io.emit('syncPlayerDeath', {
      ...data,
      winner: winnerInfo
    });
  });

  /// In your server code, add this function to check and update ready states
  function updateReadyState() {
    // Count actual ready players
    readyPlayers = Object.values(players).filter(player => player.ready).length;
    debug(`Ready players count updated: ${readyPlayers}`);

    // Broadcast the current state to all clients
    io.emit('updatePlayers', players);

    // Check if game should start or stop countdown
    if (readyPlayers === 2 && !gameStarted) {
      debug('Starting game countdown');
      gameStarted = true;
      countdown = 3;

      if (countdownInterval) {
        clearInterval(countdownInterval);
      }

      countdownInterval = setInterval(() => {
        debug('Countdown:', countdown);
        io.emit('gameStarting', countdown);
        countdown--;
        if (countdown < 0) {
          clearInterval(countdownInterval);
          gameStartTime = Date.now();
          io.emit('gameStarted', { startTime: gameStartTime });
          debug('Game started at:', gameStartTime);
        }
      }, 1000);
    } else if (readyPlayers < 2 && gameStarted) {
      // Cancel countdown if a player unreadies
      debug('Canceling countdown - not enough ready players');
      if (countdownInterval) {
        clearInterval(countdownInterval);
      }
      gameStarted = false;
      io.emit('countdownCanceled');
    }
  }

  // In your server code, add this function to check and update ready states
  function updateReadyState() {
    // Count actual ready players
    readyPlayers = Object.values(players).filter(player => player.ready).length;
    debug(`Ready players count updated: ${readyPlayers}`);

    // Broadcast the current state to all clients
    io.emit('updatePlayers', players);

    // Check if game should start or stop countdown
    if (readyPlayers === 2 && !gameStarted) {
      debug('Starting game countdown');
      gameStarted = true;
      countdown = 3;

      if (countdownInterval) {
        clearInterval(countdownInterval);
      }

      countdownInterval = setInterval(() => {
        debug('Countdown:', countdown);
        io.emit('gameStarting', countdown);
        countdown--;
        if (countdown < 0) {
          clearInterval(countdownInterval);
          gameStartTime = Date.now();
          io.emit('gameStarted', { startTime: gameStartTime });
          debug('Game started at:', gameStartTime);
        }
      }, 1000);
    } else if (readyPlayers < 2 && gameStarted) {
      // Cancel countdown if a player unreadies
      debug('Canceling countdown - not enough ready players');
      if (countdownInterval) {
        clearInterval(countdownInterval);
      }
      gameStarted = false;
      io.emit('countdownCanceled');
    }
  }

  // Modify your playerReady event handler
  socket.on('playerReady', (isReady) => {
    debug('Player ready state change:', { id: socket.id, ready: isReady });

    if (players[socket.id]) {
      players[socket.id].ready = isReady;
      updateReadyState(); // Use the new function
      logGameState();
    }
  });

  // Handle player movement
  socket.on('playerMove', (data) => {
    // debug('Player movement:', { id: socket.id, ...data });
    socket.broadcast.emit('playerMove', data);
  });

  // Handle bomb placement
  socket.on('bombPlaced', (data) => {
    debug('Bomb placed:', { id: socket.id, ...data });
    socket.broadcast.emit('bombPlaced', {
      playerNumber: data.playerNumber,
      x: data.x,
      y: data.y,
      bombId: data.bombId
    });
  });

  // Stats update
  socket.on('statsUpdate', (data) => {
    // Broadcast the stats update to all other clients
    socket.broadcast.emit('syncStats', {
      playerNumber: data.playerNumber,
      maxBombs: data.maxBombs,
      isSpeedUp: data.isSpeedUp
    });
  });

  // Wood destruction
  socket.on('woodDestroyed', (data) => {
    // Broadcast the wood destruction to all other clients
    socket.broadcast.emit('syncWoodDestroyed', data);
  });

  socket.on('itemCollected', (data) => {
    // Broadcast to all other clients that an item was collected
    socket.broadcast.emit('itemCollected', data);
  });

  // Handle game over
  socket.on('gameOver', () => {
    debug('Game over triggered by:', socket.id);
    gameState.items = new Map();

    if (players[socket.id]) {
      // Reset all players' ready status
      Object.values(players).forEach(player => {
        player.ready = false;
      });
      readyPlayers = 0;
      gameStarted = false;
      gameStartTime = 0; // Reset game start time

      if (countdownInterval) {
        clearInterval(countdownInterval);
      }
      // Emit a specific reset event to all clients
      io.emit('resetGame');
      io.emit('updatePlayers', players);
      debug('Game reset');
      logGameState();
    }
  });

  socket.on('initializeItems', (itemsData) => {
    // Store the items data
    gameState.items = itemsData;
    // Broadcast to other players
    socket.broadcast.emit('syncItems', itemsData);
  });

  socket.on('itemDestroyed', (data) => {
    // Broadcast item destruction to other player
    socket.broadcast.emit('syncItemDestroyed', data);
  });

  socket.on('itemCollected', (data) => {
    // Broadcast item collection to other player
    socket.broadcast.emit('syncItemCollected', data);
  });

  socket.on('chatMessage', (data) => {
    const { playerNumber, message } = data;

    // Add username to the message
    const username = players[socket.id]?.username || `Player ${playerNumber}`;

    // Broadcast the message to all players
    io.emit('chatMessage', {
      playerNumber,
      username,
      message
    });

    // Log for debugging
    debug(`Player ${playerNumber} (${username}) says: ${message}`);
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    debug('Player disconnected:', socket.id);

    if (players[socket.id]) {
      if (players[socket.id].ready) {
        readyPlayers--;
        debug('Ready player count decreased due to disconnect:', readyPlayers);
      }
      delete players[socket.id];
      if (countdownInterval) {
        clearInterval(countdownInterval);
      }
      gameStarted = false;
      io.emit('updatePlayers', players);
      debug('Game state updated after disconnect');
      logGameState();
    }
  });

  // Error handling
  socket.on('error', (error) => {
    debug('Socket error:', { id: socket.id, error: error.message });
  });

  // Only assign player number automatically if we haven't already handled this socket
  if (!socket.request._handledPlayerAssignment) {
    // Important: Mark the socket as handled BEFORE any async operations
    socket.request._handledPlayerAssignment = true;

    // Check if this socket already has a player assignment (shouldn't happen)
    if (players[socket.id]) {
      debug(`Socket ${socket.id} already has player assignment: ${players[socket.id].number}, not reassigning`);
      socket.emit('playerNumber', players[socket.id].number);
      return;
    }

    let playerNumber = Object.keys(players).length + 1;
    debug(`Auto-assigning player number: ${playerNumber} to socket ${socket.id}`);

    if (playerNumber <= 2) {
      players[socket.id] = {
        number: playerNumber,
        username: socket.request.session?.user?.username || `Player ${playerNumber}`,
        ready: false
      };
      socket.emit('playerNumber', playerNumber);
      io.emit('updatePlayers', players);
      debug(`Player assigned automatically: ${playerNumber} to ${socket.id}`);
      logGameState();
    } else {
      debug('Room full, rejecting connection:', socket.id);
      socket.emit('roomFull');
      socket.disconnect();
      return;
    }
  }
});

// Clean up expired sessions periodically
setInterval(() => {
  const now = Date.now();
  Object.keys(activeSessions).forEach(userId => {
    // Check if the session has an associated socket
    if (userSockets[userId]) {
      const socketId = userSockets[userId];
      const socket = io.sockets.sockets.get(socketId);
      // If socket doesn't exist anymore, clean up
      if (!socket) {
        delete userSockets[userId];
        debug(`Cleaned up orphaned socket reference for user ${userId}`);
      }
    }
  });
}, 60000); // Run cleanup every minute

// Error handling for the server
server.on('error', (error) => {
  debug('Server error:', error);
});

// Start server
const PORT = process.env.PORT || 8000;
server.listen(PORT, () => {
  debug(`Server started on port: ${PORT}`);
  debug('Initial game state:');
  logGameState();
});

// Handle process termination
process.on('SIGTERM', () => {
  debug('SIGTERM received, shutting down server');
  server.close(() => {
    debug('Server closed');
    process.exit(0);
  });
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  debug('Uncaught Exception:', error);
  process.exit(1);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  debug('Unhandled Rejection at:', promise, 'reason:', reason);
});
