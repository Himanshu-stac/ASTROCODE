package com.devsync.collaboration;

import static org.assertj.core.api.Assertions.assertThat;

import com.devsync.collaboration.service.Lib0Codec;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class Lib0CodecTest {

    @Test
    void packsAndUnpacksBatchUpdatesCleanly() {
        byte[] u1 = new byte[] { 1, 2, 3 };
        byte[] u2 = new byte[] { 4, 5, 6, 7 };
        byte[] packed = Lib0Codec.packUpdateBatch(List.of(u1, u2));
        List<byte[]> unpacked = Lib0Codec.unpackUpdateBatch(packed);

        assertThat(unpacked).hasSize(2);
        assertThat(unpacked.get(0)).containsExactly(u1);
        assertThat(unpacked.get(1)).containsExactly(u2);
    }

    @Test
    void extractsAwarenessClientsAndBuildsRemovalFrame() {
        ByteArrayOutputStream inner = new ByteArrayOutputStream();
        Lib0Codec.writeVarUint(inner, 1);
        Lib0Codec.writeVarUint(inner, 3_000_000_123L);
        Lib0Codec.writeVarUint(inner, 7L);
        Lib0Codec.writeVarString(inner, "{\"user\":{\"name\":\"Alice\"}}");

        Map<Long, Long> clients = Lib0Codec.extractAwarenessClients(inner.toByteArray());
        assertThat(clients).containsEntry(3_000_000_123L, 7L);

        byte[] removeFrame = Lib0Codec.buildAwarenessRemoveFrame(clients);
        ByteBuffer buf = ByteBuffer.wrap(removeFrame);
        assertThat(Lib0Codec.readVarUint(buf)).isEqualTo(Lib0Codec.MSG_AWARENESS);
        byte[] removePayload = Lib0Codec.readVarUint8Array(buf);
        Map<Long, Long> removedClients = Lib0Codec.extractAwarenessClients(removePayload);
        assertThat(removedClients).containsEntry(3_000_000_123L, 8L);
    }
}
