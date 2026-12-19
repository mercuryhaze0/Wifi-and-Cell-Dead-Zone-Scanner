// Planned interfaces, intentionally fail loudly until real implementations exist.
// TODO-LTE: dedicated modem AT-command collector. Retain metric (RSSI/RSRP) explicitly.
export async function readModemSignal() {
  throw new Error('TODO-LTE: modem not connected');
}
// TODO-FLOOR: return {floorId, altitudeMeters, uncertaintyMeters} from a calibrated sensor.
export async function resolveFloor() {
  throw new Error('TODO-FLOOR: floor calibration required');
}
// TODO-ML: predict from measured training data and include uncertainty and provenance.
export async function predictCoverage() {
  throw new Error('TODO-ML: no trained model');
}
// TODO-LIVE: authenticate a native mobile client and subscribe to real readings.
export async function subscribeLive() {
  throw new Error('TODO-LIVE: live backend not configured');
}
// TODO-ALERT: add debounce/hysteresis and operator settings before device alerts.
export async function notifyDeadZone() {
  throw new Error('TODO-ALERT: alert transport not configured');
}
