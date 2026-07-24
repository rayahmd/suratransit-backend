"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findTransferTestCase = void 0;
/**
 * Cari pasangan (originStop, destinationStop) yang DIJAMIN butuh transfer,
 * dengan cara ambil 2 pattern yang stop-nya sama sekali nggak overlap.
 */
function findTransferTestCase(patterns) {
    for (let i = 0; i < patterns.length; i++) {
        const stopsA = new Set(patterns[i].stopIds);
        for (let j = 0; j < patterns.length; j++) {
            if (i === j)
                continue;
            const stopsB = patterns[j].stopIds;
            // Cek apakah pattern B benar-benar tidak share stop apapun dengan pattern A
            const hasOverlap = stopsB.some((s) => stopsA.has(s));
            if (hasOverlap)
                continue;
            // Ketemu 2 pattern yang sama sekali terpisah -> pasti butuh transfer
            // (asumsi: masih terhubung lewat pattern lain / walking transfer)
            return {
                origin: patterns[i].stopIds[0],
                destination: stopsB[stopsB.length - 1],
                originPattern: patterns[i].patternKey,
                destPattern: patterns[j].patternKey,
            };
        }
    }
    return null; // semua pattern saling overlap, nggak ketemu kasus terpisah total
}
exports.findTransferTestCase = findTransferTestCase;
