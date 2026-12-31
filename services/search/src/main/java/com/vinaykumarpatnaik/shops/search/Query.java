package com.vinaykumarpatnaik.shops.search;

import java.util.List;

/** What the buyer typed, plus anything they pressed. Pressed filters are exact; typed words are understood. */
public record Query(String text, List<String> feelings, String size, Long max, String kind, String color, String artistId, boolean available, String sort, int page) {}
