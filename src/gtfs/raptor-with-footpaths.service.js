"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RaptorWithFootpathsService = void 0;
const common_1 = require("@nestjs/common");
const INFINITY = Number.MAX_SAFE_INTEGER;
const MAX_ROUNDS = 4;
let RaptorWithFootpathsService = class RaptorWithFootpathsService {
    findEarliestArrival(patterns, stopToRoutes, transfers, originStop, destinationStop, departureTime) {
        const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));
        // Index transfer by fromStop, biar gampang lookup "dari sini bisa jalan kaki ke mana aja"
        const transfersByStop = new Map();
        for (const t of transfers) {
            if (!transfersByStop.has(t.fromStop)) {
                transfersByStop.set(t.fromStop, []);
            }
            transfersByStop.get(t.fromStop).push(t);
        }
        const tau = new Map();
        tau.set(originStop, departureTime);
        let markedStops = new Set([originStop]);
        let reachedInRound = -1;
        for (let round = 1; round <= MAX_ROUNDS; round++) {
            if (markedStops.size === 0)
                break;
            const newlyMarkedByTransit = new Set();
            // ===== BAGIAN 1: ROUTE SCANNING (sama seperti Step 3.1) =====
            const patternsToScan = new Set();
            for (const stopId of markedStops) {
                const routeKeys = stopToRoutes.get(stopId) ?? [];
                for (const key of routeKeys) {
                    patternsToScan.add(key);
                }
            }
            for (const patternKey of patternsToScan) {
                const pattern = patternByKey.get(patternKey);
                if (!pattern)
                    continue;
                let currentTrip = null;
                let boardedAtSequence = -1;
                for (let seq = 0; seq < pattern.stopIds.length; seq++) {
                    const stopId = pattern.stopIds[seq];
                    if (currentTrip) {
                        const arrival = currentTrip.stopTimes[seq].arrival;
                        const bestSoFar = tau.get(stopId) ?? INFINITY;
                        if (arrival < bestSoFar) {
                            tau.set(stopId, arrival);
                            newlyMarkedByTransit.add(stopId);
                        }
                    }
                    if (markedStops.has(stopId)) {
                        const arrivalAtThisStop = tau.get(stopId) ?? INFINITY;
                        if (arrivalAtThisStop === INFINITY)
                            continue;
                        const candidateTrip = this.findEarliestCatchableTrip(pattern.trips, seq, arrivalAtThisStop);
                        if (candidateTrip &&
                            (!currentTrip ||
                                candidateTrip.stopTimes[seq].departure <
                                    currentTrip.stopTimes[boardedAtSequence].departure)) {
                            currentTrip = candidateTrip;
                            boardedAtSequence = seq;
                        }
                    }
                }
            }
            // ===== BAGIAN 2: FOOTPATH RELAXATION (bagian baru) =====
            // Dari SEMUA stop yang baru di-update via transit di round ini,
            // cek apakah jalan kaki ke stop tetangga bisa kasih arrival time lebih cepat.
            //
            // PENTING: kita relax dari newlyMarkedByTransit, BUKAN dari markedStops awal.
            // Ini karena footpath cuma worth dicek dari stop yang arrival time-nya
            // baru saja berubah di round ini -- stop yang sudah stabil dari round
            // sebelumnya sudah pernah di-relax waktu itu juga.
            const newlyMarkedByWalking = new Set();
            for (const stopId of newlyMarkedByTransit) {
                const arrivalAtThisStop = tau.get(stopId);
                const nearbyTransfers = transfersByStop.get(stopId) ?? [];
                for (const transfer of nearbyTransfers) {
                    const arrivalViaWalking = arrivalAtThisStop + transfer.durationSeconds;
                    const bestSoFar = tau.get(transfer.toStop) ?? INFINITY;
                    if (arrivalViaWalking < bestSoFar) {
                        tau.set(transfer.toStop, arrivalViaWalking);
                        newlyMarkedByWalking.add(transfer.toStop);
                    }
                }
            }
            // Gabungkan hasil update dari transit + walking sebagai markedStops
            // buat round berikutnya
            const combinedNewlyMarked = new Set([
                ...newlyMarkedByTransit,
                ...newlyMarkedByWalking,
            ]);
            if (reachedInRound === -1 &&
                combinedNewlyMarked.has(destinationStop)) {
                reachedInRound = round;
            }
            markedStops = combinedNewlyMarked;
        }
        return {
            destinationStop,
            earliestArrival: tau.get(destinationStop) ?? INFINITY,
            reachedInRound,
        };
    }
    findEarliestCatchableTrip(trips, boardSeq, earliestDeparture) {
        for (const trip of trips) {
            const departureAtBoardStop = trip.stopTimes[boardSeq].departure;
            if (departureAtBoardStop >= earliestDeparture) {
                return trip;
            }
        }
        return null;
    }
};
exports.RaptorWithFootpathsService = RaptorWithFootpathsService;
exports.RaptorWithFootpathsService = RaptorWithFootpathsService = __decorate([
    (0, common_1.Injectable)()
], RaptorWithFootpathsService);
