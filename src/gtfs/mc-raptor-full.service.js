"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.McRaptorFullService = void 0;
const common_1 = require("@nestjs/common");
const MAX_ROUNDS = 4;
let McRaptorFullService = class McRaptorFullService {
    findParetoOptimalJourneys(patterns, stopToRoutes, transfers, originStop, destinationStop, departureTime) {
        const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));
        const transfersByStop = new Map();
        for (const t of transfers) {
            if (!transfersByStop.has(t.fromStop))
                transfersByStop.set(t.fromStop, []);
            transfersByStop.get(t.fromStop).push(t);
        }
        const bags = new Map();
        const originLabel = {
            arrivalTime: departureTime,
            numTransfers: 0,
            stopId: originStop,
            predecessor: { kind: 'origin' },
        };
        bags.set(originStop, [originLabel]);
        let markedStops = new Set([originStop]);
        for (let round = 1; round <= MAX_ROUNDS; round++) {
            if (markedStops.size === 0)
                break;
            const newLabelsThisRound = new Map();
            const addNewLabel = (label) => {
                const wasAdded = this.tryAddLabel(bags, label.stopId, label);
                if (wasAdded) {
                    if (!newLabelsThisRound.has(label.stopId))
                        newLabelsThisRound.set(label.stopId, []);
                    newLabelsThisRound.get(label.stopId).push(label);
                }
                return wasAdded;
            };
            const patternsToScan = new Set();
            for (const stopId of markedStops) {
                for (const key of stopToRoutes.get(stopId) ?? [])
                    patternsToScan.add(key);
            }
            for (const patternKey of patternsToScan) {
                const pattern = patternByKey.get(patternKey);
                if (!pattern)
                    continue;
                let activeBoardings = [];
                for (let seq = 0; seq < pattern.stopIds.length; seq++) {
                    const stopId = pattern.stopIds[seq];
                    for (const boarding of activeBoardings) {
                        const arrival = boarding.trip.stopTimes[seq].arrival;
                        addNewLabel({
                            arrivalTime: arrival,
                            numTransfers: boarding.transfers,
                            stopId,
                            predecessor: {
                                kind: 'transit',
                                sourceLabel: boarding.boardingLabel,
                                trip: boarding.trip,
                                boardSeq: boarding.boardSeq,
                                alightSeq: seq,
                            },
                        });
                    }
                    activeBoardings = this.pruneBoarding(activeBoardings, seq);
                    if (markedStops.has(stopId)) {
                        const labelsHere = bags.get(stopId) ?? [];
                        for (const label of labelsHere) {
                            const candidateTrip = this.findEarliestCatchableTrip(pattern.trips, seq, label.arrivalTime);
                            if (!candidateTrip)
                                continue;
                            const newBoarding = {
                                trip: candidateTrip,
                                boardStop: stopId,
                                boardSeq: seq,
                                transfers: label.numTransfers + 1,
                                boardingLabel: label,
                            };
                            activeBoardings = this.tryAddBoarding(activeBoardings, newBoarding, seq);
                        }
                    }
                }
            }
            // ===== FOOTPATH RELAXATION =====
            // PENTING: snapshot ISI array label per stop (bukan cuma keys-nya),
            // SEBELUM loop relaxation mulai jalan.
            //
            // Kenapa ini krusial: addNewLabel() melakukan
            // `newLabelsThisRound.get(stopId)!.push(label)` -- kalau kita cuma
            // nyimpen Set of keys lalu re-fetch array-nya lewat
            // `newLabelsThisRound.get(stopId)` di DALAM loop, maka begitu stop A
            // (diproses lebih awal, sesuai urutan insert) berhasil relax jalan
            // kaki ke stop B -- dan stop B KEBETULAN juga sudah ada di
            // `newLabelsThisRound` (misal dapat label transit di round yang
            // sama, dari pattern lain atau dari bus yang sama yang terus jalan
            // tanpa berhenti) -- maka pas loop nyampe ke stop B, array yang
            // di-fetch ulang itu SUDAH KETAMBAHAN label footpath baru dari stop
            // A. Label itu ikut ke-relax lagi ke tetangga stop B, menghasilkan
            // DUA leg jalan kaki berturut-turut tanpa transit di antaranya
            // dalam SATU round yang sama -- padahal niatnya footpath relaxation
            // cuma boleh satu hop per round.
            //
            // Dengan men-snapshot (`.slice()`) isi array di titik ini, label
            // yang ditambahkan oleh stop lain di tengah loop tidak akan pernah
            // ikut terbaca sebagai "newLabelsHere" untuk stop yang diproses
            // belakangan pada round yang sama.
            const snapshotEntries = Array.from(newLabelsThisRound.entries()).map(([stopId, labels]) => [stopId, labels.slice()]);
            for (const [stopId, newLabelsHere] of snapshotEntries) {
                const nearbyTransfers = transfersByStop.get(stopId) ?? [];
                for (const label of newLabelsHere) {
                    for (const transfer of nearbyTransfers) {
                        addNewLabel({
                            arrivalTime: label.arrivalTime + transfer.durationSeconds,
                            numTransfers: label.numTransfers,
                            stopId: transfer.toStop,
                            predecessor: {
                                kind: 'footpath',
                                sourceLabel: label,
                                durationSeconds: transfer.durationSeconds,
                            },
                        });
                    }
                }
            }
            markedStops = new Set(newLabelsThisRound.keys());
        }
        const finalLabels = bags.get(destinationStop) ?? [];
        return finalLabels
            .map((label) => this.reconstructJourney(label))
            .sort((a, b) => a.arrivalTime - b.arrivalTime);
    }
    /** Backtrack rantai predecessor dari label tujuan sampai ke origin. */
    reconstructJourney(destinationLabel) {
        const legs = [];
        let current = destinationLabel;
        while (current.predecessor.kind !== 'origin') {
            const pred = current.predecessor;
            if (pred.kind === 'transit') {
                legs.unshift({
                    type: 'transit',
                    fromStop: pred.sourceLabel.stopId,
                    toStop: current.stopId,
                    departureTime: pred.trip.stopTimes[pred.boardSeq].departure,
                    arrivalTime: pred.trip.stopTimes[pred.alightSeq].arrival,
                    routeId: pred.trip.routeId,
                    shapeId: pred.trip.shapeId,
                });
                current = pred.sourceLabel;
            }
            else {
                legs.unshift({
                    type: 'walk',
                    fromStop: pred.sourceLabel.stopId,
                    toStop: current.stopId,
                    arrivalTime: current.arrivalTime,
                });
                current = pred.sourceLabel;
            }
        }
        return {
            arrivalTime: destinationLabel.arrivalTime,
            numTransfers: destinationLabel.numTransfers,
            legs,
        };
    }
    pruneBoarding(boardings, seq) {
        return boardings.filter((a) => {
            const arrA = a.trip.stopTimes[seq].arrival;
            return !boardings.some((b) => {
                if (b === a)
                    return false;
                const arrB = b.trip.stopTimes[seq].arrival;
                const notWorse = arrB <= arrA && b.transfers <= a.transfers;
                const strictlyBetter = arrB < arrA || b.transfers < a.transfers;
                return notWorse && strictlyBetter;
            });
        });
    }
    tryAddBoarding(boardings, candidate, atSeq) {
        const candidateArr = candidate.trip.stopTimes[atSeq].arrival;
        for (const b of boardings) {
            const bArr = b.trip.stopTimes[atSeq].arrival;
            const notWorse = bArr <= candidateArr && b.transfers <= candidate.transfers;
            const strictlyBetter = bArr < candidateArr || b.transfers < candidate.transfers;
            if (notWorse && strictlyBetter)
                return boardings;
        }
        const filtered = boardings.filter((b) => {
            const bArr = b.trip.stopTimes[atSeq].arrival;
            const notWorse = candidateArr <= bArr && candidate.transfers <= b.transfers;
            const strictlyBetter = candidateArr < bArr || candidate.transfers < b.transfers;
            return !(notWorse && strictlyBetter);
        });
        filtered.push(candidate);
        return filtered;
    }
    tryAddLabel(bags, stopId, newLabel) {
        const existing = bags.get(stopId) ?? [];
        for (const label of existing) {
            if (this.dominates(label, newLabel))
                return false;
        }
        const filtered = existing.filter((label) => !this.dominates(newLabel, label));
        filtered.push(newLabel);
        bags.set(stopId, filtered);
        return true;
    }
    dominates(a, b) {
        const notWorse = a.arrivalTime <= b.arrivalTime && a.numTransfers <= b.numTransfers;
        const strictlyBetter = a.arrivalTime < b.arrivalTime || a.numTransfers < b.numTransfers;
        return notWorse && strictlyBetter;
    }
    findEarliestCatchableTrip(trips, boardSeq, earliestDeparture) {
        for (const trip of trips) {
            if (trip.stopTimes[boardSeq].departure >= earliestDeparture)
                return trip;
        }
        return null;
    }
};
exports.McRaptorFullService = McRaptorFullService;
exports.McRaptorFullService = McRaptorFullService = __decorate([
    (0, common_1.Injectable)()
], McRaptorFullService);
