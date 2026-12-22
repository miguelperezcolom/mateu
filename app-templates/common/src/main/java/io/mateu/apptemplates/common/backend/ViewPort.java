package io.mateu.apptemplates.common.backend;

import java.util.Map;

/** Answers the contract's views: {@code GET /views/{view}?{params}}. */
public interface ViewPort {

  <T> T view(String name, Map<String, String> params, Class<T> type);
}
