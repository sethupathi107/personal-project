package com.example.Code.Architect.exception;

import com.example.Code.Architect.dto.response.ApiErrorResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(AiLimitException.class)
    public ResponseEntity<ApiErrorResponse> handleAiLimit(AiLimitException ex) {
        HttpStatus status = ex.getKind() == AiLimitException.Kind.API_QUOTA
                ? HttpStatus.TOO_MANY_REQUESTS
                : HttpStatus.valueOf(422);
        return new ResponseEntity<>(new ApiErrorResponse(ex.getMessage(), ex.getKind().errorCode), status);
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleResourceNotFound(ResourceNotFoundException ex) {
        return new ResponseEntity<>(new ApiErrorResponse(ex.getMessage(), "ERR_NOT_FOUND"), HttpStatus.NOT_FOUND);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidationErrors(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().isEmpty()
                ? "Validation failed"
                : ex.getBindingResult().getFieldErrors().get(0).getDefaultMessage();
        return new ResponseEntity<>(new ApiErrorResponse(message, "ERR_VALIDATION"), HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleMalformedJson(HttpMessageNotReadableException ex) {
        return new ResponseEntity<>(new ApiErrorResponse("Malformed JSON request body", "ERR_MALFORMED_JSON"), HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiErrorResponse> handleIllegalArgument(IllegalArgumentException ex) {
        return new ResponseEntity<>(new ApiErrorResponse(ex.getMessage(), "ERR_VALIDATION"), HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ApiErrorResponse> handleIllegalState(IllegalStateException ex) {
        // Generation code wraps provider errors; surface an AI limit buried in the cause chain.
        for (Throwable cause = ex.getCause(); cause != null; cause = cause.getCause()) {
            if (cause instanceof AiLimitException limit) return handleAiLimit(limit);
        }
        String msg = ex.getMessage() != null ? ex.getMessage() : "Invalid operation state";
        if (msg.contains("Gemini") || msg.contains("GitHub") || msg.contains("Vercel") || msg.contains("Render API")) {
            return new ResponseEntity<>(new ApiErrorResponse(msg, "ERR_EXTERNAL_API"), HttpStatus.BAD_GATEWAY);
        }
        return new ResponseEntity<>(new ApiErrorResponse(msg, "ERR_CONFLICT"), HttpStatus.CONFLICT);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiErrorResponse> handleResponseStatusException(ResponseStatusException ex) {
        String reason = ex.getReason();
        String errorCode = ex.getStatusCode().value() == 401 ? "ERR_UNAUTHORIZED" : "ERR_REQUEST";
        // Services may prefix the reason with "ERR_CODE:" to pass a specific code.
        if (reason != null && reason.startsWith("ERR_") && reason.indexOf(':') > 0) {
            errorCode = reason.substring(0, reason.indexOf(':'));
            reason = reason.substring(reason.indexOf(':') + 1);
        }
        return new ResponseEntity<>(new ApiErrorResponse(reason, errorCode), ex.getStatusCode());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleGeneralException(Exception ex) {
        for (Throwable cause = ex.getCause(); cause != null; cause = cause.getCause()) {
            if (cause instanceof AiLimitException limit) return handleAiLimit(limit);
        }
        log.error("Unhandled server exception", ex);
        return new ResponseEntity<>(
                new ApiErrorResponse("An internal server error occurred", "ERR_INTERNAL"),
                HttpStatus.INTERNAL_SERVER_ERROR
        );
    }
}