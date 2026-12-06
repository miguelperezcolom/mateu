package io.mateu.sample1.app;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;

/**
 * Navigating in depth, phase 3 (design/navigation-in-depth.md §5–§6): a read-only collection long
 * enough to scroll and to have more than one page. Opening a row and coming Back finds the list where
 * it was with that row focused; the record page declares no peer navigation, so its previous / next
 * arrows come from this listing as the user left it — across its pages. Nobody edits it (other
 * suites share the SUT), so its rows and order are stable.
 */
@UI("/sideways")
@Title("Sideways items")
@NotCreatable
@NotEditable
@NotDeletable
public class SidewaysCatalog extends AutoCrud<SidewaysCatalog.Item> {

    static final List<Item> ITEMS = IntStream.rangeClosed(1, 45)
            .mapToObj(i -> new Item("s%02d".formatted(i), "Sideways item %02d".formatted(i), i * 10))
            .toList();

    @Override
    public CrudStore<Item> store() {
        return new Store();
    }

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    public static class Item implements Identifiable {
        String id;
        String name;
        int stock;

        @Override
        public String id() { return id; }

        @Override
        public String toString() { return name; }
    }

    static class Store implements CrudStore<Item> {
        @Override
        public Optional<Item> findById(String id) {
            return ITEMS.stream().filter(i -> i.getId().equals(id)).findFirst();
        }

        @Override
        public String save(Item entity) {
            throw new UnsupportedOperationException("read only");
        }

        @Override
        public List<Item> findAll() { return ITEMS; }

        @Override
        public void deleteAllById(List<String> ids) {
            throw new UnsupportedOperationException("read only");
        }
    }
}
