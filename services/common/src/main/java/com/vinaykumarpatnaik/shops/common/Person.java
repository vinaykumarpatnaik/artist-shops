package com.vinaykumarpatnaik.shops.common;

/** Someone who may sign in. An artist belongs to one shop; the owner runs the gallery and belongs to none. */
public record Person(String email, String name, Role role, String artistId) {
  public enum Role { ARTIST, OWNER }
}
