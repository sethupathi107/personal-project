package com.example.Code.Architect.controller;

import com.example.Code.Architect.dto.request.EmailRequest;
import com.example.Code.Architect.dto.request.LoginRequest;
import com.example.Code.Architect.dto.request.RegisterRequest;
import com.example.Code.Architect.dto.request.ResetPasswordRequest;
import com.example.Code.Architect.service.OAuthService;
import com.example.Code.Architect.service.UserService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;

import java.net.URI;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserService userService;
    private final OAuthService oAuthService;
    private final boolean backendIsHttps;

    public AuthController(
            UserService userService,
            OAuthService oAuthService,
            @Value("${codearchitect.backend-url:http://localhost:1234}") String backendUrl) {
        this.userService = userService;
        this.oAuthService = oAuthService;
        this.backendIsHttps = backendUrl.startsWith("https://");
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(
            @Valid @RequestBody RegisterRequest request) {
        String message = userService.registerUser(request);
        return ResponseEntity.ok(Map.of("message", message,
                "verificationRequired", userService.isVerificationRequired()));
    }

    // Returns the JWT as a string, or {twoFactorRequired, challengeToken}.
    @PostMapping("/login")
    public ResponseEntity<Object> login(
            @Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(userService.loginUser(request));
    }

    @PostMapping("/login/2fa")
    public ResponseEntity<String> loginTwoFactor(@RequestBody Map<String, String> body) {
        return ResponseEntity.ok(userService.completeTwoFactor(body.get("challengeToken"), body.get("code")));
    }

    @GetMapping("/oauth/providers")
    public ResponseEntity<Map<String, Boolean>> oauthProviders() {
        return ResponseEntity.ok(oAuthService.providers());
    }

    @GetMapping("/oauth/{provider}/start")
    public ResponseEntity<Void> oauthStart(@PathVariable String provider) {
        String nonce = oAuthService.newNonce();
        String location = oAuthService.authorizeUrl(provider, nonce);
        ResponseCookie cookie = ResponseCookie.from(OAuthService.NONCE_COOKIE, nonce)
                .httpOnly(true).sameSite("Lax").path("/api/auth/oauth").maxAge(600)
                .secure(backendIsHttps).build();
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .location(URI.create(location))
                .build();
    }

    @GetMapping("/oauth/{provider}/callback")
    public ResponseEntity<Void> oauthCallback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error,
            @CookieValue(name = OAuthService.NONCE_COOKIE, required = false) String nonce) {
        String target = oAuthService.callback(provider, code, state, nonce, error);
        ResponseCookie clear = ResponseCookie.from(OAuthService.NONCE_COOKIE, "")
                .httpOnly(true).sameSite("Lax").path("/api/auth/oauth").maxAge(0).build();
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.SET_COOKIE, clear.toString())
                .location(URI.create(target))
                .build();
    }

    @PostMapping("/verify-email")
    public ResponseEntity<Map<String, String>> verifyEmail(@RequestBody Map<String, String> body) {
        return ResponseEntity.ok(Map.of("message", userService.verifyEmail(body.get("token"))));
    }

    @PostMapping("/resend-verification")
    public ResponseEntity<Map<String, String>> resendVerification(
            @Valid @RequestBody EmailRequest request) {
        return ResponseEntity.ok(Map.of("message", userService.resendVerification(request.email())));
    }

    @PostMapping("/forgot-password")
    public ResponseEntity<Map<String, String>> forgotPassword(
            @Valid @RequestBody EmailRequest request) {
        return ResponseEntity.ok(Map.of("message", userService.forgotPassword(request.email())));
    }

    @PostMapping("/reset-password")
    public ResponseEntity<Map<String, String>> resetPassword(
            @Valid @RequestBody ResetPasswordRequest request) {
        return ResponseEntity.ok(Map.of("message",
                userService.resetPassword(request.token(), request.newPassword())));
    }

    @GetMapping("/test")
    public ResponseEntity<String> test() {
        return ResponseEntity.ok("JWT authentication successful");
    }
}
