package com.flightops.api.service;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;

@Service
public class CacheService {

    private final StringRedisTemplate redis;

    public CacheService(StringRedisTemplate redis) {
        this.redis = redis;
    }

    public String getJson(String key) {
        try {
            return redis.opsForValue().get(key);
        } catch (Exception ex) {
            return null;
        }
    }

    public void putJson(String key, String json, Duration ttl) {
        try {
            redis.opsForValue().set(key, json, ttl);
        } catch (Exception ignored) {
        }
    }
}
