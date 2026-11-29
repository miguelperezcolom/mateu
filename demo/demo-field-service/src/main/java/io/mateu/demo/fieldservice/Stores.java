package io.mateu.demo.fieldservice;

import java.time.LocalDate;
import java.util.UUID;

/** The demo's data, seeded once: the view models are created per request, the data outlives them. */
public final class Stores {

  public static final MapStore<Product> PRODUCTS = new MapStore<>();
  public static final MapStore<WorkOrder> WORK_ORDERS = new MapStore<>();
  public static final MapStore<Inspection> INSPECTIONS = new MapStore<>();

  private Stores() {}

  static String uuid(String seed) {
    return UUID.nameUUIDFromBytes(seed.getBytes()).toString();
  }

  static {
    String[][] products = {
      {"Ball valve 1/2\"", "Valves", "8.90", "120"},
      {"Ball valve 3/4\"", "Valves", "11.40", "85"},
      {"Gate valve 1\"", "Valves", "24.00", "30"},
      {"Check valve 1/2\"", "Valves", "9.75", "60"},
      {"Pressure relief valve", "Valves", "32.50", "18"},
      {"Thermostatic mixing valve", "Valves", "68.00", "12"},
      {"Expansion vessel 8 L", "Heating", "54.00", "9"},
      {"Expansion vessel 18 L", "Heating", "79.00", "6"},
      {"Circulation pump", "Heating", "189.00", "5"},
      {"Boiler ignition electrode", "Heating", "14.20", "40"},
      {"Flame sensor", "Heating", "21.80", "25"},
      {"Gas valve actuator", "Heating", "142.00", "4"},
      {"Thermocouple", "Heating", "12.60", "50"},
      {"Radiator bleed key", "Tools", "1.20", "300"},
      {"PTFE tape", "Consumables", "0.90", "500"},
      {"Pipe sealant 250 ml", "Consumables", "6.40", "70"},
      {"Copper pipe 15 mm (3 m)", "Pipes", "18.50", "45"},
      {"Copper pipe 22 mm (3 m)", "Pipes", "29.00", "30"},
      {"Compression fitting 15 mm", "Fittings", "2.30", "400"},
      {"Compression elbow 22 mm", "Fittings", "3.80", "220"},
      {"Push-fit tee 15 mm", "Fittings", "4.10", "160"},
      {"Flexible hose 30 cm", "Fittings", "5.60", "140"},
      {"Water filter cartridge", "Filters", "16.90", "65"},
      {"Magnetic system filter", "Filters", "98.00", "8"},
      {"Scale inhibitor", "Filters", "44.00", "14"},
      {"Pressure gauge 0-6 bar", "Instruments", "13.50", "35"},
      {"Digital thermometer", "Instruments", "27.00", "20"},
      {"Flue gas analyser filter", "Instruments", "9.20", "90"},
      {"Leak detection spray", "Consumables", "7.80", "110"},
      {"Insulation sleeve 15 mm", "Consumables", "1.60", "260"}
    };
    for (int i = 0; i < products.length; i++) {
      var p = products[i];
      PRODUCTS.save(
          new Product(
              String.format("P-%03d", i + 1),
              p[0],
              p[1],
              Double.parseDouble(p[2]),
              Integer.parseInt(p[3])));
    }

    Object[][] orders = {
      {"Boiler does not ignite", "Hotel Miramar", "Passeig Marítim 12, Palma", WorkOrderStatus.OPEN, Priority.URGENT, 0},
      {"Yearly boiler service", "Can Pastilla Apartments", "Carrer de la Mar 4, Palma", WorkOrderStatus.SCHEDULED, Priority.MEDIUM, 2},
      {"Leak under kitchen sink", "Restaurant Es Port", "Moll Vell 1, Palma", WorkOrderStatus.IN_PROGRESS, Priority.HIGH, 0},
      {"Replace expansion vessel", "Sóller Hostel", "Carrer de Sa Lluna 30, Sóller", WorkOrderStatus.OPEN, Priority.MEDIUM, 3},
      {"Low pressure in shower block", "Camping Platja", "Carretera d'Alcúdia km 3", WorkOrderStatus.OPEN, Priority.HIGH, 1},
      {"Install water filter", "Bakery Forn Nou", "Plaça Major 2, Inca", WorkOrderStatus.SCHEDULED, Priority.LOW, 5},
      {"Radiators cold upstairs", "Familia Ferrer", "Carrer Major 18, Pollença", WorkOrderStatus.OPEN, Priority.MEDIUM, 2},
      {"Gas safety check", "School CEIP Llevant", "Carrer de l'Escola 1, Manacor", WorkOrderStatus.SCHEDULED, Priority.HIGH, 4},
      {"Noisy circulation pump", "Office Tower Avinguda", "Avinguda Jaume III 21, Palma", WorkOrderStatus.IN_PROGRESS, Priority.MEDIUM, 1},
      {"Hot water too hot", "Spa Termal", "Carrer de les Fonts 7, Campos", WorkOrderStatus.OPEN, Priority.URGENT, 0},
      {"Descale heat exchanger", "Laundry Blanc", "Carrer d'Aragó 55, Palma", WorkOrderStatus.DONE, Priority.LOW, -3},
      {"Thermostat replacement", "Familia Riera", "Camí de Son Rapinya 9, Palma", WorkOrderStatus.DONE, Priority.LOW, -6},
      {"Flue inspection", "Hotel Sa Coma", "Avinguda de les Palmeres 3, Sa Coma", WorkOrderStatus.SCHEDULED, Priority.MEDIUM, 6},
      {"Burst pipe in garage", "Garatge Central", "Carrer del Sindicat 40, Palma", WorkOrderStatus.CANCELLED, Priority.HIGH, -1},
      {"Commission new boiler", "Villa Son Vida", "Carrer del Golf 2, Son Vida", WorkOrderStatus.OPEN, Priority.MEDIUM, 8}
    };
    var today = LocalDate.of(2026, 12, 1);
    String[] technicians = {"ana", "bernat", "carla"};
    for (int i = 0; i < orders.length; i++) {
      var o = orders[i];
      WORK_ORDERS.save(
          new WorkOrder(
              uuid("work-order-" + (i + 1)),
              (String) o[0],
              (String) o[1],
              (String) o[2],
              (WorkOrderStatus) o[3],
              (Priority) o[4],
              today.plusDays((Integer) o[5]),
              technicians[i % technicians.length],
              null,
              0));
    }
    INSPECTIONS.save(
        new Inspection(
            uuid("inspection-1"),
            uuid("work-order-11"),
            today.minusDays(3),
            "Flow 12 l/min, outlet 58 °C",
            "Heat exchanger descaled, flow restored.",
            null));
  }
}
