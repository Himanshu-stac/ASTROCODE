package com.devsync.interview.config;

import com.devsync.common.config.AppProperties;
import com.devsync.interview.websocket.InterviewHandshakeInterceptor;
import com.devsync.interview.websocket.InterviewWebSocketHandler;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
public class InterviewWebSocketConfig implements WebSocketConfigurer {

    private final InterviewWebSocketHandler webSocketHandler;
    private final InterviewHandshakeInterceptor handshakeInterceptor;
    private final AppProperties appProperties;

    public InterviewWebSocketConfig(
        InterviewWebSocketHandler webSocketHandler,
        InterviewHandshakeInterceptor handshakeInterceptor,
        AppProperties appProperties
    ) {
        this.webSocketHandler = webSocketHandler;
        this.handshakeInterceptor = handshakeInterceptor;
        this.appProperties = appProperties;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = appProperties.getCors().getAllowedOrigins().toArray(String[]::new);
        registry
            .addHandler(webSocketHandler, "/ws/interviews/*")
            .addInterceptors(handshakeInterceptor)
            .setAllowedOriginPatterns(origins);
    }
}
