var socket = io({
  transports: ["polling", "websocket"],
  reconnectionAttempts: 5,
  timeout: 20000
});
var isSender = false;
var selectedFiles = [];
var scannerStream = null;
var scannerActive = false;
var qrCodeWidget = null;
var pendingJoinCode = null;

socket.on("connect", function() {
  console.log("Connected to signaling server");
  updateStatus("Connected to server", "");
  if (pendingJoinCode) {
    joinRoomFromCode(pendingJoinCode);
    pendingJoinCode = null;
  }
});

socket.on("connect_error", function(error) {
  console.error("Socket connect error:", error);
  updateStatus("Connection error. Check ngrok or tunnel settings.", "error");
});

socket.on("disconnect", function() {
  updateStatus("Disconnected from server", "error");
});

socket.on("guest-joined", async function() {
  updateStatus("Receiver connected! Establishing secure P2P tunnel...", "");
  await initiateConnection();
});

socket.on("offer", async function(data) {
  await handleOffer(data);
});

socket.on("answer", async function(data) {
  await handleAnswer(data);
});

socket.on("ice-candidate", async function(candidate) {
  await handleIceCandidate(candidate);
});

socket.on("peer-disconnected", function() {
  updateStatus("Peer disconnected", "error");
  closeConnection();
});

function showScreen(screenId) {
  var screens = document.querySelectorAll(".screen");
  for (var i = 0; i < screens.length; i++) {
    screens[i].classList.remove("active");
  }
  document.getElementById(screenId).classList.add("active");

  if (screenId === "screen-transfer") {
    if (isSender) {
      document.getElementById("send-area").style.display = "block";
      document.getElementById("receive-area").style.display = "none";
    } else {
      document.getElementById("send-area").style.display = "none";
      document.getElementById("receive-area").style.display = "block";
    }
  }
}

function goHome() {
  closeConnection();
  showScreen("screen-home");
  updateStatus("Ready to connect", "");
  selectedFiles = [];
}

function createRoom() {
  isSender = true;
  socket.emit("create-room", function(response) {
    if (response.success) {
      document.getElementById("room-code").textContent = response.roomCode;
      showScreen("screen-send");
      updateStatus("Room created. Waiting for receiver...", "");
      generateQRCode();
    }
  });
}

function generateQRCode() {
  var code = document.getElementById("room-code").textContent;
  if (!code) return;
  var appUrl = window.location.origin + window.location.pathname + "?code=" + encodeURIComponent(code);
  var container = document.getElementById("qrcode");
  var qrLink = document.getElementById("qrcode-link");
  var qrUrl = document.getElementById("qrcode-url");

  container.innerHTML = "";
  qrCodeWidget = new QRCode(container, {
    text: appUrl,
    width: 220,
    height: 220,
    colorDark: "#ffffff",
    colorLight: "#12122a",
    correctLevel: QRCode.CorrectLevel.H
  });
  qrLink.href = appUrl;
  qrUrl.href = appUrl;
  qrUrl.textContent = appUrl;
  document.getElementById("qrcode-display").style.display = "flex";
}

function startScanner() {
  if (scannerActive) return;
  var overlay = document.getElementById("scanner-overlay");
  var status = document.getElementById("scanner-status");
  var video = document.getElementById("scanner-video");
  status.textContent = "";
  overlay.style.display = "flex";

  navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
    .then(function(stream) {
      scannerStream = stream;
      video.srcObject = stream;
      video.play();
      scannerActive = true;
      requestAnimationFrame(scanFrame);
    })
    .catch(function(error) {
      console.error(error);
      status.textContent = "Unable to access camera. Please allow camera access.";
    });
}

function stopScanner() {
  scannerActive = false;
  var overlay = document.getElementById("scanner-overlay");
  overlay.style.display = "none";
  if (scannerStream) {
    scannerStream.getTracks().forEach(function(track) {
      track.stop();
    });
    scannerStream = null;
  }
}

function normalizeRoomCode(input) {
  if (!input) return "";
  input = input.trim();
  try {
    var url = new URL(input);
    var queryCode = url.searchParams.get("code");
    if (queryCode) return queryCode.trim().toLowerCase();
  } catch (e) {
    // not a URL
  }
  return input.toLowerCase();
}

function scanFrame() {
  if (!scannerActive) return;
  var video = document.getElementById("scanner-video");
  var canvas = document.getElementById("scanner-canvas");
  var status = document.getElementById("scanner-status");

  if (video.readyState === video.HAVE_ENOUGH_DATA) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    var context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    var imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    var code = jsQR(imageData.data, imageData.width, imageData.height);
    if (code && code.data) {
      var roomCode = normalizeRoomCode(code.data);
      if (roomCode) {
        stopScanner();
        document.getElementById("code-input").value = roomCode;
        joinRoomFromCode(roomCode);
        return;
      }
      status.textContent = "QR code not recognized. Please scan a valid DropLink code.";
    }
  }

  requestAnimationFrame(scanFrame);
}

function showJoinScreen() {
  isSender = false;
  showScreen("screen-receive");
  setTimeout(function() {
    document.getElementById("code-input").focus();
  }, 100);
}

function joinRoomFromCode(code) {
  if (!code) return;
  document.getElementById("code-input").value = code;
  document.getElementById("join-error").textContent = "";
  updateStatus("Connecting...", "");

  if (socket.connected) {
    socket.emit("join-room", code, function(response) {
      if (response.success) {
        updateStatus("Connected! Establishing secure P2P tunnel...", "");
      } else {
        document.getElementById("join-error").textContent = response.error;
        updateStatus("Connection failed", "error");
      }
    });
  } else {
    pendingJoinCode = code;
    updateStatus("Waiting for server connection...", "");
  }
}

function joinRoom() {
  var code = document.getElementById("code-input").value.trim().toLowerCase();
  if (!code) {
    document.getElementById("join-error").textContent = "Please enter a code";
    return;
  }

  joinRoomFromCode(code);
}

function copyCode() {
  var code = document.getElementById("room-code").textContent;
  navigator.clipboard.writeText(code).then(function() {
    alert("Code copied: " + code);
  });
}

document.addEventListener("DOMContentLoaded", function() {
  var dropZone = document.getElementById("drop-zone");
  var fileInput = document.getElementById("file-input");

  if (dropZone && fileInput) {
    dropZone.addEventListener("click", function() {
      fileInput.click();
    });

    dropZone.addEventListener("dragover", function(e) {
      e.preventDefault();
      dropZone.classList.add("drag-over");
    });

    dropZone.addEventListener("dragleave", function() {
      dropZone.classList.remove("drag-over");
    });

    dropZone.addEventListener("drop", function(e) {
      e.preventDefault();
      dropZone.classList.remove("drag-over");
      handleFiles(e.dataTransfer.files);
    });

    fileInput.addEventListener("change", function(e) {
      handleFiles(e.target.files);
    });
  }

  document.getElementById("code-input").addEventListener("keypress", function(e) {
    if (e.key === "Enter") joinRoom();
  });

  var params = new URLSearchParams(window.location.search);
  var pageCode = params.get("code");
  if (pageCode) {
    document.getElementById("code-input").value = pageCode.trim().toLowerCase();
    showJoinScreen();
    joinRoomFromCode(pageCode.trim().toLowerCase());
  }
});

function handleFiles(files) {
  for (var i = 0; i < files.length; i++) {
    selectedFiles.push(files[i]);
  }
  renderFileList();
}

function renderFileList() {
  var list = document.getElementById("file-list");
  var sendBtn = document.getElementById("send-btn");
  list.innerHTML = "";

  for (var i = 0; i < selectedFiles.length; i++) {
    var file = selectedFiles[i];
    var item = document.createElement("div");
    item.className = "file-item";
    item.innerHTML = '<div class="file-info">' +
      '<span class="file-icon">' + getFileIcon(file.name) + '</span>' +
      '<div>' +
      '<div class="file-name">' + file.name + '</div>' +
      '<div class="file-size">' + formatSize(file.size) + '</div>' +
      '</div></div>' +
      '<button class="file-remove" onclick="removeFile(' + i + ')">X</button>';
    list.appendChild(item);
  }

  sendBtn.style.display = selectedFiles.length > 0 ? "block" : "none";
}

function removeFile(index) {
  selectedFiles.splice(index, 1);
  renderFileList();
}

async function sendFiles() {
  for (var i = 0; i < selectedFiles.length; i++) {
    await sendFile(selectedFiles[i]);
  }
}

function updateStatus(text, type) {
  var bar = document.getElementById("status-bar");
  document.getElementById("status-text").textContent = text;
  bar.className = "status-bar " + type;
}

function showProgress(filename, percent, totalSize) {
  document.getElementById("progress-area").style.display = "block";
  document.getElementById("complete-area").style.display = "none";
  document.getElementById("progress-filename").textContent = filename;
  document.getElementById("progress-percent").textContent = Math.round(percent) + "%";
  document.getElementById("progress-fill").style.width = percent + "%";
}

function updateProgress(percent, loaded, total) {
  document.getElementById("progress-percent").textContent = Math.round(percent) + "%";
  document.getElementById("progress-fill").style.width = percent + "%";
  document.getElementById("progress-size").textContent = formatSize(loaded) + " / " + formatSize(total);

  var elapsed = (Date.now() - transferStartTime) / 1000;
  if (elapsed > 0) {
    var speed = loaded / elapsed;
    document.getElementById("progress-speed").textContent = formatSize(speed) + "/s";
  }
}

function showComplete(filename, size) {
  document.getElementById("progress-area").style.display = "none";
  document.getElementById("complete-area").style.display = "block";
  var elapsed = ((Date.now() - transferStartTime) / 1000).toFixed(1);
  document.getElementById("complete-details").textContent =
    filename + " (" + formatSize(size) + ") transferred in " + elapsed + "s";
}

function addReceivedFile(name, size, url) {
  var list = document.getElementById("received-files");
  var item = document.createElement("div");
  item.className = "file-item";
  item.innerHTML = '<div class="file-info">' +
    '<span class="file-icon">' + getFileIcon(name) + '</span>' +
    '<div>' +
    '<div class="file-name">' + name + '</div>' +
    '<div class="file-size">' + formatSize(size) + '</div>' +
    '</div></div>' +
    '<a href="' + url + '" download="' + name + '" class="download-btn">Save</a>';
  list.appendChild(item);
}

function resetTransfer() {
  selectedFiles = [];
  renderFileList();
  document.getElementById("progress-area").style.display = "none";
  document.getElementById("complete-area").style.display = "none";
}

function formatSize(bytes) {
  if (bytes === 0) return "0 B";
  var k = 1024;
  var sizes = ["B", "KB", "MB", "GB", "TB"];
  var i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

function getFileIcon(filename) {
  var ext = filename.split(".").pop().toLowerCase();
  var icons = {
    pdf: "📕", doc: "📘", docx: "📘", txt: "📄",
    jpg: "🖼️", jpeg: "🖼️", png: "🖼️", gif: "🖼️", svg: "🖼️",
    mp4: "🎬", avi: "🎬", mov: "🎬", mkv: "🎬",
    mp3: "🎵", wav: "🎵", flac: "🎵",
    zip: "📦", rar: "📦",
    js: "💻", html: "🌐", css: "🎨", py: "🐍",
    exe: "⚙️", apk: "📱",
    xls: "📊", xlsx: "📊", csv: "📊",
    ppt: "📙", pptx: "📙"
  };
  return icons[ext] || "📁";
}

console.log("DropLink App loaded!");