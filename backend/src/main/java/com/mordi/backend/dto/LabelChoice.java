package com.mordi.backend.dto;

/**
 * Which label an entry or a to-do should carry: one of the person's own by
 * id, or null (or nothing at all) for none.
 */
public record LabelChoice(Long labelId) {
}
