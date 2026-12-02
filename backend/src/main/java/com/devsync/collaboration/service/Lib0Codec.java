package com.devsync.collaboration.service;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Minimal binary encoder/decoder compatible with Yjs lib0/encoding, lib0/decoding,
 * y-protocols/sync, y-protocols/awareness, and y-websocket framing.
 */
public final class Lib0Codec {

    public static final int MSG_SYNC = 0;
    public static final int MSG_AWARENESS = 1;
    public static final int MSG_AUTH = 2;
    public static final int MSG_QUERY_AWARENESS = 3;

    public static final int SYNC_STEP_1 = 0;
    public static final int SYNC_STEP_2 = 1;
    public static final int SYNC_UPDATE = 2;

    private static final byte[] EMPTY_YJS_UPDATE = new byte[] { 0, 0 };

    private Lib0Codec() {}

    public static long readVarUint(ByteBuffer buf) {
        long num = 0;
        int shift = 0;
        while (buf.hasRemaining()) {
            int b = buf.get() & 0xFF;
            num |= (long) (b & 0x7F) << shift;
            if ((b & 0x80) == 0) {
                return num;
            }
            shift += 7;
            if (shift > 56) {
                throw new IllegalArgumentException("VarUint overflow");
            }
        }
        throw new IllegalArgumentException("Unexpected end of buffer while reading VarUint");
    }

    public static void writeVarUint(ByteArrayOutputStream out, long value) {
        long num = value;
        while (num >= 0x80L) {
            out.write((int) ((num & 0x7FL) | 0x80L));
            num >>>= 7;
        }
        out.write((int) num);
    }

    public static byte[] readVarUint8Array(ByteBuffer buf) {
        long lengthLong = readVarUint(buf);
        if (lengthLong < 0 || lengthLong > buf.remaining()) {
            throw new IllegalArgumentException("Invalid VarUint8Array length: " + lengthLong);
        }
        int length = (int) lengthLong;
        byte[] bytes = new byte[length];
        buf.get(bytes);
        return bytes;
    }

    public static void writeVarUint8Array(ByteArrayOutputStream out, byte[] data) {
        writeVarUint(out, data.length);
        out.writeBytes(data);
    }

    public static void skipVarString(ByteBuffer buf) {
        long lengthLong = readVarUint(buf);
        if (lengthLong < 0 || lengthLong > buf.remaining()) {
            throw new IllegalArgumentException("Invalid VarString length: " + lengthLong);
        }
        buf.position(buf.position() + (int) lengthLong);
    }

    public static void writeVarString(ByteArrayOutputStream out, String value) {
        writeVarUint8Array(out, value.getBytes(StandardCharsets.UTF_8));
    }

    public static byte[] buildSyncStep2Frame(byte[] yjsUpdate) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(yjsUpdate.length + 10);
        writeVarUint(out, MSG_SYNC);
        writeVarUint(out, SYNC_STEP_2);
        writeVarUint8Array(out, yjsUpdate);
        return out.toByteArray();
    }

    public static byte[] buildEmptySyncStep2Frame() {
        return buildSyncStep2Frame(EMPTY_YJS_UPDATE);
    }

    public static byte[] buildEmptySyncStep1Frame() {
        return new byte[] { MSG_SYNC, SYNC_STEP_1, 1, 0 };
    }

    public static boolean isEmptyYjsUpdate(byte[] update) {
        return update == null || update.length == 0 || (update.length == 2 && update[0] == 0 && update[1] == 0);
    }

    public static byte[] packUpdateBatch(List<byte[]> updates) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        writeVarUint(out, updates.size());
        for (byte[] update : updates) {
            writeVarUint8Array(out, update);
        }
        return out.toByteArray();
    }

    public static List<byte[]> unpackUpdateBatch(byte[] packed) {
        ByteBuffer buf = ByteBuffer.wrap(packed);
        int count = (int) readVarUint(buf);
        List<byte[]> updates = new ArrayList<>(Math.max(count, 0));
        for (int i = 0; i < count; i++) {
            updates.add(readVarUint8Array(buf));
        }
        return updates;
    }

    /**
     * Extracts clientID -> clock pairs from a raw awareness payload (without outer messageType).
     */
    public static Map<Long, Long> extractAwarenessClients(byte[] awarenessPayload) {
        Map<Long, Long> clients = new LinkedHashMap<>();
        ByteBuffer buf = ByteBuffer.wrap(awarenessPayload);
        long count = readVarUint(buf);
        for (long i = 0; i < count; i++) {
            long clientId = readVarUint(buf);
            long clock = readVarUint(buf);
            skipVarString(buf);
            clients.put(clientId, clock);
        }
        return clients;
    }

    public static byte[] buildAwarenessRemoveFrame(Map<Long, Long> clientClocks) {
        ByteArrayOutputStream inner = new ByteArrayOutputStream();
        writeVarUint(inner, clientClocks.size());
        for (Map.Entry<Long, Long> entry : clientClocks.entrySet()) {
            writeVarUint(inner, entry.getKey());
            writeVarUint(inner, entry.getValue() + 1L);
            writeVarString(inner, "null");
        }
        byte[] innerBytes = inner.toByteArray();
        ByteArrayOutputStream outer = new ByteArrayOutputStream(innerBytes.length + 8);
        writeVarUint(outer, MSG_AWARENESS);
        writeVarUint8Array(outer, innerBytes);
        return outer.toByteArray();
    }
}
