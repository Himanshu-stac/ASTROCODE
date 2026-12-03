package com.devsync.security;

import com.devsync.auth.model.Role;
import com.devsync.auth.model.RoleName;
import com.devsync.auth.model.User;
import com.devsync.auth.security.JwtService;
import com.devsync.common.config.AppProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class JwtAndSecurityUnitTest {

    @Test
    void rejectsShortOrDefaultSecretInProductionProfile() {
        Environment prodEnv = mock(Environment.class);
        when(prodEnv.acceptsProfiles(any(Profiles.class))).thenReturn(true);

        AppProperties shortProps = new AppProperties();
        shortProps.getJwt().setSecret("too-short-secret");
        assertThatThrownBy(() -> new JwtService(shortProps, prodEnv))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("at least 32 bytes");

        AppProperties defaultProps = new AppProperties();
        defaultProps.getJwt().setSecret(
            "devsync-local-dev-secret-key-please-override-in-prod-at-least-64-bytes-long!!"
        );
        assertThatThrownBy(() -> new JwtService(defaultProps, prodEnv))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("Production profile requires overriding JWT_SECRET");

        AppProperties strongProps = new AppProperties();
        strongProps.getJwt().setSecret(
            "9f3c7e1a5b2d8f0c4e6a1b3d5f7c9e0a2b4d6f8a0c2e4b6d8f1a3c5e7b9d0f2a"
        );
        JwtService jwtService = new JwtService(strongProps, prodEnv);

        User user = new User("secuser", "sec@devsync.dev", "hash", "Security User");
        UUID userId = UUID.randomUUID();
        ReflectionTestUtils.setField(user, "id", userId);
        Role role = new Role(RoleName.USER, "Standard user role");
        user.addRole(role);

        String token = jwtService.generateAccessToken(user);
        Claims claims = jwtService.parseClaims(token);
        assertThat(claims.getSubject()).isEqualTo(userId.toString());
        assertThat(claims.get("username", String.class)).isEqualTo("secuser");

        // Tampered signature must be rejected
        String tampered = token.substring(0, token.length() - 4) + "AAAA";
        assertThatThrownBy(() -> jwtService.parseClaims(tampered))
            .isInstanceOf(JwtException.class);
    }
}
