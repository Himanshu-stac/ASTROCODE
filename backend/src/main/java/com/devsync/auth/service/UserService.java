package com.devsync.auth.service;

import com.devsync.auth.dto.PublicUserResponse;
import com.devsync.auth.dto.UpdateProfileRequest;
import com.devsync.auth.dto.UserProfileResponse;
import com.devsync.auth.model.User;
import com.devsync.auth.repository.UserRepository;
import com.devsync.common.exception.ConflictException;
import com.devsync.common.exception.ResourceNotFoundException;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class UserService {

    private final UserRepository userRepository;

    public UserService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getCurrentUser(UUID userId) {
        User user = findUserOrThrow(userId);
        return UserProfileResponse.from(user);
    }

    @Transactional
    public UserProfileResponse updateCurrentUser(UUID userId, UpdateProfileRequest request) {
        User user = findUserOrThrow(userId);
        String nextUsername = request.username().trim();

        if (!user.getUsername().equalsIgnoreCase(nextUsername)
            && userRepository.existsByUsernameIgnoreCase(nextUsername)) {
            throw new ConflictException("This username is already taken");
        }

        user.setFullName(request.fullName().trim());
        user.setUsername(nextUsername);
        user.setBio(trimToNull(request.bio()));
        user.setAvatarUrl(trimToNull(request.avatarUrl()));

        User updated = userRepository.save(user);
        return UserProfileResponse.from(updated);
    }

    @Transactional(readOnly = true)
    public PublicUserResponse getUserById(UUID userId) {
        return PublicUserResponse.from(findUserOrThrow(userId));
    }

    private User findUserOrThrow(UUID userId) {
        return userRepository.findById(userId)
            .orElseThrow(() -> new ResourceNotFoundException("User not found"));
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
