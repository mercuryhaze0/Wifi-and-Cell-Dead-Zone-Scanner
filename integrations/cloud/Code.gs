/**
 * UNDEPLOYED SCAFFOLD. No data is currently sent to Google Sheets.
 * TODO-CLOUD-01: Configure Sheet ID and credentials in Script Properties.
 * TODO-CLOUD-02: Authenticate collector requests on a trusted ingestion service.
 * TODO-CLOUD-03: Validate schema, timestamp, GPS bounds and source provenance.
 * TODO-CLOUD-04: Lock concurrent appends and deduplicate stable reading IDs.
 * TODO-CLOUD-05: Return explicit acknowledgement only after durable append.
 * TODO-CLOUD-06: Define retention/privacy rules for location and AP identifiers.
 * A browser frontend must not contain collector secrets. Add a backend proxy.
 */
function doPost(e) {
  return ContentService.createTextOutput(JSON.stringify({ok:false,error:'TODO-CLOUD: ingestion not implemented'}))
    .setMimeType(ContentService.MimeType.JSON);
}
