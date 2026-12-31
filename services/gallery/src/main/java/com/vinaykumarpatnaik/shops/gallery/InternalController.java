package com.vinaykumarpatnaik.shops.gallery;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.vinaykumarpatnaik.shops.common.Person;
import com.vinaykumarpatnaik.shops.common.Problem;

/** For the orders service only. The front door never passes these addresses on. */
@RestController
@RequestMapping("/internal")
class InternalController {
  record NewHold(String id, List<Holds.Wanted> lines) {}

  /** @param lines which to give back; missing for all. Each goes back whole, so only the skus matter. */
  record Release(List<Holds.Wanted> lines) {}

  record Prices(List<String> skus) {}

  private static final Map<String, Boolean> DONE = Map.of("ok", true);
  private final Holds holds;
  private final PersonStore people;

  InternalController(Holds holds, PersonStore people) {
    this.holds = holds;
    this.people = people;
  }

  @GetMapping("/people/{email}")
  Person person(@PathVariable String email) { return people.find(email.toLowerCase(Locale.ROOT)).orElseThrow(() -> Problem.missing("This person")); }

  @PostMapping("/holds")
  Holds.Answer hold(@RequestBody NewHold hold) { return holds.take(hold.id(), hold.lines()); }

  @PostMapping("/holds/{id}/keep")
  Map<String, Boolean> keep(@PathVariable String id) {
    holds.keep(id);
    return DONE;
  }

  @PostMapping("/holds/{id}/release")
  Map<String, Boolean> release(@PathVariable String id, @RequestBody(required = false) Release release) {
    holds.release(id, release == null || release.lines() == null ? null : release.lines().stream().filter(Objects::nonNull).map(Holds.Wanted::sku).toList());
    return DONE;
  }

  @PostMapping("/prices")
  Map<String, List<Holds.Priced>> prices(@RequestBody Prices prices) { return Map.of("lines", holds.prices(prices.skus())); }
}
