package com.devsync.collaboration.websocket;

import com.devsync.collaboration.service.YjsDocumentService;
import java.nio.ByteBuffer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;

@Component
public class YjsWebSocketHandler extends BinaryWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(YjsWebSocketHandler.class);

    private final YjsDocumentService yjsDocumentService;

    public YjsWebSocketHandler(YjsDocumentService yjsDocumentService) {
        this.yjsDocumentService = yjsDocumentService;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        yjsDocumentService.joinSession(session);
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
        ByteBuffer payload = message.getPayload();
        byte[] bytes = new byte[payload.remaining()];
        payload.get(bytes);
        yjsDocumentService.handleBinaryFrame(session, bytes);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("WebSocket transport error for session {}: {}", session.getId(), exception.getMessage());
        yjsDocumentService.leaveSession(session);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        yjsDocumentService.leaveSession(session);
    }
}
