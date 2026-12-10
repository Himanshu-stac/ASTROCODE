package com.devsync.auth.security;

import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(JwtAuthenticationFilter.class);
    public static final String AUTH_ERROR_ATTR = "devsync.auth.error";

    private final JwtService jwtService;
    private final DevSyncUserDetailsService userDetailsService;

    public JwtAuthenticationFilter(JwtService jwtService, DevSyncUserDetailsService userDetailsService) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = header.substring(7).trim();
        if (token.isEmpty()) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            var claims = jwtService.parseAndValidate(token);
            UUID userId = jwtService.extractUserId(claims);
            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                DevSyncUserDetails userDetails = userDetailsService.loadUserById(userId);
                if (userDetails.isEnabled()
                    && jwtService.isTokenVersionCurrent(claims, userDetails.getTokenVersion())) {
                    UsernamePasswordAuthenticationToken authentication =
                        new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities()
                        );
                    authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authentication);
                }
            }
        } catch (ExpiredJwtException ex) {
            log.debug("Expired JWT token for path {}", request.getRequestURI());
            request.setAttribute(AUTH_ERROR_ATTR, "Access token has expired");
        } catch (JwtException | IllegalArgumentException ex) {
            log.debug("Invalid JWT token for path {}: {}", request.getRequestURI(), ex.getMessage());
            request.setAttribute(AUTH_ERROR_ATTR, "Invalid access token");
        }

        filterChain.doFilter(request, response);
    }
}
