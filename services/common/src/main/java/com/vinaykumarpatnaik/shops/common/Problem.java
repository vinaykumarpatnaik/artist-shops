package com.vinaykumarpatnaik.shops.common;

import java.util.Map;

/**
 * An expected problem: something the person can fix, or a rule that said no.
 * Anything else that is thrown is a bug, and the person only sees a reference number.
 */
public class Problem extends RuntimeException {
  private final int status;
  private final String code;
  private final transient Map<String, Object> extra;

  public Problem(int status, String code, String message, Map<String, Object> extra) {
    super(message, null, false, false);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }

  public static Problem fields(Map<String, String> fields) {
    return new Problem(422, "check_fields", "Some details need fixing.", Map.of("fields", fields));
  }

  public static Problem bad(String message) {
    return new Problem(422, "check_request", message, Map.of());
  }

  public static Problem missing(String what) {
    return new Problem(404, "not_found", what + " was not found.", Map.of());
  }

  public static Problem forbidden() {
    return new Problem(403, "not_yours", "You can't open this with the account you signed in with.", Map.of());
  }

  public static Problem conflict(String code, String message) {
    return new Problem(409, code, message, Map.of());
  }

  public int status() { return status; }

  public String code() { return code; }

  public Map<String, Object> extra() { return extra == null ? Map.of() : extra; }
}
