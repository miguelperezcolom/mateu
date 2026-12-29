// Run from the demo directory after preparing the template routes.
import { MateuHttp } from "@mateu-io/server";
import { mateuNodeServer } from "@mateu-io/server/node";
import { NewArtwork } from "../advanced-create-edit-page/new-artwork.js";
import { ArtistRecord } from "../collection-detail-page/artist-record.js";
import { SmkMuseum } from "../general-overview-page/smk-museum.js";
import { LoanRequest } from "../guided-process-page/loan-request.js";
import { WaterLilies } from "../item-overview-page/water-lilies.js";

const server = new MateuHttp([NewArtwork, ArtistRecord, SmkMuseum, LoanRequest, WaterLilies], {
  specsDirectory: "target/template-servers/typescript"
});
mateuNodeServer(server).listen(8594, "127.0.0.1");
