var CHUNK_SIZE = 64 * 1024;
var peerConnection = null;
var dataChannel = null;
var receivedBuffers = [];
var receivedSize = 0;
var currentFileInfo = null;
var transferStartTime = null;

var rtcConfig = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443?transport=tcp", username: "openrelayproject", credential: "openrelayproject" }
  ],
  iceTransportPolicy: "all"
};
function createPeerConnection() {
  peerConnection = new RTCPeerConnection(rtcConfig);

  peerConnection.onicecandidate = function(event) {
    if (event.candidate) {
      socket.emit("ice-candidate", event.candidate);
    }
  };

  peerConnection.onicecandidateerror = function(event) {
    console.warn("ICE candidate error:", event);
  };

  peerConnection.oniceconnectionstatechange = function() {
    console.log("ICE connection state:", peerConnection.iceConnectionState);
    if (peerConnection.iceConnectionState === "failed" || peerConnection.iceConnectionState === "disconnected") {
      updateStatus("ICE connection lost. Check network or TURN settings.", "error");
    }
  };

  peerConnection.onicegatheringstatechange = function() {
    console.log("ICE gathering state:", peerConnection.iceGatheringState);
  };

  peerConnection.onconnectionstatechange = function() {
    console.log("Connection state:", peerConnection.connectionState);
    if (peerConnection.connectionState === "connected") {
      updateStatus("Peer connected securely!", "connected");
    }
    if (peerConnection.connectionState === "disconnected" ||
        peerConnection.connectionState === "failed") {
      updateStatus("Peer disconnected", "error");
    }
  };

  return peerConnection;
}

async function initiateConnection() {
  createPeerConnection();

  dataChannel = peerConnection.createDataChannel("fileTransfer", {
    ordered: true
  });
  setupDataChannel(dataChannel);

  var publicKey = await dropCrypto.generateKeyPair();
  var offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  socket.emit("offer", { sdp: offer, publicKey: publicKey });
}

async function handleOffer(data) {
  createPeerConnection();

  peerConnection.ondatachannel = function(event) {
    dataChannel = event.channel;
    setupDataChannel(dataChannel);
  };

  var myPublicKey = await dropCrypto.generateKeyPair();
  await dropCrypto.deriveSharedKey(data.publicKey);

  await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
  var answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);

  socket.emit("answer", { sdp: answer, publicKey: myPublicKey });
}

async function handleAnswer(data) {
  await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
  await dropCrypto.deriveSharedKey(data.publicKey);
}

async function handleIceCandidate(candidate) {
  if (peerConnection) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (e) {
      console.error("Error adding ICE candidate:", e);
    }
  }
}

function setupDataChannel(channel) {
  channel.binaryType = "arraybuffer";

  channel.onopen = function() {
    console.log("Data channel open - P2P tunnel established");
    showScreen("screen-transfer");
  };

  channel.onclose = function() {
    console.log("Data channel closed");
  };

  channel.onerror = function(e) {
    console.error("Data channel error:", e);
  };

  channel.onmessage = async function(event) {
    var data = event.data;

    if (typeof data === "string") {
      var msg = JSON.parse(data);
      if (msg.type === "file-info") {
        currentFileInfo = msg;
        receivedBuffers = [];
        receivedSize = 0;
        transferStartTime = Date.now();
        showProgress(msg.name, 0, msg.size);
      } else if (msg.type === "file-complete") {
        await saveReceivedFile();
      }
    } else {
      try {
        var decrypted = await dropCrypto.decrypt(data);
        receivedBuffers.push(new Uint8Array(decrypted));
        receivedSize += decrypted.byteLength;
        var progress = (receivedSize / currentFileInfo.size) * 100;
        updateProgress(progress, receivedSize, currentFileInfo.size);
      } catch(e) {
        console.error("Decryption error:", e);
      }
    }
  };
}

async function sendFile(file) {
  if (!dataChannel || dataChannel.readyState !== "open") {
    alert("Connection not ready! Please wait for P2P tunnel.");
    return;
  }

  dataChannel.send(JSON.stringify({
    type: "file-info",
    name: file.name,
    size: file.size,
    fileType: file.type
  }));

  transferStartTime = Date.now();
  showProgress(file.name, 0, file.size);

  var arrayBuffer = await file.arrayBuffer();
  var offset = 0;

  while (offset < arrayBuffer.byteLength) {
    var chunk = arrayBuffer.slice(offset, offset + CHUNK_SIZE);
    var encrypted = await dropCrypto.encrypt(chunk);

    while (dataChannel.bufferedAmount > 10 * 1024 * 1024) {
      await new Promise(function(r) { setTimeout(r, 50); });
    }

    dataChannel.send(encrypted);
    offset += chunk.byteLength;

    var progress = (offset / arrayBuffer.byteLength) * 100;
    updateProgress(Math.min(progress, 100), offset, arrayBuffer.byteLength);
  }

  dataChannel.send(JSON.stringify({ type: "file-complete" }));
  showComplete(file.name, file.size);
}

async function saveReceivedFile() {
  var blob = new Blob(receivedBuffers, { type: currentFileInfo.fileType });
  var url = URL.createObjectURL(blob);

  addReceivedFile(currentFileInfo.name, currentFileInfo.size, url);
  showComplete(currentFileInfo.name, currentFileInfo.size);

  var a = document.createElement("a");
  a.href = url;
  a.download = currentFileInfo.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  receivedBuffers = [];
  receivedSize = 0;
}

function closeConnection() {
  if (dataChannel) dataChannel.close();
  if (peerConnection) peerConnection.close();
  dataChannel = null;
  peerConnection = null;
}

console.log("Transfer module loaded");