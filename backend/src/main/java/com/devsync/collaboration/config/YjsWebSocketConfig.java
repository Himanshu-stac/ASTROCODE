package com.devsync.collaboration.config;

import com.devsync.collaboration.websocket.YjsHandshakeInterceptor;
import com.devsync.collaboration.websocket.YjsWebSocketHandler;
import com.devsync.common.config.AppProperties;
import jakarta.websocket.server.ServerContainer;
import org.springframework.boot.web.context.WebServerInitializedEvent;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.event.EventListener;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class YjsWebSocketConfig implements WebSocketConfigurer {

    private final YjsWebSocketHandler yjsWebSocketHandler;
    private final YjsHandshakeInterceptor yjsHandshakeInterceptor;
    private final AppProperties appProperties;

    public YjsWebSocketConfig(
        YjsWebSocketHandler yjsWebSocketHandler,
        YjsHandshakeInterceptor yjsHandshakeInterceptor,
        AppProperties appProperties
    ) {
        this.yjsWebSocketHandler = yjsWebSocketHandler;
        this.yjsHandshakeInterceptor = yjsHandshakeInterceptor;
        this.appProperties = appProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = appProperties.getCors().getAllowedOrigins().toArray(String[]::new);
        registry
            .addHandler(yjsWebSocketHandler, "/ws/yjs/*")
            .addInterceptors(yjsHandshakeInterceptor)
            .setAllowedOriginPatterns(origins);
    }

    @EventListener(WebServerInitializedEvent.class)
    public void configureWebSocketContainer(WebServerInitializedEvent event) {
        if (event.getApplicationContext() instanceof WebApplicationContext wac && wac.getServletContext() != null) {
            Object attr = wac.getServletContext().getAttribute("jakarta.websocket.server.ServerContainer");
            if (attr instanceof ServerContainer container) {
                container.setDefaultMaxBinaryMessageBufferSize(2 * 1024 * 1024);
                container.setDefaultMaxTextMessageBufferSize(256 * 1024);
            }
        }
    }
}
