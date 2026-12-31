package com.vinaykumarpatnaik.shops.common;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Turns every failure into the same small JSON shape, and never shows what went wrong inside. */
@RestControllerAdvice
public class ProblemAdvice {
  private static final Logger log = LoggerFactory.getLogger(ProblemAdvice.class);

  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String, Object>> expected(Problem p) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("code", p.code());
    body.put("message", p.getMessage());
    body.putAll(p.extra());
    return ResponseEntity.status(p.status()).body(body);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<Map<String, Object>> unreadable(HttpMessageNotReadableException e) {
    return ResponseEntity.unprocessableContent().body(Map.of("code", "check_request", "message", "The request was not in the expected form."));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Map<String, Object>> unexpected(Exception e) throws Exception {
    // Spring Security turns these into 401 and 403 itself.
    if (e instanceof AccessDeniedException || e instanceof AuthenticationException) throw e;
    if (e instanceof ErrorResponse known && known.getStatusCode().is4xxClientError()) {
      return ResponseEntity.status(known.getStatusCode()).body(Map.of("code", "check_request", "message", "That request can't be answered here."));
    }
    String reference = UUID.randomUUID().toString().substring(0, 8);
    log.error("Unexpected failure, reference {}", reference, e);
    return ResponseEntity.internalServerError()
        .body(Map.of("code", "unexpected", "message", "Something went wrong on our side. Try again in a minute.", "reference", reference));
  }
}
