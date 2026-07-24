"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Debug v5: trace RAPTOR+footpath vs McRAPTOR untuk jalur ke 41864
// Fokus: cari tau stop mana yang jadi transfer point dan berapa round di RAPTOR
const gtfs_parser_service_1 = require("./gtfs-parser.service");
const gtfs_expander_service_1 = require("./gtfs-expander.service");
const gtfs_indexer_service_1 = require("./gtfs-indexer.service");
const transfer_candidate_service_1 = require("./transfer-candidate.service");
const osrm_table_service_1 = require("./osrm-table.service");
const find_transfer_testcase_1 = require("./find-transfer-testcase");
const INFINITY = Number.MAX_SAFE_INTEGER;
function formatTime(s) {
    if (s === INFINITY)
        return '∞';
    return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
}
function findEarliestCatchableTrip(trips, boardSeq, earliestDep) {
    for (const trip of trips) {
        if (trip.stopTimes[boardSeq].departure >= earliestDep)
            return trip;
    }
    return null;
}
async function main() {
    const parser = new gtfs_parser_service_1.GtfsParserService();
    const data = parser.parseZip('./suratransit_gtfs.zip');
    const expander = new gtfs_expander_service_1.GtfsExpanderService();
    const expandedTrips = expander.expandFrequencies(data.trips, data.stopTimes, data.frequencies);
    const indexer = new gtfs_indexer_service_1.GtfsIndexerService();
    const patterns = indexer.buildRoutePatterns(expandedTrips);
    const stopToRoutes = indexer.buildStopToRoutesIndex(patterns);
    const candidateService = new transfer_candidate_service_1.TransferCandidateService();
    const candidatePairs = candidateService.findCandidatePairs(data.stops);
    const osrmTable = new osrm_table_service_1.OsrmTableService();
    const transfers = await osrmTable.buildTransferMatrix(data.stops, candidatePairs);
    const testCase = (0, find_transfer_testcase_1.findTransferTestCase)(patterns);
    const originStop = testCase.origin;
    const destinationStop = testCase.destination;
    const departureTime = 18000;
    const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));
    const transfersByStop = new Map();
    for (const t of transfers) {
        if (!transfersByStop.has(t.fromStop))
            transfersByStop.set(t.fromStop, []);
        transfersByStop.get(t.fromStop).push(t);
    }
    // ===== RAPTOR+footpath dengan tracking predecessor =====
    // tau = best arrival per stop
    // prev = predecessor info untuk reconstruct path
    const tau = new Map();
    const prev = new Map();
    tau.set(originStop, departureTime);
    let markedStops = new Set([originStop]);
    for (let round = 1; round <= 4; round++) {
        if (markedStops.size === 0)
            break;
        const newlyMarked = new Set();
        const patternsToScan = new Set();
        for (const s of markedStops) {
            for (const k of stopToRoutes.get(s) ?? [])
                patternsToScan.add(k);
        }
        for (const patternKey of patternsToScan) {
            const pattern = patternByKey.get(patternKey);
            let currentTrip = null;
            let boardedAt = '';
            for (let seq = 0; seq < pattern.stopIds.length; seq++) {
                const stopId = pattern.stopIds[seq];
                if (currentTrip) {
                    const arrival = currentTrip.stopTimes[seq].arrival;
                    const best = tau.get(stopId) ?? INFINITY;
                    if (arrival < best) {
                        tau.set(stopId, arrival);
                        prev.set(stopId, { type: 'transit', from: boardedAt, trip: currentTrip, boardStop: boardedAt, round });
                        newlyMarked.add(stopId);
                    }
                }
                if (markedStops.has(stopId)) {
                    const arr = tau.get(stopId) ?? INFINITY;
                    if (arr === INFINITY)
                        continue;
                    const cTrip = findEarliestCatchableTrip(pattern.trips, seq, arr);
                    if (cTrip && (!currentTrip || cTrip.stopTimes[seq].departure < currentTrip.stopTimes[seq].departure)) {
                        currentTrip = cTrip;
                        boardedAt = stopId;
                    }
                }
            }
        }
        // Footpath
        for (const stopId of newlyMarked) {
            const arrHere = tau.get(stopId);
            for (const transfer of transfersByStop.get(stopId) ?? []) {
                const arrViaWalk = arrHere + transfer.durationSeconds;
                const best = tau.get(transfer.toStop) ?? INFINITY;
                if (arrViaWalk < best) {
                    tau.set(transfer.toStop, arrViaWalk);
                    prev.set(transfer.toStop, { type: 'footpath', from: stopId, round });
                    newlyMarked.add(transfer.toStop);
                }
            }
        }
        markedStops = newlyMarked;
        console.log(`Round ${round}: dest=${destinationStop} arr=${formatTime(tau.get(destinationStop) ?? INFINITY)}`);
        // Print stops yang relevan untuk path 41864
        ['46256', '37140', '37138', '44866', '37137', '37139'].forEach(s => {
            const a = tau.get(s);
            if (a)
                console.log(`  tau[${s}] = ${formatTime(a)} (${a})`);
        });
    }
    console.log(`\nDest arrival: ${formatTime(tau.get(destinationStop) ?? INFINITY)}`);
    // Reconstruct path ke destinationStop
    console.log('\n=== PATH RECONSTRUCTION ===');
    let cur = destinationStop;
    const path = [cur];
    while (prev.has(cur)) {
        const p = prev.get(cur);
        console.log(`${cur} <- ${p.type} from ${p.from} (round ${p.round})`);
        cur = p.from;
        path.unshift(cur);
        if (cur === originStop)
            break;
    }
    console.log('Path:', path.join(' -> '));
}
main().catch(console.error);
