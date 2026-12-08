package com.devsync.room.config;

import com.devsync.common.config.AppProperties;
import com.devsync.room.websocket.RoomHandshakeInterceptor;
import com.devsync.room.websocket.RoomWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class RoomWebSocketConfig implements WebSocketConfigurer {

    private final RoomWebSocketHandler roomWebSocketHandler;
    private final RoomHandshakeInterceptor roomHandshakeInterceptor;
    private final AppProperties appProperties;

    public RoomWebSocketConfig(
        RoomWebSocketHandler roomWebSocketHandler,
        RoomHandshakeInterceptor roomHandshakeInterceptor,
        AppProperties appProperties
    ) {
        this.roomWebSocketHandler = roomWebSocketHandler;
        this.roomHandshakeInterceptor = roomHandshakeInterceptor;
        this.appProperties = appProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = appProperties.getCors().getAllowedOrigins().toArray(String[]::new);
        registry
            .addHandler(roomWebSocketHandler, "/ws/rooms/*")
            .addInterceptors(roomHandshakeInterceptor)
            .setAllowedOriginPatterns(origins);
    }
}
