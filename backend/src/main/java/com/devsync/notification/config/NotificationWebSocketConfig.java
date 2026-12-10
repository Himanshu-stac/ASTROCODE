package com.devsync.notification.config;

import com.devsync.common.config.AppProperties;
import com.devsync.notification.websocket.NotificationHandshakeInterceptor;
import com.devsync.notification.websocket.NotificationWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class NotificationWebSocketConfig implements WebSocketConfigurer {

    private final NotificationWebSocketHandler notificationWebSocketHandler;
    private final NotificationHandshakeInterceptor handshakeInterceptor;
    private final AppProperties appProperties;

    public NotificationWebSocketConfig(
        NotificationWebSocketHandler notificationWebSocketHandler,
        NotificationHandshakeInterceptor handshakeInterceptor,
        AppProperties appProperties
    ) {
        this.notificationWebSocketHandler = notificationWebSocketHandler;
        this.handshakeInterceptor = handshakeInterceptor;
        this.appProperties = appProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry
            .addHandler(notificationWebSocketHandler, "/ws/notifications")
            .addInterceptors(handshakeInterceptor)
            .setAllowedOrigins(appProperties.getCors().getAllowedOrigins().toArray(String[]::new));
    }
}
