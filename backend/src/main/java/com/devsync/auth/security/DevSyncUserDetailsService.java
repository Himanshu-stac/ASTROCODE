package com.devsync.auth.security;

import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import java.util.UUID;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class DevSyncUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    public DevSyncUserDetailsService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {
        User user = userRepository.findByEmailIgnoreCase(identifier)
            .or(() -> userRepository.findByUsernameIgnoreCase(identifier))
            .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        return new DevSyncUserDetails(user);
    }

    public DevSyncUserDetails loadUserById(UUID userId) {
        User user = userRepository.findById(userId)
            .orElseThrow(() -> new UsernameNotFoundException("User not found"));
        return new DevSyncUserDetails(user);
    }
}
