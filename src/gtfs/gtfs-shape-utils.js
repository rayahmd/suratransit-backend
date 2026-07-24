"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sliceShapeBetweenStops = void 0;
function sqDist(a, b) {
    const dLat = a[0] - b[0];
    const dLon = a[1] - b[1];
    return dLat * dLat + dLon * dLon;
}
function nearestIndex(shape, target) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < shape.length; i++) {
        const d = sqDist(shape[i], target);
        if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
        }
    }
    return bestIdx;
}
/**
 * Potong shape penuh jadi cuma segmen dari halte naik ke halte turun.
 * Return null kalau shape kosong (frontend fallback ke garis lurus).
 */
function sliceShapeBetweenStops(fullShape, fromCoord, toCoord) {
    if (!fullShape || fullShape.length === 0)
        return null;
    const fromIdx = nearestIndex(fullShape, fromCoord);
    const toIdx = nearestIndex(fullShape, toCoord);
    if (fromIdx === toIdx)
        return [fromCoord, toCoord];
    const [start, end] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
    const segment = fullShape.slice(start, end + 1);
    return fromIdx < toIdx ? segment : segment.reverse();
}
exports.sliceShapeBetweenStops = sliceShapeBetweenStops;
