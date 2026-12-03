package com.devsync.common.web;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.devsync.auth.security.DevSyncUserDetailsService;
import com.devsync.auth.security.JwtAuthenticationFilter;
import com.devsync.auth.security.JwtService;
import com.devsync.auth.security.RestAccessDeniedHandler;
import com.devsync.auth.security.RestAuthenticationEntryPoint;
import com.devsync.common.config.AppProperties;
import com.devsync.common.config.CorsConfig;
import com.devsync.common.config.SecurityConfig;
import com.devsync.common.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(HealthController.class)
@Import({
    SecurityConfig.class,
    CorsConfig.class,
    AppProperties.class,
    GlobalExceptionHandler.class,
    JwtAuthenticationFilter.class,
    RestAuthenticationEntryPoint.class,
    RestAccessDeniedHandler.class
})
class HealthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private JwtService jwtService;

    @MockitoBean
    private DevSyncUserDetailsService userDetailsService;

    @Test
    void healthEndpointReturnsUpWhenDatabaseIsReachable() throws Exception {
        when(jdbcTemplate.queryForObject("SELECT 1", Integer.class)).thenReturn(1);

        mockMvc.perform(get("/api/health"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("UP"))
            .andExpect(jsonPath("$.service").value("astrocode-backend"))
            .andExpect(jsonPath("$.database").value("UP"))
            .andExpect(jsonPath("$.version").value("0.1.0"));
    }

    @Test
    void healthEndpointReturnsServiceUnavailableWhenDatabaseFails() throws Exception {
        when(jdbcTemplate.queryForObject("SELECT 1", Integer.class))
            .thenThrow(new DataAccessResourceFailureException("Connection refused"));

        mockMvc.perform(get("/api/health"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.status").value("DOWN"))
            .andExpect(jsonPath("$.database").value("DOWN"));
    }

    @Test
    void protectedEndpointRejectsUnauthenticatedRequestsWithUnauthorized() throws Exception {
        mockMvc.perform(get("/api/projects"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.status").value(401));
    }
}
