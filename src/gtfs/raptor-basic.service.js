"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RaptorBasicService = void 0;
const common_1 = require("@nestjs/common");
const INFINITY = Number.MAX_SAFE_INTEGER;
const MAX_ROUNDS = 4; // batas transfer wajar buat kota kecil kayak Surabaya
let RaptorBasicService = class RaptorBasicService {
    /**
     * Cari earliest arrival time dari originStop ke destinationStop,
     * berangkat setelah departureTime.
     *
     * Versi ini SENGAJA disederhanakan:
     * - Tanpa footpath/walking transfer (murni naik kendaraan)
     * - Tanpa multi-criteria (cuma optimasi 1 hal: waktu tiba tercepat)
     */
    findEarliestArrival(patterns, stopToRoutes, // stopId -> patternKey[]
    originStop, destinationStop, departureTime) {
        // Index pattern by key biar gampang lookup
        const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));
        // τ[stop] = earliest arrival time yang udah ditemukan sejauh ini
        const tau = new Map();
        tau.set(originStop, departureTime);
        // Stop mana yang "baru berubah" di round sebelumnya, perlu di-scan lagi
        let markedStops = new Set([originStop]);
        // Round di mana destinationStop pertama kali ke-reach (buat info aja)
        let reachedInRound = -1;
        for (let round = 1; round <= MAX_ROUNDS; round++) {
            if (markedStops.size === 0)
                break; // fixed point, nggak ada perubahan lagi
            const newlyMarked = new Set();
            // ===== ROUTE SCANNING =====
            // Kumpulin semua pattern yang perlu di-scan round ini
            // (yaitu pattern yang lewat salah satu markedStops)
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
                // "currentTrip" = trip yang lagi "dinaiki" sepanjang traverse pattern ini.
                // null artinya belum naik apa-apa di pattern ini.
                let currentTrip = null;
                let boardedAtSequence = -1;
                // Traverse stop demi stop di sepanjang pattern, sesuai urutan asli GTFS
                for (let seq = 0; seq < pattern.stopIds.length; seq++) {
                    const stopId = pattern.stopIds[seq];
                    // Kalau sudah naik trip, cek apakah arrival di stop ini
                    // lebih cepat dari τ yang sudah tercatat -> update
                    if (currentTrip) {
                        const arrival = currentTrip.stopTimes[seq].arrival;
                        const bestSoFar = tau.get(stopId) ?? INFINITY;
                        if (arrival < bestSoFar) {
                            tau.set(stopId, arrival);
                            newlyMarked.add(stopId);
                        }
                    }
                    // Cek apakah stop ini adalah salah satu markedStops dari round sebelumnya
                    // -> berarti ini titik potensial buat "naik" trip di pattern ini
                    if (markedStops.has(stopId)) {
                        const arrivalAtThisStop = tau.get(stopId) ?? INFINITY;
                        if (arrivalAtThisStop === INFINITY)
                            continue;
                        // Cari trip PALING AWAL di pattern ini yang bisa dikejar
                        // dari stop ini (departure >= waktu kita tiba di stop ini).
                        // Karena pattern.trips sudah sorted by departure time,
                        // kita bisa cari yang pertama match tanpa scan semuanya dari nol.
                        const candidateTrip = this.findEarliestCatchableTrip(pattern.trips, seq, arrivalAtThisStop);
                        // Ganti currentTrip HANYA kalau trip baru ini lebih awal
                        // dari trip yang sedang dinaiki (atau belum naik apa-apa)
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
            // Catat round pertama kali destination ke-reach
            if (reachedInRound === -1 && newlyMarked.has(destinationStop)) {
                reachedInRound = round;
            }
            markedStops = newlyMarked;
        }
        return {
            destinationStop,
            earliestArrival: tau.get(destinationStop) ?? INFINITY,
            reachedInRound,
        };
    }
    /**
     * Cari trip paling awal di sebuah pattern yang bisa dinaiki dari
     * stop urutan ke-`boardSeq`, dengan syarat departure >= earliestDeparture.
     *
     * Karena pattern.trips sudah sorted by departure time di stop pertama,
     * DAN semua trip dalam 1 pattern punya offset waktu yang konsisten antar-stop,
     * urutan departure di stop manapun tetap konsisten dengan urutan trip.
     * Jadi binary search / linear scan dari awal tetap valid.
     */
    findEarliestCatchableTrip(trips, boardSeq, earliestDeparture) {
        // Linear scan dulu (paling gampang dipahami).
        // Bisa dioptimasi jadi binary search kalau nanti performa jadi masalah.
        for (const trip of trips) {
            const departureAtBoardStop = trip.stopTimes[boardSeq].departure;
            if (departureAtBoardStop >= earliestDeparture) {
                return trip;
            }
        }
        return null; // nggak ada trip yang masih bisa dikejar hari itu
    }
};
exports.RaptorBasicService = RaptorBasicService;
exports.RaptorBasicService = RaptorBasicService = __decorate([
    (0, common_1.Injectable)()
], RaptorBasicService);
