const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { v4: uuidv4 } = require("uuid");
const path = require("path");
const os = require("os");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ["websocket", "polling"],
  allowEIO3: true,
  maxHttpBufferSize: 1e8,
  pingInterval: 25000,
  pingTimeout: 60000
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "..", "public")));

const rooms = new Map();

function generateRoomCode() {
  const words = [
    "alpha","bravo","charlie","delta","echo","foxtrot","golf","hotel",
    "india","juliet","kilo","lima","metro","nova","oscar","papa",
    "sierra","tango","ultra","victor","whiskey","zulu","atlas","blaze",
    "coral","dusk","ember","frost","glow","haze","iron","jade",
    "karma","lunar","mist","neon","opal","pulse","storm","thunder",
    "vortex","wave","zenith","amber","bolt","crest","dawn","eagle",
    "flame","peak","raven","titan","vale","wild"
  ];
  var w1 = words[Math.floor(Math.random() * words.length)];
  var w2 = words[Math.floor(Math.random() * words.length)];
  var num = Math.floor(Math.random() * 99) + 1;
  return w1 + "-" + w2 + "-" + num;
}

io.on("connection", function(socket) {
  console.log("[+] User connected:", socket.id);

  socket.on("create-room", function(callback) {
    var roomCode = generateRoomCode();
    rooms.set(roomCode, {
      host: socket.id,
      guest: null,
      created: Date.now()
    });
    socket.join(roomCode);
    socket.roomCode = roomCode;
    console.log("[ROOM] Created:", roomCode);
    callback({ success: true, roomCode: roomCode });
  });

  socket.on("join-room", function(roomCode, callback) {
    var room = rooms.get(roomCode);
    if (!room) {
      callback({ success: false, error: "Room not found. Check the code." });
      return;
    }
    if (room.guest) {
      callback({ success: false, error: "Room is full." });
      return;
    }
    room.guest = socket.id;
    socket.join(roomCode);
    socket.roomCode = roomCode;
    console.log("[ROOM] Joined:", roomCode);
    callback({ success: true });
    io.to(room.host).emit("guest-joined");
  });

  socket.on("offer", function(data) {
    var room = rooms.get(socket.roomCode);
    if (room) {
      var target = socket.id === room.host ? room.guest : room.host;
      if (target) io.to(target).emit("offer", data);
    }
  });

  socket.on("answer", function(data) {
    var room = rooms.get(socket.roomCode);
    if (room) {
      var target = socket.id === room.host ? room.guest : room.host;
      if (target) io.to(target).emit("answer", data);
    }
  });

  socket.on("ice-candidate", function(data) {
    var room = rooms.get(socket.roomCode);
    if (room) {
      var target = socket.id === room.host ? room.guest : room.host;
      if (target) io.to(target).emit("ice-candidate", data);
    }
  });

  socket.on("disconnect", function() {
    console.log("[-] User disconnected:", socket.id);
    if (socket.roomCode) {
      var room = rooms.get(socket.roomCode);
      if (room) {
        var target = socket.id === room.host ? room.guest : room.host;
        if (target) io.to(target).emit("peer-disconnected");
        rooms.delete(socket.roomCode);
      }
    }
  });
});

setInterval(function() {
  var now = Date.now();
  for (var entry of rooms) {
    if (now - entry[1].created > 30 * 60 * 1000) {
      rooms.delete(entry[0]);
    }
  }
}, 30 * 60 * 1000);

function getLocalIP() {
  var interfaces = os.networkInterfaces();
  for (var name of Object.keys(interfaces)) {
    for (var iface of interfaces[name]) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "localhost";
}

server.listen(PORT, function() {
  var localIP = getLocalIP();
  console.log("");
  console.log("==================================================");
  console.log("  DROPLINK SERVER RUNNING");
  console.log("  Local:   http://localhost:" + PORT);
  console.log("  Network: http://" + localIP + ":" + PORT);
  console.log("  Share Network URL with other devices on same WiFi");
  console.log("==================================================");
  console.log("");
});