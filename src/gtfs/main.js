"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const gtfs_parser_service_1 = require("./gtfs-parser.service");
const gtfs_expander_service_1 = require("./gtfs-expander.service");
const gtfs_indexer_service_1 = require("./gtfs-indexer.service");
const transfer_candidate_service_1 = require("./transfer-candidate.service");
const osrm_table_service_1 = require("./osrm-table.service");
const raptor_basic_service_1 = require("./raptor-basic.service");
const find_transfer_testcase_1 = require("./find-transfer-testcase");
const raptor_with_footpaths_service_1 = require("./raptor-with-footpaths.service");
const mc_raptor_full_service_1 = require("./mc-raptor-full.service");
const geocoding_service_1 = require("./geocoding.service");
const neareststop_service_1 = require("./neareststop.service");
async function main() {
    // ===== Step 1.1 — Parse GTFS zip =====
    const parser = new gtfs_parser_service_1.GtfsParserService();
    const data = parser.parseZip('./suratransit_gtfs.zip'); // sesuaikan path kalau perlu
    console.log('Jumlah stops:', data.stops.length);
    console.log('Jumlah trips (raw):', data.trips.length);
    // ===== Step 1.2 — Expand frequencies jadi trip individual =====
    const expander = new gtfs_expander_service_1.GtfsExpanderService();
    const expandedTrips = expander.expandFrequencies(data.trips, data.stopTimes, data.frequencies);
    console.log('Jumlah trips (expanded):', expandedTrips.length);
    console.log('Contoh expanded trip:', expandedTrips[0]);
    // ===== Step 1.3 — Bangun route patterns + stop-to-routes index =====
    const indexer = new gtfs_indexer_service_1.GtfsIndexerService();
    const patterns = indexer.buildRoutePatterns(expandedTrips);
    const stopToRoutes = indexer.buildStopToRoutesIndex(patterns);
    console.log('Jumlah route patterns:', patterns.length);
    console.log('Contoh pattern:', {
        routeId: patterns[0].routeId,
        jumlahStop: patterns[0].stopIds.length,
        jumlahTrip: patterns[0].trips.length,
    });
    console.log('Rute yang lewat stop 08018:', stopToRoutes.get('08018'));
    // ===== Step 2.1 — Cari kandidat pasangan transfer (radius 750m) =====
    const candidateService = new transfer_candidate_service_1.TransferCandidateService();
    const candidatePairs = candidateService.findCandidatePairs(data.stops);
    console.log('Jumlah kandidat pasangan transfer:', candidatePairs.length);
    // ===== Step 2.2 — Hitung walking duration lewat OSRM /table =====
    const osrmTable = new osrm_table_service_1.OsrmTableService();
    console.log('Mulai fetch transfer matrix dari OSRM...');
    const transfers = await osrmTable.buildTransferMatrix(data.stops, candidatePairs);
    console.log('Jumlah transfer berhasil dihitung:', transfers.length);
    console.log('Contoh transfer:', transfers.slice(0, 3));
    // ===== Step 3.1 — RAPTOR basic (direct trip, tanpa footpath) =====
    const raptor = new raptor_basic_service_1.RaptorBasicService();
    const result = raptor.findEarliestArrival(patterns, stopToRoutes, '08018', // origin
    '08111', // destination
    18000);
    console.log('Hasil RAPTOR basic:', result);
    console.log('Arrival time (format jam):', formatTime(result.earliestArrival));
    // ===== Step 3.2 — Test kasus yang butuh transfer =====
    const testCase = (0, find_transfer_testcase_1.findTransferTestCase)(patterns);
    console.log('Test case transfer:', testCase);
    if (testCase) {
        const transferResult = raptor.findEarliestArrival(patterns, stopToRoutes, testCase.origin, testCase.destination, 18000);
        console.log('Hasil RAPTOR (kasus transfer):', transferResult);
        console.log('Arrival time (format jam):', formatTime(transferResult.earliestArrival));
        // ===== Step 3.3 — RAPTOR + footpath relaxation =====
        const raptorWithFootpaths = new raptor_with_footpaths_service_1.RaptorWithFootpathsService();
        const resultWithFootpaths = raptorWithFootpaths.findEarliestArrival(patterns, stopToRoutes, transfers, testCase.origin, testCase.destination, 18000);
        console.log('Hasil RAPTOR + footpath:', resultWithFootpaths);
        console.log('Arrival time (format jam):', formatTime(resultWithFootpaths.earliestArrival));
        // ===== Step 3.4a + 3.4b — McRAPTOR: Pareto-optimal + full journey reconstruction =====
        const mcRaptor = new mc_raptor_full_service_1.McRaptorFullService();
        const journeys = mcRaptor.findParetoOptimalJourneys(patterns, stopToRoutes, transfers, testCase.origin, testCase.destination, 18000);
        const geocoding = new geocoding_service_1.GeocodingService();
        const nearestStop = new neareststop_service_1.NearestStopService();
        const places = await geocoding.geocode('ITS Surabaya');
        console.log('Hasil geocoding:', places);
        if (places.length > 0) {
            const best = places[0];
            const nearest = await nearestStop.findNearestStop(best.lat, best.lon, data.stops);
            console.log('Halte terdekat:', nearest);
        }
        journeys.forEach((journey, i) => {
            console.log(`\n=== Alternatif ${i + 1}: arrival ${formatTime(journey.arrivalTime)}, ${journey.numTransfers} transfer ===`);
            journey.legs.forEach((leg) => {
                if (leg.type === 'transit') {
                    console.log(`  🚌 ${leg.fromStop} → ${leg.toStop} (route ${leg.routeId}, berangkat ${formatTime(leg.departureTime)}, tiba ${formatTime(leg.arrivalTime)})`);
                }
                else {
                    console.log(`  🚶 ${leg.fromStop} → ${leg.toStop} (jalan kaki, tiba ${formatTime(leg.arrivalTime)})`);
                }
            });
        });
    }
}
function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}`;
}
main().catch((err) => {
    console.error('Terjadi error saat menjalankan pipeline:', err);
    process.exit(1);
});
