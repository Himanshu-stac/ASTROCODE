package com.devsync.common.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private String version = "0.1.0";
    private Cors cors = new Cors();
    private Jwt jwt = new Jwt();
    private Execution execution = new Execution();
    private OnlineCompiler onlineCompiler = new OnlineCompiler();
    private WebRtc webrtc = new WebRtc();
    private Ai ai = new Ai();
    private GitHub github = new GitHub();

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public Cors getCors() {
        return cors;
    }

    public void setCors(Cors cors) {
        this.cors = cors;
    }

    public Jwt getJwt() {
        return jwt;
    }

    public void setJwt(Jwt jwt) {
        this.jwt = jwt;
    }

    public static class Cors {
        private List<String> allowedOrigins = List.of("http://localhost:5173", "http://localhost:3000");

        public List<String> getAllowedOrigins() {
            return allowedOrigins;
        }

        public void setAllowedOrigins(List<String> allowedOrigins) {
            this.allowedOrigins = allowedOrigins;
        }
    }

    public static class Jwt {
        private String secret;
        private long accessExpirationMs = 900_000L;
        private long refreshExpirationMs = 604_800_000L;
        private String refreshCookieName = "devsync_refresh";
        private boolean cookieSecure = false;
        private String cookieSameSite = "Lax";

        public String getSecret() {
            return secret;
        }

        public void setSecret(String secret) {
            this.secret = secret;
        }

        public long getAccessExpirationMs() {
            return accessExpirationMs;
        }

        public void setAccessExpirationMs(long accessExpirationMs) {
            this.accessExpirationMs = accessExpirationMs;
        }

        public long getRefreshExpirationMs() {
            return refreshExpirationMs;
        }

        public void setRefreshExpirationMs(long refreshExpirationMs) {
            this.refreshExpirationMs = refreshExpirationMs;
        }

        public String getRefreshCookieName() {
            return refreshCookieName;
        }

        public void setRefreshCookieName(String refreshCookieName) {
            this.refreshCookieName = refreshCookieName;
        }

        public boolean isCookieSecure() {
            return cookieSecure;
        }

        public void setCookieSecure(boolean cookieSecure) {
            this.cookieSecure = cookieSecure;
        }

        public String getCookieSameSite() {
            return cookieSameSite;
        }

        public void setCookieSameSite(String cookieSameSite) {
            this.cookieSameSite = cookieSameSite;
        }
    }

    public Execution getExecution() {
        return execution;
    }

    public void setExecution(Execution execution) {
        this.execution = execution;
    }

    public OnlineCompiler getOnlineCompiler() {
        return onlineCompiler;
    }

    public void setOnlineCompiler(OnlineCompiler onlineCompiler) {
        this.onlineCompiler = onlineCompiler;
    }

    public static class Execution {
        private String provider = "onlinecompiler";
        private int maxSourceBytes = 65_536;
        private int maxStdinBytes = 16_384;
        private int rateLimitPerMinute = 20;

        public String getProvider() {
            return provider;
        }

        public void setProvider(String provider) {
            this.provider = provider;
        }

        public int getMaxSourceBytes() {
            return maxSourceBytes;
        }

        public void setMaxSourceBytes(int maxSourceBytes) {
            this.maxSourceBytes = maxSourceBytes;
        }

        public int getMaxStdinBytes() {
            return maxStdinBytes;
        }

        public void setMaxStdinBytes(int maxStdinBytes) {
            this.maxStdinBytes = maxStdinBytes;
        }

        public int getRateLimitPerMinute() {
            return rateLimitPerMinute;
        }

        public void setRateLimitPerMinute(int rateLimitPerMinute) {
            this.rateLimitPerMinute = rateLimitPerMinute;
        }
    }

    public static class OnlineCompiler {
        private String apiUrl = "https://api.onlinecompiler.io";
        private String apiKey = "";
        private int connectTimeoutMs = 5_000;
        private int requestTimeoutMs = 15_000;
        private String javaCompiler = "openjdk-25";
        private String pythonCompiler = "python-3.14";
        private String cCompiler = "gcc-15";
        private String cppCompiler = "g++-15-cpp20";

        public String getApiUrl() {
            return apiUrl;
        }

        public void setApiUrl(String apiUrl) {
            this.apiUrl = apiUrl;
        }

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey;
        }

        public int getConnectTimeoutMs() {
            return connectTimeoutMs;
        }

        public void setConnectTimeoutMs(int connectTimeoutMs) {
            this.connectTimeoutMs = connectTimeoutMs;
        }

        public int getRequestTimeoutMs() {
            return requestTimeoutMs;
        }

        public void setRequestTimeoutMs(int requestTimeoutMs) {
            this.requestTimeoutMs = requestTimeoutMs;
        }

        public String getJavaCompiler() {
            return javaCompiler;
        }

        public void setJavaCompiler(String javaCompiler) {
            this.javaCompiler = javaCompiler;
        }

        public String getPythonCompiler() {
            return pythonCompiler;
        }

        public void setPythonCompiler(String pythonCompiler) {
            this.pythonCompiler = pythonCompiler;
        }

        public String getCCompiler() {
            return cCompiler;
        }

        public void setCCompiler(String cCompiler) {
            this.cCompiler = cCompiler;
        }

        public String getCppCompiler() {
            return cppCompiler;
        }

        public void setCppCompiler(String cppCompiler) {
            this.cppCompiler = cppCompiler;
        }
    }

    public WebRtc getWebrtc() {
        return webrtc;
    }

    public void setWebrtc(WebRtc webrtc) {
        this.webrtc = webrtc;
    }

    public static class WebRtc {
        private String stunUrls = "stun:stun.l.google.com:19302";
        private String turnUrl = "";
        private String turnUsername = "";
        private String turnCredential = "";
        private String mode = "mesh";
        private int maxMeshParticipants = 6;
        private String livekitUrl = "";

        public String getStunUrls() {
            return stunUrls;
        }

        public void setStunUrls(String stunUrls) {
            this.stunUrls = stunUrls;
        }

        public String getTurnUrl() {
            return turnUrl;
        }

        public void setTurnUrl(String turnUrl) {
            this.turnUrl = turnUrl;
        }

        public String getTurnUsername() {
            return turnUsername;
        }

        public void setTurnUsername(String turnUsername) {
            this.turnUsername = turnUsername;
        }

        public String getTurnCredential() {
            return turnCredential;
        }

        public void setTurnCredential(String turnCredential) {
            this.turnCredential = turnCredential;
        }

        public String getMode() {
            return mode;
        }

        public void setMode(String mode) {
            this.mode = mode;
        }

        public int getMaxMeshParticipants() {
            return maxMeshParticipants;
        }

        public void setMaxMeshParticipants(int maxMeshParticipants) {
            this.maxMeshParticipants = maxMeshParticipants;
        }

        public String getLivekitUrl() {
            return livekitUrl;
        }

        public void setLivekitUrl(String livekitUrl) {
            this.livekitUrl = livekitUrl;
        }
    }

    public Ai getAi() {
        return ai;
    }

    public void setAi(Ai ai) {
        this.ai = ai;
    }

    public static class Ai {
        private String provider = "mock";
        private String apiKey = "";
        private String apiUrl = "";
        private String model = "";
        private int connectTimeoutMs = 5000;
        private int requestTimeoutMs = 30000;
        private int maxCodeBytes = 32768;
        private int maxPromptBytes = 8192;
        private int rateLimitPerMinute = 15;

        public String getProvider() {
            return provider;
        }

        public void setProvider(String provider) {
            this.provider = provider;
        }

        public String getApiKey() {
            return apiKey;
        }

        public void setApiKey(String apiKey) {
            this.apiKey = apiKey;
        }

        public String getApiUrl() {
            return apiUrl;
        }

        public void setApiUrl(String apiUrl) {
            this.apiUrl = apiUrl;
        }

        public String getModel() {
            return model;
        }

        public void setModel(String model) {
            this.model = model;
        }

        public int getConnectTimeoutMs() {
            return connectTimeoutMs;
        }

        public void setConnectTimeoutMs(int connectTimeoutMs) {
            this.connectTimeoutMs = connectTimeoutMs;
        }

        public int getRequestTimeoutMs() {
            return requestTimeoutMs;
        }

        public void setRequestTimeoutMs(int requestTimeoutMs) {
            this.requestTimeoutMs = requestTimeoutMs;
        }

        public int getMaxCodeBytes() {
            return maxCodeBytes;
        }

        public void setMaxCodeBytes(int maxCodeBytes) {
            this.maxCodeBytes = maxCodeBytes;
        }

        public int getMaxPromptBytes() {
            return maxPromptBytes;
        }

        public void setMaxPromptBytes(int maxPromptBytes) {
            this.maxPromptBytes = maxPromptBytes;
        }

        public int getRateLimitPerMinute() {
            return rateLimitPerMinute;
        }

        public void setRateLimitPerMinute(int rateLimitPerMinute) {
            this.rateLimitPerMinute = rateLimitPerMinute;
        }
    }

    public GitHub getGithub() {
        return github;
    }

    public void setGithub(GitHub github) {
        this.github = github;
    }

    public static class GitHub {
        private String clientId = "";
        private String clientSecret = "";
        private String oauthBaseUrl = "https://github.com";
        private String apiBaseUrl = "https://api.github.com";
        private String redirectUri = "http://localhost:5173/github/callback";
        private String scopes = "repo";
        private String tokenEncryptionKey = "";
        private int connectTimeoutMs = 5000;
        private int requestTimeoutMs = 15000;
        private int maxImportFiles = 250;
        private int maxFileBytes = 524288;

        public String getClientId() {
            return clientId;
        }

        public void setClientId(String clientId) {
            this.clientId = clientId;
        }

        public String getClientSecret() {
            return clientSecret;
        }

        public void setClientSecret(String clientSecret) {
            this.clientSecret = clientSecret;
        }

        public String getOauthBaseUrl() {
            return oauthBaseUrl;
        }

        public void setOauthBaseUrl(String oauthBaseUrl) {
            this.oauthBaseUrl = oauthBaseUrl;
        }

        public String getApiBaseUrl() {
            return apiBaseUrl;
        }

        public void setApiBaseUrl(String apiBaseUrl) {
            this.apiBaseUrl = apiBaseUrl;
        }

        public String getRedirectUri() {
            return redirectUri;
        }

        public void setRedirectUri(String redirectUri) {
            this.redirectUri = redirectUri;
        }

        public String getScopes() {
            return scopes;
        }

        public void setScopes(String scopes) {
            this.scopes = scopes;
        }

        public String getTokenEncryptionKey() {
            return tokenEncryptionKey;
        }

        public void setTokenEncryptionKey(String tokenEncryptionKey) {
            this.tokenEncryptionKey = tokenEncryptionKey;
        }

        public int getConnectTimeoutMs() {
            return connectTimeoutMs;
        }

        public void setConnectTimeoutMs(int connectTimeoutMs) {
            this.connectTimeoutMs = connectTimeoutMs;
        }

        public int getRequestTimeoutMs() {
            return requestTimeoutMs;
        }

        public void setRequestTimeoutMs(int requestTimeoutMs) {
            this.requestTimeoutMs = requestTimeoutMs;
        }

        public int getMaxImportFiles() {
            return maxImportFiles;
        }

        public void setMaxImportFiles(int maxImportFiles) {
            this.maxImportFiles = maxImportFiles;
        }

        public int getMaxFileBytes() {
            return maxFileBytes;
        }

        public void setMaxFileBytes(int maxFileBytes) {
            this.maxFileBytes = maxFileBytes;
        }
    }
}
