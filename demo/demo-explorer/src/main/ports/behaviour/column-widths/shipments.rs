// Give the identifier a fixed width and size the carrier and tracking code to their contents.
use mateu::prelude::*;
#[model]
#[derive(Default, Clone)]
pub struct Shipment {
    #[field(column_width = "6rem")] id: String,
    #[field(column_width = "auto")] carrier: String,
    destination: String,
    #[field(column_width = "auto")] tracking_code: String,
}

fn rows() -> Vec<Shipment> {
    vec![
        Shipment { id: "SH-1".into(), carrier: "DHL Express".into(), destination: "Palma de Mallorca, Illes Balears".into(), tracking_code: "JD014600006281234567".into() },
        Shipment { id: "SH-2".into(), carrier: "UPS".into(), destination: "Madrid".into(), tracking_code: "1Z999AA10123456784".into() },
        Shipment { id: "SH-3".into(), carrier: "Correos".into(), destination: "Santiago de Compostela, A Coruña".into(), tracking_code: "PQ4E7A0123456780108001V".into() },
        Shipment { id: "SH-4".into(), carrier: "SEUR".into(), destination: "Valencia".into(), tracking_code: "10001234567".into() },
    ]
}

#[ui("/column-widths", title = "Shipments")]
#[derive(Default)]
pub struct Shipments;

impl List for Shipments {
    type Row = Shipment;
    type Filters = NoFilters;
    async fn search(&self, _: Query<NoFilters>) -> Result<Found<Shipment>, ActionError> { Ok(rows().into()) }
}
