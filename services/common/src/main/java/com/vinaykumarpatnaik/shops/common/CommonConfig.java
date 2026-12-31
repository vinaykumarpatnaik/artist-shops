package com.vinaykumarpatnaik.shops.common;

import java.time.Clock;
import java.util.List;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.header.HeaderWriterFilter;

/** What both services share: refuse strangers, check sign-ins, and answer problems the same way. */
@AutoConfiguration
@EnableConfigurationProperties(ShopSettings.class)
@Import({ProblemAdvice.class, SignedIn.class})
public class CommonConfig {
  @Bean
  Clock clock() { return Clock.systemUTC(); }

  @Bean
  SecurityFilterChain security(HttpSecurity http, ShopSettings settings) throws Exception {
    return http
        // No cookies reach the services, so there is nothing for a forged request to borrow.
        // The front door, which does hold the sign-in cookie, checks where each request came from.
        .csrf(AbstractHttpConfigurer::disable)
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .addFilterAfter(new ServiceKeyFilter(settings.serviceKey()), HeaderWriterFilter.class)
        .authorizeHttpRequests(a -> a
            .requestMatchers("/api/studio/**", "/api/office/**").authenticated()
            .requestMatchers("/api/**", "/pictures/**", "/internal/**", "/actuator/health", "/error").permitAll()
            .anyRequest().denyAll())
        .oauth2ResourceServer(o -> o.jwt(j -> {}))
        .build();
  }

  @Bean
  JwtDecoder jwtDecoder(ShopSettings settings) {
    NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(settings.auth().jwksUri())
        .restOperations(new org.springframework.web.client.RestTemplate(List.of(new org.springframework.http.converter.StringHttpMessageConverter())))
        .build();
    decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
        JwtValidators.createDefaultWithIssuer(settings.auth().issuer()),
        new JwtClaimValidator<List<String>>(JwtClaimNames.AUD, aud -> aud != null && aud.contains(settings.auth().audience()))));
    return decoder;
  }
}
