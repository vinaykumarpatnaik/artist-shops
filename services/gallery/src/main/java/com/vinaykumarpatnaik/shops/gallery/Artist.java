package com.vinaykumarpatnaik.shops.gallery;

/** @param line one sentence about what they make; {@code story} is the longer one, in their own words */
record Artist(String id, String name, String place, String line, String story, boolean active, int version) {}
