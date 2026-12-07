package com.example.Code.Architect.service;

import com.example.Code.Architect.dto.request.LoginRequest;
import com.example.Code.Architect.dto.request.RegisterRequest;
import com.example.Code.Architect.entity.AuthToken;
import com.example.Code.Architect.entity.User;
import com.example.Code.Architect.repository.AuthTokenRepository;
import com.example.Code.Architect.repository.UserRepository;
import com.example.Code.Architect.security.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class UserServiceTest {

    private UserRepository users;
    private AuthTokenRepository tokens;
    private MailService mail;
    private UserService service;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();

    @BeforeEach
    void setUp() {
        users = mock(UserRepository.class);
        tokens = mock(AuthTokenRepository.class);
        mail = mock(MailService.class);
        JwtService jwt = new JwtService("test-secret-test-secret-test-secret-123");
        service = new UserService(users, tokens, encoder, jwt, mail, "http://localhost:5173/",
                mock(com.example.Code.Architect.security.CredentialEncryptionService.class),
                new com.example.Code.Architect.security.TotpService(), true);
        when(tokens.findTopByUserIdAndTypeOrderByCreatedAtDesc(any(), any())).thenReturn(Optional.empty());
    }

    private User user(boolean verified, String password) {
        User user = new User();
        user.setId(1L);
        user.setEmail("a@example.com");
        user.setName("A");
        user.setPassword(encoder.encode(password));
        user.setEmailVerified(verified);
        return user;
    }

    @Test
    void registerRejectsWeakPasswordAndSendsVerificationOtherwise() {
        RegisterRequest weak = new RegisterRequest();
        weak.setName("A");
        weak.setEmail("a@example.com");
        weak.setPassword("allletters");
        assertThrows(ResponseStatusException.class, () -> service.registerUser(weak));

        RegisterRequest ok = new RegisterRequest();
        ok.setName("A");
        ok.setEmail("A@Example.com ");
        ok.setPassword("abc12345");
        when(users.findByEmail("a@example.com")).thenReturn(Optional.empty());
        service.registerUser(ok);

        verify(users).save(argThat(u -> !u.isEmailVerified() && u.getEmail().equals("a@example.com")));
        verify(mail).send(eq("a@example.com"), anyString(), contains("/verify-email?token="));
    }

    @Test
    void loginBlockedUntilVerified_andLegacyNullCountsAsVerified() {
        LoginRequest login = new LoginRequest();
        login.setEmail("a@example.com");
        login.setPassword("abc12345");

        when(users.findByEmail("a@example.com")).thenReturn(Optional.of(user(false, "abc12345")));
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.loginUser(login));
        assertTrue(ex.getReason().startsWith(UserService.EMAIL_NOT_VERIFIED));

        User legacy = user(true, "abc12345");
        legacy.setEmailVerified(null);
        when(users.findByEmail("a@example.com")).thenReturn(Optional.of(legacy));
        assertNotNull(service.loginUser(login));
    }

    @Test
    void loginIsThrottledAfterRepeatedFailures() {
        LoginRequest bad = new LoginRequest();
        bad.setEmail("a@example.com");
        bad.setPassword("wrong-password1");
        when(users.findByEmail("a@example.com")).thenReturn(Optional.of(user(true, "abc12345")));

        for (int i = 0; i < 5; i++) {
            ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.loginUser(bad));
            assertEquals(401, ex.getStatusCode().value());
        }
        ResponseStatusException locked = assertThrows(ResponseStatusException.class, () -> service.loginUser(bad));
        assertEquals(429, locked.getStatusCode().value());
    }

    @Test
    void resetTokenIsSingleUseAndExpires() {
        AuthToken used = new AuthToken();
        used.setUser(user(true, "abc12345"));
        used.setExpiresAt(Instant.now().plusSeconds(600));
        used.setUsedAt(Instant.now());
        when(tokens.findByTokenHashAndType(anyString(), eq(AuthToken.Type.RESET_PASSWORD))).thenReturn(Optional.of(used));
        assertThrows(ResponseStatusException.class, () -> service.resetPassword("raw-token", "newpass123"));

        AuthToken expired = new AuthToken();
        expired.setUser(user(true, "abc12345"));
        expired.setExpiresAt(Instant.now().minusSeconds(1));
        when(tokens.findByTokenHashAndType(anyString(), eq(AuthToken.Type.RESET_PASSWORD))).thenReturn(Optional.of(expired));
        assertThrows(ResponseStatusException.class, () -> service.resetPassword("raw-token", "newpass123"));
    }

    @Test
    void changePasswordChecksCurrentAndRevokesOldSessions() {
        User user = user(true, "abc12345");
        when(users.findById(1L)).thenReturn(Optional.of(user));

        assertThrows(ResponseStatusException.class, () -> service.changePassword(1L, "wrong", "newpass123"));
        assertThrows(ResponseStatusException.class, () -> service.changePassword(1L, "abc12345", "abc12345"));

        String token = service.changePassword(1L, "abc12345", "newpass123");
        assertNotNull(token);
        assertNotNull(user.getPasswordChangedAt());
        assertTrue(encoder.matches("newpass123", user.getPassword()));
    }
}
