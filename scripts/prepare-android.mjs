import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(rootDir, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');

if (!fs.existsSync(appMainDir)) {
  console.error('Android project not found. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml for sensorLandscape, haptics, and phone-to-phone Wi-Fi LAN
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  'android.permission.VIBRATE',
  'android.permission.ACCESS_WIFI_STATE',
  'android.permission.CHANGE_WIFI_MULTICAST_STATE',
];

for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-permission android:name="${perm}" />\n</manifest>`
    );
  }
}

if (!manifest.includes('android:usesCleartextTraffic')) {
  manifest = manifest.replace(
    '<application',
    '<application\n        android:usesCleartextTraffic="true"'
  );
}

if (!manifest.includes('android:screenOrientation')) {
  manifest = manifest.replace(
    '<activity',
    '<activity\n            android:screenOrientation="sensorLandscape"'
  );
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('Patched AndroidManifest.xml (sensorLandscape, VIBRATE, Wi-Fi LAN permissions).');

// 2. Write embedded pure-Java RFC-6455 LAN WebSocket server + UDP Wi-Fi discovery
const javaPkgDir = path.join(appMainDir, 'java', 'com', 'ashenblade', 'game');
fs.mkdirSync(javaPkgDir, { recursive: true });

const localDuelServerJava = `package com.ashenblade.game;

import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Embedded phone-to-phone Wi-Fi LAN WebSocket server for Ashen Blade.
 * Allows two Android phones on the same Wi-Fi or mobile hotspot to duel 1v1
 * with zero laptop and zero internet connection.
 */
public final class LocalDuelServer {
    public static final int WS_PORT = 3847;
    public static final int DISCOVERY_PORT = 3848;
    private static final int MAX_PAYLOAD_BYTES = 64 * 1024;
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Set<String> VALID_FIGHTERS = new HashSet<>(Arrays.asList("ren", "kaede", "tetsuo"));
    private static final Set<String> VALID_STAGES = new HashSet<>(Arrays.asList("temple", "bridge"));
    private static final String[] INPUT_KEYS = new String[] {
        "left", "right", "up", "down", "block",
        "light", "heavy", "dash", "special", "superArt", "throwBtn"
    };

    private static final class ClientConn {
        final Socket socket;
        final OutputStream out;
        final Object writeLock = new Object();
        volatile boolean open = true;
        int slot = -1;
        String fighterId = "ren";
        boolean ready = true;
        boolean rematchVote = false;

        ClientConn(Socket socket) throws IOException {
            this.socket = socket;
            this.out = socket.getOutputStream();
        }

        void sendJson(JSONObject obj) {
            if (!open) return;
            byte[] data = obj.toString().getBytes(StandardCharsets.UTF_8);
            synchronized (writeLock) {
                if (!open) return;
                try {
                    out.write(0x81);
                    if (data.length < 126) {
                        out.write(data.length);
                    } else if (data.length < 65536) {
                        out.write(126);
                        out.write((data.length >>> 8) & 0xFF);
                        out.write(data.length & 0xFF);
                    } else {
                        out.write(127);
                        for (int shift = 56; shift >= 0; shift -= 8) {
                            out.write((int) (((long) data.length >>> shift) & 0xFF));
                        }
                    }
                    out.write(data);
                    out.flush();
                } catch (IOException ignored) {
                    closeQuietly();
                }
            }
        }

        void sendPong(byte[] payload) {
            if (!open) return;
            synchronized (writeLock) {
                if (!open) return;
                try {
                    out.write(0x8A);
                    int len = Math.min(payload.length, 125);
                    out.write(len);
                    if (len > 0) {
                        out.write(payload, 0, len);
                    }
                    out.flush();
                } catch (IOException ignored) {
                    closeQuietly();
                }
            }
        }

        void closeQuietly() {
            open = false;
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    private final Object roomLock = new Object();
    private final SecureRandom random = new SecureRandom();
    private volatile boolean running = false;
    private ServerSocket serverSocket;
    private DatagramSocket discoverySocket;

    private String roomCode = "LAN1";
    private String stageId = "temple";
    private boolean inMatch = false;
    private final ClientConn[] seats = new ClientConn[2];

    public synchronized String start() throws IOException {
        if (running) {
            return roomCode;
        }
        roomCode = generateRoomCode();
        stageId = "temple";
        inMatch = false;
        seats[0] = null;
        seats[1] = null;

        serverSocket = new ServerSocket();
        serverSocket.setReuseAddress(true);
        serverSocket.bind(new InetSocketAddress(WS_PORT));
        running = true;

        Thread acceptThread = new Thread(this::acceptLoop, "AshenLanAccept");
        acceptThread.setDaemon(true);
        acceptThread.start();

        Thread discoveryThread = new Thread(this::discoveryLoop, "AshenLanDiscovery");
        discoveryThread.setDaemon(true);
        discoveryThread.start();

        return roomCode;
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
            serverSocket = null;
        }
        if (discoverySocket != null) {
            discoverySocket.close();
            discoverySocket = null;
        }
        synchronized (roomLock) {
            for (int i = 0; i < 2; i++) {
                if (seats[i] != null) {
                    seats[i].closeQuietly();
                    seats[i] = null;
                }
            }
            inMatch = false;
        }
    }

    public String getRoomCode() {
        return roomCode;
    }

    private String generateRoomCode() {
        StringBuilder sb = new StringBuilder(4);
        for (int i = 0; i < 4; i++) {
            sb.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
        }
        return sb.toString();
    }

    public static String getLocalIpv4Address() {
        String fallback = null;
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback() || iface.isVirtual()) continue;
                String name = iface.getName() != null ? iface.getName().toLowerCase() : "";
                Enumeration<InetAddress> addrs = iface.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (!(addr instanceof Inet4Address) || addr.isLoopbackAddress()) continue;
                    String ip = addr.getHostAddress();
                    if (ip == null) continue;
                    if (name.contains("wlan") || name.contains("ap") || name.contains("wifi") || name.contains("swlan")) {
                        return ip;
                    }
                    if (ip.startsWith("192.168.") || ip.startsWith("10.") || ip.startsWith("172.")) {
                        fallback = ip;
                    } else if (fallback == null) {
                        fallback = ip;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return fallback != null ? fallback : "127.0.0.1";
    }

    public static Set<InetAddress> getBroadcastAddresses() {
        Set<InetAddress> targets = new HashSet<>();
        try {
            targets.add(InetAddress.getByName("255.255.255.255"));
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface iface = ifaces.nextElement();
                if (!iface.isUp() || iface.isLoopback()) continue;
                for (InterfaceAddress ia : iface.getInterfaceAddresses()) {
                    InetAddress bcast = ia.getBroadcast();
                    if (bcast instanceof Inet4Address) {
                        targets.add(bcast);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return targets;
    }

    private void discoveryLoop() {
        try {
            discoverySocket = new DatagramSocket(null);
            discoverySocket.setReuseAddress(true);
            discoverySocket.setBroadcast(true);
            discoverySocket.bind(new InetSocketAddress(DISCOVERY_PORT));
            byte[] buf = new byte[256];
            while (running) {
                DatagramPacket packet = new DatagramPacket(buf, buf.length);
                discoverySocket.receive(packet);
                String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8).trim();
                if ("ASHEN_DISCOVER".equals(text)) {
                    String hostIp = getLocalIpv4Address();
                    String reply = "ASHEN_HOST|" + hostIp + "|" + WS_PORT + "|" + roomCode;
                    byte[] replyBytes = reply.getBytes(StandardCharsets.UTF_8);
                    DatagramPacket outPacket = new DatagramPacket(
                        replyBytes,
                        replyBytes.length,
                        packet.getAddress(),
                        packet.getPort()
                    );
                    discoverySocket.send(outPacket);
                }
            }
        } catch (IOException ignored) {
            // Normal on shutdown
        }
    }

    private void acceptLoop() {
        while (running) {
            try {
                Socket client = serverSocket.accept();
                client.setTcpNoDelay(true);
                Thread t = new Thread(() -> handleClient(client), "AshenLanClient");
                t.setDaemon(true);
                t.start();
            } catch (IOException ignored) {
                if (!running) break;
            }
        }
    }

    private void handleClient(Socket socket) {
        ClientConn conn = null;
        try {
            DataInputStream in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
            if (!performHandshake(in, socket.getOutputStream())) {
                socket.close();
                return;
            }
            conn = new ClientConn(socket);
            readFrames(conn, in);
        } catch (Exception ignored) {
        } finally {
            if (conn != null) {
                removeClient(conn);
                conn.closeQuietly();
            } else {
                try {
                    socket.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private boolean performHandshake(DataInputStream in, OutputStream out) throws Exception {
        String wsKey = null;
        int lineCount = 0;
        while (lineCount < 64) {
            String line = readHttpLine(in);
            if (line == null) return false;
            if (line.isEmpty()) break;
            lineCount++;
            int colon = line.indexOf(':');
            if (colon > 0) {
                String name = line.substring(0, colon).trim().toLowerCase();
                if ("sec-websocket-key".equals(name)) {
                    wsKey = line.substring(colon + 1).trim();
                }
            }
        }
        if (wsKey == null || wsKey.isEmpty()) return false;

        MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
        byte[] hash = sha1.digest((wsKey + WS_GUID).getBytes(StandardCharsets.UTF_8));
        String accept = Base64.encodeToString(hash, Base64.NO_WRAP);

        String response =
            "HTTP/1.1 101 Switching Protocols\\r\\n" +
            "Upgrade: websocket\\r\\n" +
            "Connection: Upgrade\\r\\n" +
            "Sec-WebSocket-Accept: " + accept + "\\r\\n\\r\\n";
        out.write(response.getBytes(StandardCharsets.UTF_8));
        out.flush();
        return true;
    }

    private String readHttpLine(DataInputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int prev = -1;
        while (baos.size() < 4096) {
            int b = in.read();
            if (b == -1) return null;
            if (b == '\\n' && prev == '\\r') {
                byte[] bytes = baos.toByteArray();
                return new String(bytes, 0, Math.max(0, bytes.length - 1), StandardCharsets.UTF_8);
            }
            baos.write(b);
            prev = b;
        }
        return null;
    }

    private void readFrames(ClientConn conn, DataInputStream in) throws IOException {
        ByteArrayOutputStream messageBuf = new ByteArrayOutputStream();
        while (running && conn.open) {
            int b0 = in.read();
            if (b0 == -1) break;
            int b1 = in.read();
            if (b1 == -1) break;

            boolean fin = (b0 & 0x80) != 0;
            int opcode = b0 & 0x0F;
            boolean masked = (b1 & 0x80) != 0;
            long len = b1 & 0x7F;

            if (len == 126) {
                len = in.readUnsignedShort();
            } else if (len == 127) {
                len = in.readLong();
            }

            if (len < 0 || len > MAX_PAYLOAD_BYTES) {
                break;
            }

            byte[] mask = null;
            if (masked) {
                mask = new byte[4];
                in.readFully(mask);
            }

            byte[] payload = new byte[(int) len];
            if (len > 0) {
                in.readFully(payload);
                if (masked && mask != null) {
                    for (int i = 0; i < payload.length; i++) {
                        payload[i] = (byte) (payload[i] ^ mask[i & 3]);
                    }
                }
            }

            if (opcode == 0x8) {
                break;
            } else if (opcode == 0x9) {
                conn.sendPong(payload);
            } else if (opcode == 0x1 || opcode == 0x0) {
                if (messageBuf.size() + payload.length > MAX_PAYLOAD_BYTES) {
                    break;
                }
                messageBuf.write(payload);
                if (fin) {
                    String text = new String(messageBuf.toByteArray(), StandardCharsets.UTF_8);
                    messageBuf.reset();
                    handleMessage(conn, text);
                }
            }
        }
    }

    private void handleMessage(ClientConn conn, String rawText) {
        JSONObject msg;
        try {
            msg = new JSONObject(rawText);
        } catch (Exception e) {
            return;
        }

        String type = msg.optString("type", "");
        try {
            if ("ping".equals(type)) {
                JSONObject pong = new JSONObject();
                pong.put("type", "pong");
                pong.put("ts", msg.optLong("ts", System.currentTimeMillis()));
                conn.sendJson(pong);
                return;
            }

            synchronized (roomLock) {
                if ("create_room".equals(type)) {
                    detachSeatLocked(conn);
                    String fighter = msg.optString("fighterId", "ren");
                    String stage = msg.optString("stageId", "temple");
                    conn.slot = 0;
                    conn.fighterId = VALID_FIGHTERS.contains(fighter) ? fighter : "ren";
                    conn.ready = true;
                    conn.rematchVote = false;
                    stageId = VALID_STAGES.contains(stage) ? stage : "temple";
                    inMatch = false;
                    seats[0] = conn;

                    JSONObject joined = new JSONObject();
                    joined.put("type", "room_joined");
                    joined.put("roomCode", roomCode);
                    joined.put("slot", 0);
                    joined.put("room", serializeRoomLocked());
                    conn.sendJson(joined);
                    broadcastRoomStateLocked();
                    return;
                }

                if ("join_room".equals(type)) {
                    String requested = msg.optString("roomCode", "").trim().toUpperCase();
                    if (!requested.isEmpty() && !"AUTO".equals(requested) && !roomCode.equals(requested)) {
                        sendError(conn, "Room code " + requested + " does not match this host (" + roomCode + ").");
                        return;
                    }
                    if (seats[1] != null && seats[1] != conn) {
                        sendError(conn, "This phone host already has 2 players.");
                        return;
                    }
                    detachSeatLocked(conn);
                    String fighter = msg.optString("fighterId", "kaede");
                    conn.slot = 1;
                    conn.fighterId = VALID_FIGHTERS.contains(fighter) ? fighter : "kaede";
                    conn.ready = true;
                    conn.rematchVote = false;
                    seats[1] = conn;

                    JSONObject joined = new JSONObject();
                    joined.put("type", "room_joined");
                    joined.put("roomCode", roomCode);
                    joined.put("slot", 1);
                    joined.put("room", serializeRoomLocked());
                    conn.sendJson(joined);
                    broadcastRoomStateLocked();
                    return;
                }

                if ("leave_room".equals(type)) {
                    removeClientLocked(conn);
                    return;
                }

                if (conn.slot < 0 || conn.slot > 1 || seats[conn.slot] != conn) {
                    return;
                }

                if ("select_fighter".equals(type)) {
                    String fighter = msg.optString("fighterId", "");
                    if (VALID_FIGHTERS.contains(fighter)) {
                        conn.fighterId = fighter;
                        broadcastRoomStateLocked();
                    }
                    return;
                }

                if ("select_stage".equals(type) && conn.slot == 0) {
                    String stage = msg.optString("stageId", "");
                    if (VALID_STAGES.contains(stage)) {
                        stageId = stage;
                        broadcastRoomStateLocked();
                    }
                    return;
                }

                if ("start_match".equals(type) && conn.slot == 0) {
                    if (seats[0] == null || seats[1] == null) {
                        sendError(conn, "Waiting for Player 2 to join on Wi-Fi.");
                        return;
                    }
                    startMatchLocked();
                    return;
                }

                if ("rematch_vote".equals(type)) {
                    conn.rematchVote = true;
                    broadcastRoomStateLocked();
                    if (seats[0] != null && seats[1] != null && seats[0].rematchVote && seats[1].rematchVote) {
                        startMatchLocked();
                    }
                    return;
                }

                if ("return_lobby".equals(type)) {
                    inMatch = false;
                    if (seats[0] != null) seats[0].rematchVote = false;
                    if (seats[1] != null) seats[1].rematchVote = false;
                    JSONObject back = new JSONObject();
                    back.put("type", "back_to_lobby");
                    if (seats[0] != null) seats[0].sendJson(back);
                    if (seats[1] != null) seats[1].sendJson(back);
                    broadcastRoomStateLocked();
                    return;
                }

                if ("player_input".equals(type) && conn.slot == 1 && inMatch && seats[0] != null) {
                    JSONObject out = new JSONObject();
                    out.put("type", "remote_input");
                    out.put("held", sanitizeInputMap(msg.optJSONObject("held")));
                    out.put("pressed", sanitizeInputMap(msg.optJSONObject("pressed")));
                    seats[0].sendJson(out);
                    return;
                }

                if ("state_sync".equals(type) && conn.slot == 0 && inMatch && seats[1] != null) {
                    JSONObject state = msg.optJSONObject("state");
                    if (state != null) {
                        JSONObject out = new JSONObject();
                        out.put("type", "state_sync");
                        out.put("state", state);
                        seats[1].sendJson(out);
                    }
                    return;
                }

                if ("fx_event".equals(type) && conn.slot == 0 && inMatch && seats[1] != null) {
                    JSONObject event = msg.optJSONObject("event");
                    if (event != null) {
                        JSONObject out = new JSONObject();
                        out.put("type", "fx_event");
                        out.put("event", event);
                        seats[1].sendJson(out);
                    }
                    return;
                }

                if ("match_over".equals(type) && conn.slot == 0 && seats[1] != null) {
                    JSONObject summary = msg.optJSONObject("summary");
                    if (summary != null) {
                        inMatch = false;
                        JSONObject out = new JSONObject();
                        out.put("type", "match_over");
                        out.put("summary", summary);
                        seats[1].sendJson(out);
                        broadcastRoomStateLocked();
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    private JSONObject sanitizeInputMap(JSONObject raw) throws Exception {
        JSONObject out = new JSONObject();
        for (String key : INPUT_KEYS) {
            out.put(key, raw != null && raw.optBoolean(key, false));
        }
        return out;
    }

    private void startMatchLocked() throws Exception {
        inMatch = true;
        seats[0].rematchVote = false;
        seats[1].rematchVote = false;
        JSONObject start = new JSONObject();
        start.put("type", "match_start");
        start.put("p1Id", seats[0].fighterId);
        start.put("p2Id", seats[1].fighterId);
        start.put("stageId", stageId);
        seats[0].sendJson(start);
        seats[1].sendJson(start);
        broadcastRoomStateLocked();
    }

    private JSONObject serializeRoomLocked() throws Exception {
        JSONObject room = new JSONObject();
        room.put("code", roomCode);
        room.put("stageId", stageId);
        room.put("inMatch", inMatch);
        JSONArray players = new JSONArray();
        for (int i = 0; i < 2; i++) {
            JSONObject seatObj = new JSONObject();
            ClientConn s = seats[i];
            if (s != null) {
                seatObj.put("connected", true);
                seatObj.put("fighterId", s.fighterId);
                seatObj.put("ready", s.ready);
                seatObj.put("rematchVote", s.rematchVote);
            } else {
                seatObj.put("connected", false);
                seatObj.put("fighterId", i == 0 ? "ren" : "kaede");
                seatObj.put("ready", false);
                seatObj.put("rematchVote", false);
            }
            players.put(seatObj);
        }
        room.put("players", players);
        return room;
    }

    private void broadcastRoomStateLocked() throws Exception {
        JSONObject payload = new JSONObject();
        payload.put("type", "room_state");
        payload.put("room", serializeRoomLocked());
        if (seats[0] != null) seats[0].sendJson(payload);
        if (seats[1] != null) seats[1].sendJson(payload);
    }

    private void sendError(ClientConn conn, String message) {
        try {
            JSONObject err = new JSONObject();
            err.put("type", "error");
            err.put("message", message);
            conn.sendJson(err);
        } catch (Exception ignored) {
        }
    }

    private void detachSeatLocked(ClientConn conn) {
        if (conn.slot >= 0 && conn.slot <= 1 && seats[conn.slot] == conn) {
            seats[conn.slot] = null;
        }
        conn.slot = -1;
    }

    private void removeClient(ClientConn conn) {
        synchronized (roomLock) {
            removeClientLocked(conn);
        }
    }

    private void removeClientLocked(ClientConn conn) {
        int oldSlot = conn.slot;
        if (oldSlot < 0 || oldSlot > 1 || seats[oldSlot] != conn) {
            return;
        }
        seats[oldSlot] = null;
        conn.slot = -1;

        int otherSlot = oldSlot == 0 ? 1 : 0;
        ClientConn remaining = seats[otherSlot];
        if (remaining != null) {
            try {
                if (inMatch) {
                    inMatch = false;
                    remaining.rematchVote = false;
                    JSONObject left = new JSONObject();
                    left.put("type", "opponent_left");
                    left.put("reason", "Opponent disconnected from Wi-Fi duel.");
                    remaining.sendJson(left);
                }
                broadcastRoomStateLocked();
            } catch (Exception ignored) {
            }
        } else {
            inMatch = false;
        }
    }
}
`;

const lanHostPluginJava = `package com.ashenblade.game;

import android.content.Context;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@CapacitorPlugin(name = "LanHost")
public class LanHostPlugin extends Plugin {
    private static final LocalDuelServer sharedServer = new LocalDuelServer();

    @PluginMethod
    public void startHost(PluginCall call) {
        try {
            String roomCode = sharedServer.start();
            String ip = LocalDuelServer.getLocalIpv4Address();
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("ip", ip);
            ret.put("port", LocalDuelServer.WS_PORT);
            ret.put("roomCode", roomCode);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to start local Wi-Fi host: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopHost(PluginCall call) {
        sharedServer.stop();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getLocalIp(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ip", LocalDuelServer.getLocalIpv4Address());
        ret.put("port", LocalDuelServer.WS_PORT);
        call.resolve(ret);
    }

    @PluginMethod
    public void scanHosts(PluginCall call) {
        Thread scanThread = new Thread(() -> {
            WifiManager.MulticastLock multicastLock = null;
            DatagramSocket socket = null;
            Map<String, JSObject> discovered = new LinkedHashMap<>();
            try {
                WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    multicastLock = wifi.createMulticastLock("AshenLanScan");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }

                socket = new DatagramSocket();
                socket.setBroadcast(true);
                socket.setSoTimeout(350);

                byte[] query = "ASHEN_DISCOVER".getBytes(StandardCharsets.UTF_8);
                Set<InetAddress> targets = LocalDuelServer.getBroadcastAddresses();
                for (int round = 0; round < 2; round++) {
                    for (InetAddress target : targets) {
                        try {
                            DatagramPacket p = new DatagramPacket(query, query.length, target, LocalDuelServer.DISCOVERY_PORT);
                            socket.send(p);
                        } catch (Exception ignored) {
                        }
                    }
                    long deadline = System.currentTimeMillis() + 650;
                    byte[] recvBuf = new byte[256];
                    while (System.currentTimeMillis() < deadline) {
                        try {
                            DatagramPacket resp = new DatagramPacket(recvBuf, recvBuf.length);
                            socket.receive(resp);
                            String msg = new String(resp.getData(), 0, resp.getLength(), StandardCharsets.UTF_8).trim();
                            if (msg.startsWith("ASHEN_HOST|")) {
                                String[] parts = msg.split("\\\\|");
                                if (parts.length >= 4) {
                                    String ip = resp.getAddress() != null ? resp.getAddress().getHostAddress() : parts[1];
                                    if (ip == null || ip.isEmpty() || "127.0.0.1".equals(ip)) {
                                        ip = parts[1];
                                    }
                                    int port = LocalDuelServer.WS_PORT;
                                    try {
                                        port = Integer.parseInt(parts[2]);
                                    } catch (NumberFormatException ignored) {
                                    }
                                    String code = parts[3];
                                    JSObject hostObj = new JSObject();
                                    hostObj.put("ip", ip);
                                    hostObj.put("port", port);
                                    hostObj.put("roomCode", code);
                                    discovered.put(ip, hostObj);
                                }
                            }
                        } catch (SocketTimeoutException ignored) {
                            break;
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (socket != null) socket.close();
                if (multicastLock != null && multicastLock.isHeld()) {
                    try {
                        multicastLock.release();
                    } catch (Exception ignored) {
                    }
                }
            }

            JSArray hostsArray = new JSArray();
            for (JSObject h : discovered.values()) {
                hostsArray.put(h);
            }
            JSObject ret = new JSObject();
            ret.put("hosts", hostsArray);
            call.resolve(ret);
        }, "AshenLanScan");
        scanThread.setDaemon(true);
        scanThread.start();
    }

    @Override
    protected void handleOnDestroy() {
        sharedServer.stop();
        super.handleOnDestroy();
    }
}
`;

const mainActivityJava = `package com.ashenblade.game;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LanHostPlugin.class);
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUI();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUI() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;

fs.writeFileSync(path.join(javaPkgDir, 'LocalDuelServer.java'), localDuelServerJava, 'utf8');
fs.writeFileSync(path.join(javaPkgDir, 'LanHostPlugin.java'), lanHostPluginJava, 'utf8');
fs.writeFileSync(path.join(javaPkgDir, 'MainActivity.java'), mainActivityJava, 'utf8');
console.log('Wrote LocalDuelServer.java, LanHostPlugin.java, and fullscreen MainActivity.java.');

// 3. Install Ashen Blade launcher icons across Android mipmap densities
const resDir = path.join(appMainDir, 'res');
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');

if (fs.existsSync(icon512) && fs.existsSync(resDir)) {
  const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpiDir)) {
    fs.rmSync(anydpiDir, { recursive: true, force: true });
  }

  for (const entry of fs.readdirSync(resDir)) {
    if (!entry.startsWith('mipmap-')) continue;
    const targetDir = path.join(resDir, entry);
    if (!fs.statSync(targetDir).isDirectory()) continue;

    const srcIcon =
      (entry.includes('mdpi') || entry.includes('hdpi')) && fs.existsSync(icon192)
        ? icon192
        : icon512;

    for (const iconName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      fs.copyFileSync(srcIcon, path.join(targetDir, iconName));
    }
  }
  console.log('Installed Ashen Blade Android launcher icons.');
}
