"""A value that does not convert is logged by field and types, never by its text."""

import logging

from mateu_ui.core.sync_handler.helpers import ResponseHelpersMixin


def test_a_failed_conversion_logs_the_field_and_the_types_not_the_value(caplog):
    with caplog.at_level(logging.WARNING):
        assert ResponseHelpersMixin.convert_value("4111-secret", int, "card") is None
    assert "card" in caplog.text and "str" in caplog.text and "int" in caplog.text and "ValueError" in caplog.text
    assert "4111-secret" not in caplog.text


def test_an_item_of_a_collection_logs_its_field_too(caplog):
    with caplog.at_level(logging.WARNING):
        assert ResponseHelpersMixin.convert_value(["1", "x-secret"], list[int], "cards") == [1]
    assert "cards" in caplog.text and "x-secret" not in caplog.text
