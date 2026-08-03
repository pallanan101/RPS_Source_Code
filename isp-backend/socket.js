const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

let io;
const onlineUsers = new Map(); // socket.id -> userInfo
const clientHeartbeats = new Map(); // socket.id -> last timestamp

const init = (server) => {
    io = new Server(server, {
        cors: {
            origin: "*", // Adjust this to your frontend URL in production
            methods: ["GET", "POST"]
        }
    });

    // Authentication Middleware
    io.use((socket, next) => {
        const token = socket.handshake.auth.token;
        if (!token) return next(new Error('Authentication error'));
        
        jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
            if (err) return next(new Error('Authentication error'));
            socket.user = decoded.user || decoded; // Handle nested or flat payload
            next();
        });
    });

    io.on('connection', (socket) => {
        const user = socket.user;
        
        // Add to online list
        // We map socket.id to user info to handle multiple tabs/devices for same user
        onlineUsers.set(socket.id, {
            id: user.id,
            name: user.name || user.username,
            role: user.role,
            username: user.username
        });

        // Mark initial connection time
        clientHeartbeats.set(socket.id, Date.now());

        // Broadcast updated list
        broadcastOnlineUsers();

        // Listen for heartbeat pulse
        socket.on('app-heartbeat', () => {
            clientHeartbeats.set(socket.id, Date.now());
        });

        // Handle Disconnect
        socket.on('disconnect', () => {
            onlineUsers.delete(socket.id);
            clientHeartbeats.delete(socket.id);
            broadcastOnlineUsers();
        });
    });

    // 🧹 RUN THE GHOST SWEEPER EVERY 2.5 MINUTES
    setInterval(() => {
        const now = Date.now();
        let swept = false;
        for (const [socketId, lastSeen] of clientHeartbeats.entries()) {
            // If we haven't heard from them in 2.5 minutes (150,000ms)...
            if (now - lastSeen > 150000) {
                const ghostSocket = io.sockets.sockets.get(socketId);
                if (ghostSocket) {
                    console.log(`[Sweeper] Terminating unresponsive ghost socket: ${socketId}`);
                    ghostSocket.disconnect(true); // Forcefully drop the connection!
                }
                clientHeartbeats.delete(socketId);
                onlineUsers.delete(socketId);
                swept = true;
            }
        }
        // Update the frontend UI if we removed any ghosts
        if (swept) broadcastOnlineUsers();
    }, 150000);

    return io;
};

const broadcastOnlineUsers = () => {
    if (!io) return;
    // Deduplicate users (in case same user has multiple tabs open)
    const uniqueUsers = Array.from(onlineUsers.values()).reduce((acc, current) => {
        const x = acc.find(item => item.id === current.id);
        if (!x) {
            return acc.concat([current]);
        } else {
            return acc;
        }
    }, []);
    io.emit('online-users', uniqueUsers);
};

const broadcastClientDisconnected = (client) => {
    if (!io) return;
    // Emit a specific event for client disconnections
    io.emit('client-disconnected', client);
};

const broadcastClientConnected = (client) => {
    if (!io) return;
    // Emit a specific event for client connections
    io.emit('client-connected', client);
};

const broadcastRouterEvent = (eventData) => {
    if (!io) return;
    // Emits connected/disconnected generic events
    io.emit('router-event', eventData);
};

const getIO = () => {
    if (!io) {
        throw new Error("Socket.io not initialized!");
    }
    return io;
};

module.exports = { init, getIO, broadcastClientDisconnected, broadcastClientConnected, broadcastRouterEvent };