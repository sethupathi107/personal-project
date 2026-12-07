package com.example.Code.Architect.service;

import com.example.Code.Architect.dto.request.LoginRequest;
import com.example.Code.Architect.dto.request.RegisterRequest;
import com.example.Code.Architect.entity.AuthToken;
import com.example.Code.Architect.entity.User;
import com.example.Code.Architect.repository.AuthTokenRepository;
import com.example.Code.Architect.repository.UserRepository;
import com.example.Code.Architect.security.CredentialEncryptionService;
import com.example.Code.Architect.security.JwtService;
import com.example.Code.Architect.security.TotpService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Deque;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@Service
public class UserService {

    public static final String EMAIL_NOT_VERIFIED = "ERR_EMAIL_NOT_VERIFIED";

    private static final Duration VERIFY_TTL = Duration.ofHours(24);
    private static final Duration RESET_TTL = Duration.ofMinutes(30);
    // Minimum gap between two emails of the same type to the same account.
    private static final Duration RESEND_COOLDOWN = Duration.ofSeconds(60);

    // 8-128 chars, at least one letter and one digit.
    private static final Pattern PASSWORD_POLICY =
            Pattern.compile("^(?=.*[A-Za-z])(?=.*\\d).{8,128}$");

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final AuthTokenRepository tokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final MailService mailService;
    private final String frontendUrl;
    private final CredentialEncryptionService encryption;
    private final TotpService totp;
    // Off by default: new accounts can sign in right away (no email verification step).
    private final boolean verificationRequired;

    private static final long CHALLENGE_TTL_MS = 5 * 60_000L;
    private static final int MAX_FAILURES = 5;
    private static final long FAILURE_WINDOW_MS = 15 * 60_000L;
    // shortcut: in-memory throttling assumes a single backend instance; move to Redis when scaling out.
    private final Map<String, Deque<Long>> failures = new ConcurrentHashMap<>();

    public UserService(
            UserRepository userRepository,
            AuthTokenRepository tokenRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            MailService mailService,
            @Value("${codearchitect.frontend-url:http://localhost:5173}") String frontendUrl,
            CredentialEncryptionService encryption,
            TotpService totp,
            @Value("${codearchitect.auth.email-verification-required:false}") boolean verificationRequired) {

        this.verificationRequired = verificationRequired;

        this.encryption = encryption;
        this.totp = totp;
        this.userRepository = userRepository;
        this.tokenRepository = tokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.mailService = mailService;
        this.frontendUrl = frontendUrl.replaceAll("/+$", "");
    }

    // =========================================================
    // REGISTER / LOGIN
    // =========================================================

    @Transactional
    public String registerUser(RegisterRequest request) {

        String email = normalizeEmail(request.getEmail());
        validatePassword(request.getPassword());

        Optional<User> existing = userRepository.findByEmail(email);

        if (existing.isPresent()) {
            User user = existing.get();
            // Re-registering an unverified address resends the link instead of failing,
            // so a typo'd first attempt or a lost email is recoverable.
            if (verificationRequired && !user.isEmailVerified()) {
                // Latest registrant's details win; earlier links are invalidated by sendVerification,
                // and the new link only reaches the mailbox owner.
                user.setName(request.getName().trim());
                user.setPassword(passwordEncoder.encode(request.getPassword()));
                user.setPasswordChangedAt(Instant.now());
                userRepository.save(user);
                sendVerification(user, true);
                return "Verification email sent. Check your inbox to activate your account.";
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered");
        }

        User user = new User();
        user.setName(request.getName().trim());
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setEmailVerified(!verificationRequired);
        user.setPasswordChangedAt(Instant.now());

        userRepository.save(user);
        if (!verificationRequired) {
            return "Registration successful. You can now sign in.";
        }
        sendVerification(user, false);

        return "Registration successful. Check your inbox to verify your email.";
    }

    public boolean isVerificationRequired() {
        return verificationRequired;
    }

    /** Returns a JWT string, or {twoFactorRequired, challengeToken} when 2FA is on. */
    @Transactional(readOnly = true)
    public Object loginUser(LoginRequest request) {

        String email = normalizeEmail(request.getEmail());
        throttle(email);

        User user = userRepository.findByEmail(email).orElse(null);

        if (user == null || !passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            recordFailure(email);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        failures.remove(email);

        if (verificationRequired && !user.isEmailVerified()) {
            // Reason string is matched by GlobalExceptionHandler to set the error code.
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, EMAIL_NOT_VERIFIED
                    + ":Please verify your email address before signing in.");
        }

        return issueLogin(user);
    }

    /** Final step of every login (password or OAuth). */
    public Object issueLogin(User user) {
        if (user.isTotpEnabled()) {
            Map<String, Object> challenge = new LinkedHashMap<>();
            challenge.put("twoFactorRequired", true);
            challenge.put("challengeToken", jwtService.generatePurposeToken(user.getEmail(), "2fa", CHALLENGE_TTL_MS));
            return challenge;
        }
        return jwtService.generateToken(user.getEmail());
    }

    @Transactional
    public String completeTwoFactor(String challengeToken, String code) {
        String email = challengeToken == null ? null : jwtService.verifyPurposeToken(challengeToken, "2fa");
        if (email == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Your sign-in session expired. Log in again.");
        }
        String key = "2fa:" + email;
        throttle(key);

        User user = userRepository.findByEmail(email)
                .filter(User::isTotpEnabled)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Log in again."));

        if (!verifySecondFactor(user, code)) {
            recordFailure(key);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid authentication code.");
        }
        failures.remove(key);
        return jwtService.generateToken(user.getEmail());
    }

    // =========================================================
    // TWO-FACTOR MANAGEMENT
    // =========================================================

    @Transactional
    public Map<String, String> setupTwoFactor(Long userId) {
        User user = requireUser(userId);
        if (user.isTotpEnabled()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Two-factor authentication is already enabled.");
        }
        String secret = totp.newSecret();
        user.setTotpSecret(encryption.encrypt(secret));
        userRepository.save(user);
        return Map.of("secret", secret, "otpauthUri", totp.otpauthUri(secret, user.getEmail()));
    }

    /** Confirms the authenticator app works, enables 2FA and returns one-time recovery codes. */
    @Transactional
    public List<String> enableTwoFactor(Long userId, String code) {
        User user = requireUser(userId);
        if (user.isTotpEnabled() || user.getTotpSecret() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Start two-factor setup first.");
        }
        if (!totp.verify(encryption.decrypt(user.getTotpSecret()), code)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That code is not valid. Check your device's clock and try again.");
        }

        List<String> codes = new ArrayList<>();
        List<String> hashes = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            byte[] bytes = new byte[5];
            RANDOM.nextBytes(bytes);
            String hex = HexFormat.of().formatHex(bytes);
            String recovery = hex.substring(0, 5) + "-" + hex.substring(5);
            codes.add(recovery);
            hashes.add(sha256(recovery));
        }
        user.setTotpRecoveryCodes(String.join(",", hashes));
        user.setTotpEnabled(true);
        userRepository.save(user);
        return codes;
    }

    @Transactional
    public void disableTwoFactor(Long userId, String password, String code) {
        User user = requireUser(userId);
        if (password == null || !passwordEncoder.matches(password, user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
        }
        if (user.isTotpEnabled() && !verifySecondFactor(user, code)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid authentication code.");
        }
        user.setTotpEnabled(false);
        user.setTotpSecret(null);
        user.setTotpRecoveryCodes(null);
        userRepository.save(user);
    }

    private boolean verifySecondFactor(User user, String code) {
        if (code == null) return false;
        String value = code.trim().toLowerCase();
        if (value.matches("\\d{6}") || value.matches("\\d{3} \\d{3}")) {
            return totp.verify(encryption.decrypt(user.getTotpSecret()), value);
        }
        // Recovery code: single use.
        if (user.getTotpRecoveryCodes() == null) return false;
        String hash = sha256(value);
        List<String> remaining = new ArrayList<>(Arrays.asList(user.getTotpRecoveryCodes().split(",")));
        if (!remaining.remove(hash)) return false;
        user.setTotpRecoveryCodes(String.join(",", remaining));
        userRepository.save(user);
        return true;
    }

    // =========================================================
    // OAUTH
    // =========================================================

    /** Finds the account by provider id, else links by verified email, else creates one. */
    @Transactional
    public Object oauthLogin(String provider, String providerId, String email, String name) {
        boolean github = "github".equals(provider);
        Optional<User> linked = github
                ? userRepository.findByGithubOauthId(providerId)
                : userRepository.findByGoogleOauthId(providerId);

        User user = linked.orElseGet(() -> userRepository.findByEmail(normalizeEmail(email)).orElseGet(() -> {
            User created = new User();
            created.setEmail(normalizeEmail(email));
            created.setName(name == null || name.isBlank() ? email.split("@")[0] : name.trim());
            // Random unusable password; the user can set one through "Forgot password".
            byte[] bytes = new byte[32];
            RANDOM.nextBytes(bytes);
            created.setPassword(passwordEncoder.encode(Base64.getEncoder().encodeToString(bytes)));
            created.setPasswordChangedAt(Instant.now());
            return created;
        }));

        // The provider verified this email address.
        user.setEmailVerified(true);
        if (github) user.setGithubOauthId(providerId);
        else user.setGoogleOauthId(providerId);
        userRepository.save(user);

        return issueLogin(user);
    }

    private User requireUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    private void throttle(String key) {
        Deque<Long> times = failures.get(key);
        if (times == null) return;
        long now = System.currentTimeMillis();
        synchronized (times) {
            while (!times.isEmpty() && now - times.peekFirst() > FAILURE_WINDOW_MS) times.pollFirst();
            if (times.size() >= MAX_FAILURES) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Too many failed attempts. Try again in 15 minutes or reset your password.");
            }
        }
    }

    private void recordFailure(String key) {
        Deque<Long> times = failures.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (times) {
            times.addLast(System.currentTimeMillis());
        }
    }

    // =========================================================
    // EMAIL VERIFICATION
    // =========================================================

    @Transactional
    public String verifyEmail(String rawToken) {
        AuthToken token = consumeToken(rawToken, AuthToken.Type.VERIFY_EMAIL,
                "This verification link is invalid or has expired. Request a new one.");

        User user = token.getUser();
        user.setEmailVerified(true);
        userRepository.save(user);

        return "Email verified. You can now sign in.";
    }

    @Transactional
    public String resendVerification(String rawEmail) {
        // Same response whether or not the account exists (prevents account enumeration).
        userRepository.findByEmail(normalizeEmail(rawEmail))
                .filter(user -> !user.isEmailVerified())
                .ifPresent(user -> sendVerification(user, true));

        return "If the account exists and is not verified, a new verification email has been sent.";
    }

    // =========================================================
    // PASSWORD RESET / CHANGE
    // =========================================================

    @Transactional
    public String forgotPassword(String rawEmail) {
        userRepository.findByEmail(normalizeEmail(rawEmail)).ifPresent(user -> {
            if (inCooldown(user, AuthToken.Type.RESET_PASSWORD)) return;

            String raw = issueToken(user, AuthToken.Type.RESET_PASSWORD, RESET_TTL);
            mailService.send(user.getEmail(), "Reset your Code Architect password",
                    "Hi " + safeName(user) + ",\n\n"
                            + "We received a request to reset your password. This link expires in 30 minutes "
                            + "and can be used once:\n\n"
                            + frontendUrl + "/reset-password?token=" + raw + "\n\n"
                            + "If you did not request this, you can ignore this email; your password will not change.\n\n"
                            + "— Code Architect");
        });

        return "If an account exists for that email, a password reset link has been sent.";
    }

    @Transactional
    public String resetPassword(String rawToken, String newPassword) {
        validatePassword(newPassword);

        AuthToken token = consumeToken(rawToken, AuthToken.Type.RESET_PASSWORD,
                "This reset link is invalid or has expired. Request a new one.");

        User user = token.getUser();
        applyNewPassword(user, newPassword);
        // Clicking a reset link proves mailbox ownership.
        user.setEmailVerified(true);
        userRepository.save(user);

        return "Password updated. Sign in with your new password.";
    }

    /** Returns a fresh JWT so the current session survives; all other sessions are revoked. */
    @Transactional
    public String changePassword(Long userId, String currentPassword, String newPassword) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));

        if (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect");
        }

        validatePassword(newPassword);

        if (passwordEncoder.matches(newPassword, user.getPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "New password must be different from the current password");
        }

        applyNewPassword(user, newPassword);
        userRepository.save(user);

        mailService.send(user.getEmail(), "Your Code Architect password was changed",
                "Hi " + safeName(user) + ",\n\nYour password was just changed and other sessions were signed out. "
                        + "If this wasn't you, reset your password immediately:\n\n"
                        + frontendUrl + "/forgot-password\n\n— Code Architect");

        return jwtService.generateToken(user.getEmail());
    }

    // =========================================================
    // HELPERS
    // =========================================================

    private void applyNewPassword(User user, String newPassword) {
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setPasswordChangedAt(Instant.now());
        tokenRepository.invalidateOutstanding(user.getId(), AuthToken.Type.RESET_PASSWORD, Instant.now());
    }

    private void sendVerification(User user, boolean respectCooldown) {
        if (respectCooldown && inCooldown(user, AuthToken.Type.VERIFY_EMAIL)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "A verification email was sent recently. Please wait a minute before requesting another.");
        }

        String raw = issueToken(user, AuthToken.Type.VERIFY_EMAIL, VERIFY_TTL);
        mailService.send(user.getEmail(), "Verify your Code Architect email",
                "Hi " + safeName(user) + ",\n\n"
                        + "Confirm your email address to activate your Code Architect account. "
                        + "This link expires in 24 hours:\n\n"
                        + frontendUrl + "/verify-email?token=" + raw + "\n\n"
                        + "If you did not create an account, you can ignore this email.\n\n— Code Architect");
    }

    private boolean inCooldown(User user, AuthToken.Type type) {
        return tokenRepository.findTopByUserIdAndTypeOrderByCreatedAtDesc(user.getId(), type)
                .map(t -> t.getCreatedAt().plus(RESEND_COOLDOWN).isAfter(Instant.now()))
                .orElse(false);
    }

    private String issueToken(User user, AuthToken.Type type, Duration ttl) {
        Instant now = Instant.now();
        tokenRepository.invalidateOutstanding(user.getId(), type, now);

        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        AuthToken token = new AuthToken();
        token.setUser(user);
        token.setType(type);
        token.setTokenHash(sha256(raw));
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(ttl));
        tokenRepository.save(token);

        return raw;
    }

    private AuthToken consumeToken(String rawToken, AuthToken.Type type, String invalidMessage) {
        if (rawToken == null || rawToken.isBlank() || rawToken.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, invalidMessage);
        }

        AuthToken token = tokenRepository.findByTokenHashAndType(sha256(rawToken.trim()), type)
                .filter(t -> t.getUsedAt() == null && t.getExpiresAt().isAfter(Instant.now()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, invalidMessage));

        token.setUsedAt(Instant.now());
        tokenRepository.save(token);
        return token;
    }

    private static void validatePassword(String password) {
        if (password == null || !PASSWORD_POLICY.matcher(password).matches()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Password must be 8–128 characters and include at least one letter and one number");
        }
    }

    private static String normalizeEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email is required");
        }
        return email.trim().toLowerCase();
    }

    private static String safeName(User user) {
        return user.getName() == null || user.getName().isBlank() ? "there" : user.getName();
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }
}
