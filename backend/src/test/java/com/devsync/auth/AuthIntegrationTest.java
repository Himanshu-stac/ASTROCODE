package com.devsync.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.devsync.auth.dto.LoginRequest;
import com.devsync.auth.dto.RegisterRequest;
import com.devsync.auth.dto.UpdateProfileRequest;
import com.devsync.auth.model.Role;
import com.devsync.auth.model.RoleName;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.RoleRepository;
import com.devsync.auth.repository.UserRepository;
import com.devsync.auth.security.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AuthIntegrationTest {

    private static final String REFRESH_COOKIE = "devsync_refresh";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private RoleRepository roleRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtService jwtService;

    @Test
    void successfulRegistrationHashesPasswordAndIssuesTokens() throws Exception {
        RegisterRequest req = new RegisterRequest(
            "alice_dev",
            "alice@devsync.dev",
            "StrongPass123",
            "Alice Mercer"
        );

        MvcResult result = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(req)))
            .andExpect(status().isCreated())
            .andExpect(cookie().exists(REFRESH_COOKIE))
            .andExpect(cookie().httpOnly(REFRESH_COOKIE, true))
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.tokenType").value("Bearer"))
            .andExpect(jsonPath("$.refreshToken").doesNotExist())
            .andExpect(jsonPath("$.user.username").value("alice_dev"))
            .andExpect(jsonPath("$.user.email").value("alice@devsync.dev"))
            .andExpect(jsonPath("$.user.roles[0]").value("USER"))
            .andReturn();

        User saved = userRepository.findByEmailIgnoreCase("alice@devsync.dev").orElseThrow();
        assertThat(saved.getPasswordHash()).isNotEqualTo("StrongPass123");
        assertThat(passwordEncoder.matches("StrongPass123", saved.getPasswordHash())).isTrue();

        Cookie refreshCookie = result.getResponse().getCookie(REFRESH_COOKIE);
        assertThat(refreshCookie).isNotNull();
        assertThat(refreshCookie.getValue()).isNotBlank();
    }

    @Test
    void duplicateEmailOrUsernameReturnsConflict() throws Exception {
        RegisterRequest first = new RegisterRequest(
            "bob_dev",
            "bob@devsync.dev",
            "StrongPass123",
            "Bob Builder"
        );
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(first)))
            .andExpect(status().isCreated());

        RegisterRequest dupEmail = new RegisterRequest(
            "bob_other",
            "BOB@devsync.dev",
            "StrongPass123",
            "Bob Two"
        );
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(dupEmail)))
            .andExpect(status().isConflict());

        RegisterRequest dupUsername = new RegisterRequest(
            "BOB_DEV",
            "bob2@devsync.dev",
            "StrongPass123",
            "Bob Three"
        );
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(dupUsername)))
            .andExpect(status().isConflict());
    }

    @Test
    void invalidRegistrationInputReturnsValidationErrors() throws Exception {
        RegisterRequest invalid = new RegisterRequest("ab", "bad-email", "short", "");

        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(invalid)))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.username").exists())
            .andExpect(jsonPath("$.fieldErrors.email").exists())
            .andExpect(jsonPath("$.fieldErrors.password").exists())
            .andExpect(jsonPath("$.fieldErrors.fullName").exists());
    }

    @Test
    void loginWithValidCredentialsAndInvalidPassword() throws Exception {
        RegisterRequest reg = new RegisterRequest(
            "charlie_dev",
            "charlie@devsync.dev",
            "StrongPass123",
            "Charlie Chen"
        );
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(reg)))
            .andExpect(status().isCreated());

        // Login with email
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest("charlie@devsync.dev", "StrongPass123"))))
            .andExpect(status().isOk())
            .andExpect(cookie().exists(REFRESH_COOKIE))
            .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // Login with username
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest("charlie_dev", "StrongPass123"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.username").value("charlie_dev"));

        // Invalid password
        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest("charlie@devsync.dev", "WrongPass999"))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("Invalid credentials"));
    }

    @Test
    void unauthorizedAndExpiredTokenAreRejected() throws Exception {
        // Missing token
        mockMvc.perform(get("/api/users/me"))
            .andExpect(status().isUnauthorized());

        // Register a real user so userId exists, then craft an expired JWT
        RegisterRequest reg = new RegisterRequest(
            "dana_dev",
            "dana@devsync.dev",
            "StrongPass123",
            "Dana Diaz"
        );
        mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(reg)))
            .andExpect(status().isCreated());

        User user = userRepository.findByEmailIgnoreCase("dana@devsync.dev").orElseThrow();
        String expiredToken = jwtService.generateAccessToken(user, -5_000L);

        mockMvc.perform(get("/api/users/me")
                .header("Authorization", "Bearer " + expiredToken))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("Access token has expired"));
    }

    @Test
    void roleBasedAuthorizationEnforcesAdminAccess() throws Exception {
        RegisterRequest reg = new RegisterRequest(
            "eve_user",
            "eve@devsync.dev",
            "StrongPass123",
            "Eve User"
        );
        MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(reg)))
            .andExpect(status().isCreated())
            .andReturn();

        String userToken = extractAccessToken(regResult);

        mockMvc.perform(get("/api/users/admin/check")
                .header("Authorization", "Bearer " + userToken))
            .andExpect(status().isForbidden());

        // Create an admin user and verify access
        Role adminRole = roleRepository.findByName(RoleName.ADMIN).orElseThrow();
        User admin = new User("root_admin", "admin@devsync.dev", passwordEncoder.encode("AdminPass123"), "Root Admin");
        admin.addRole(adminRole);
        userRepository.saveAndFlush(admin);

        MvcResult adminLogin = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest("admin@devsync.dev", "AdminPass123"))))
            .andExpect(status().isOk())
            .andReturn();

        String adminToken = extractAccessToken(adminLogin);

        mockMvc.perform(get("/api/users/admin/check")
                .header("Authorization", "Bearer " + adminToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("ADMIN_ACCESS_GRANTED"));
    }

    @Test
    void refreshTokenRotatesAndLogoutRevokesSession() throws Exception {
        RegisterRequest reg = new RegisterRequest(
            "frank_dev",
            "frank@devsync.dev",
            "StrongPass123",
            "Frank Foster"
        );
        MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(reg)))
            .andExpect(status().isCreated())
            .andReturn();

        Cookie initialCookie = regResult.getResponse().getCookie(REFRESH_COOKIE);
        assertThat(initialCookie).isNotNull();

        // Rotate refresh token
        MvcResult refreshResult = mockMvc.perform(post("/api/auth/refresh")
                .cookie(initialCookie))
            .andExpect(status().isOk())
            .andExpect(cookie().exists(REFRESH_COOKIE))
            .andExpect(jsonPath("$.accessToken").isNotEmpty())
            .andReturn();

        Cookie rotatedCookie = refreshResult.getResponse().getCookie(REFRESH_COOKIE);
        assertThat(rotatedCookie).isNotNull();
        assertThat(rotatedCookie.getValue()).isNotEqualTo(initialCookie.getValue());

        // Reusing old token fails AND revokes the rotated token as well (reuse detection)
        mockMvc.perform(post("/api/auth/refresh")
                .cookie(initialCookie))
            .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/refresh")
                .cookie(rotatedCookie))
            .andExpect(status().isUnauthorized());

        // Login again and test logout revocation
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new LoginRequest("frank@devsync.dev", "StrongPass123"))))
            .andExpect(status().isOk())
            .andReturn();

        Cookie activeCookie = loginResult.getResponse().getCookie(REFRESH_COOKIE);
        assertThat(activeCookie).isNotNull();

        mockMvc.perform(post("/api/auth/logout")
                .cookie(activeCookie))
            .andExpect(status().isNoContent())
            .andExpect(cookie().maxAge(REFRESH_COOKIE, 0));

        mockMvc.perform(post("/api/auth/refresh")
                .cookie(activeCookie))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void twoDistinctAccountsMaintainIsolatedProfiles() throws Exception {
        MvcResult resA = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new RegisterRequest(
                    "dev_one", "one@devsync.dev", "PassOne123", "Developer One"
                ))))
            .andExpect(status().isCreated())
            .andReturn();

        MvcResult resB = mockMvc.perform(post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new RegisterRequest(
                    "dev_two", "two@devsync.dev", "PassTwo123", "Developer Two"
                ))))
            .andExpect(status().isCreated())
            .andReturn();

        String tokenA = extractAccessToken(resA);
        String tokenB = extractAccessToken(resB);

        mockMvc.perform(put("/api/users/me")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(new UpdateProfileRequest(
                    "Developer One Updated",
                    "dev_one",
                    "Systems engineer",
                    "https://example.com/one.png"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.fullName").value("Developer One Updated"))
            .andExpect(jsonPath("$.bio").value("Systems engineer"));

        mockMvc.perform(get("/api/users/me")
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("dev_two"))
            .andExpect(jsonPath("$.email").value("two@devsync.dev"))
            .andExpect(jsonPath("$.fullName").value("Developer Two"));
    }

    private String extractAccessToken(MvcResult result) throws Exception {
        JsonNode node = objectMapper.readTree(result.getResponse().getContentAsString());
        return node.get("accessToken").asText();
    }
}
