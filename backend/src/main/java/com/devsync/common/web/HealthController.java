package com.devsync.common.web;

import com.devsync.common.config.AppProperties;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/health")
public class HealthController {

    private static final Logger log = LoggerFactory.getLogger(HealthController.class);

    private final JdbcTemplate jdbcTemplate;
    private final AppProperties appProperties;

    public HealthController(JdbcTemplate jdbcTemplate, AppProperties appProperties) {
        this.jdbcTemplate = jdbcTemplate;
        this.appProperties = appProperties;
    }

    @GetMapping
    public ResponseEntity<HealthResponse> checkHealth() {
        boolean dbUp = isDatabaseReachable();
        String overallStatus = dbUp ? "UP" : "DOWN";
        String dbStatus = dbUp ? "UP" : "DOWN";

        HealthResponse response = new HealthResponse(
            overallStatus,
            "astrocode-backend",
            appProperties.getVersion(),
            dbStatus,
            Instant.now()
        );

        HttpStatus status = dbUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
        return ResponseEntity.status(status).body(response);
    }

    private boolean isDatabaseReachable() {
        try {
            Integer result = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            return result != null && result == 1;
        } catch (Exception ex) {
            log.warn("Database connectivity check failed: {}", ex.getMessage());
            return false;
        }
    }
}
