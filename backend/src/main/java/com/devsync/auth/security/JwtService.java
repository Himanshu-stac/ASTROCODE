package com.devsync.auth.security;

import com.devsync.auth.model.User;
import com.devsync.common.config.AppProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

    private static final String DEV_DEFAULT_SECRET =
        "devsync-local-dev-secret-key-please-override-in-prod-at-least-64-bytes-long!!";

    private final SecretKey signingKey;
    private final long accessExpirationMs;

    public JwtService(AppProperties appProperties, Environment environment) {
        String secret = appProperties.getJwt().getSecret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("app.jwt.secret must be at least 32 bytes long");
        }
        if (environment != null && environment.acceptsProfiles(Profiles.of("prod"))
            && (secret.equals(DEV_DEFAULT_SECRET) || secret.startsWith("change-me"))) {
            throw new IllegalStateException(
                "Production profile requires overriding JWT_SECRET with a unique cryptographic secret"
            );
        }
        this.signingKey = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessExpirationMs = appProperties.getJwt().getAccessExpirationMs();
    }

    public String generateAccessToken(User user) {
        return generateAccessToken(user, accessExpirationMs);
    }

    public String generateAccessToken(User user, long expirationMs) {
        Date now = new Date();
        Date expiry = new Date(now.getTime() + expirationMs);
        List<String> roles = user.getRoles().stream()
            .map(r -> r.getName().name())
            .toList();

        return Jwts.builder()
            .subject(user.getId().toString())
            .claim("username", user.getUsername())
            .claim("email", user.getEmail())
            .claim("roles", roles)
            .claim("tokenVersion", user.getTokenVersion())
            .issuedAt(now)
            .expiration(expiry)
            .signWith(signingKey)
            .compact();
    }

    public Claims parseAndValidate(String token) {
        return Jwts.parser()
            .verifyWith(signingKey)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    public UUID extractUserId(Claims claims) {
        return UUID.fromString(claims.getSubject());
    }

    public long extractTokenVersion(Claims claims) {
        Object value = claims.get("tokenVersion");
        if (value instanceof Number num) {
            return num.longValue();
        }
        return 0L;
    }

    public boolean isTokenVersionCurrent(Claims claims, long currentTokenVersion) {
        return extractTokenVersion(claims) == currentTokenVersion;
    }

    public Claims parseClaims(String token) {
        return Jwts.parser()
            .verifyWith(signingKey)
            .build()
            .parseSignedClaims(token)
            .getPayload();
    }

    public UUID extractUserId(String token) {
        return UUID.fromString(parseClaims(token).getSubject());
    }

    public long getAccessExpirationMs() {
        return accessExpirationMs;
    }
}
