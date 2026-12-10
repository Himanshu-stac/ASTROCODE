package com.devsync.auth.security;

import com.devsync.auth.model.User;
import java.util.Collection;
import java.util.UUID;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

public class DevSyncUserDetails implements UserDetails {

    private final UUID id;
    private final String username;
    private final String email;
    private final String passwordHash;
    private final boolean enabled;
    private final boolean emailVerified;
    private final boolean verificationRequired;
    private final long tokenVersion;
    private final Collection<? extends GrantedAuthority> authorities;

    public DevSyncUserDetails(User user) {
        this.id = user.getId();
        this.username = user.getUsername();
        this.email = user.getEmail();
        this.passwordHash = user.getPasswordHash();
        this.enabled = user.isEnabled();
        this.emailVerified = user.isEmailVerified();
        this.verificationRequired = user.isVerificationRequired();
        this.tokenVersion = user.getTokenVersion();
        this.authorities = user.getRoles().stream()
            .map(role -> new SimpleGrantedAuthority("ROLE_" + role.getName().name()))
            .toList();
    }

    public UUID getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return authorities;
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return username;
    }

    @Override
    public boolean isEnabled() {
        return enabled;
    }

    public boolean isEmailVerified() {
        return emailVerified;
    }

    public boolean isVerificationRequired() {
        return verificationRequired;
    }

    public boolean requiresVerification() {
        return verificationRequired && !emailVerified;
    }

    public long getTokenVersion() {
        return tokenVersion;
    }
}
