package io.mateu.sample1;

import io.mateu.uidl.annotations.*;
import io.mateu.uidl.data.Message;
import lombok.Getter;
import lombok.Setter;

/**
 * A dense two-zone page like a hotel check-in (the cross-renderer UX catalogue guards it): long
 * read-only values in a two-column card, and a section whose toolbar has more buttons than its zone
 * is wide. Neither may run on over the next column (the "columns overlap" report on Aura, 2026-12).
 */
@UI("/zones-dense")
@Title("Dense zones")
@Zones({
    @Zone(name = "left", width = "60%"),
    @Zone(name = "right", width = "40%")
})
@Getter
@Setter
public class DenseZonesForm {

    @Section(value = "Stay", zone = "left")
    @PlainText
    String room = "DBL-V Double room with a sea view and a balcony";

    @Section(value = "Stay", zone = "left")
    @PlainText
    String rate = "Flexible rate, breakfast included, free cancellation";

    @Section(value = "Guests", zone = "left")
    @Inline
    GuestActions guests = new GuestActions();

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String holder = "García Romero, Miguel Ángel";

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String email = "miguel.angel.garcia.romero@example.com";

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String document = "DNI · 12345678Z · valid until 2030-01-15 · issued in Madrid";

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String loyalty = "RC-7788991";

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String address = "C/ Mayor 14, 3ºB · 28013 Madrid · Spain";

    @Section(value = "Guest", zone = "right", columns = 2)
    @PlainText
    String birth = "1985-06-21 · Male · Sevilla";

    @Getter
    @Setter
    public static class GuestActions {
        String notes;

        @Toolbar
        public Message confirmCheckIn() {
            return new Message("Checked in");
        }

        @Toolbar
        public Message noShow() {
            return new Message("No show");
        }

        @Toolbar
        public Message readDocument() {
            return new Message("Document read");
        }

        @Toolbar
        public Message welcomeCard() {
            return new Message("Welcome card printed");
        }

        @Toolbar
        public Message assignRoom() {
            return new Message("Room assigned");
        }

        @Toolbar
        public Message printRegistrationCard() {
            return new Message("Registration card printed");
        }

        @Toolbar
        public Message undoCheckIn() {
            return new Message("Check-in undone");
        }
    }
}
