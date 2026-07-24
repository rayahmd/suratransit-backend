import { GtfsParserService } from './gtfs-parser.service';
import { GtfsExpanderService } from './gtfs-expander.service';
import { GtfsIndexerService } from './gtfs-indexer.service';
import { TransferCandidateService } from './transfer-candidate.service';
import { OsrmTableService } from './osrm-table.service';
import { RaptorBasicService } from './raptor-basic.service';
import { findTransferTestCase } from './find-transfer-testcase';
import { RaptorWithFootpathsService } from './raptor-with-footpaths.service';
import { McRaptorFullService } from './mc-raptor-full.service';
import { GeocodingService } from './geocoding.service';
import { NearestStopService } from './neareststop.service';

async function main() {
  // ===== Step 1.1 — Parse GTFS zip =====
  const parser = new GtfsParserService();
  const data = parser.parseZip('./suratransit_gtfs.zip'); // sesuaikan path kalau perlu

  console.log('Jumlah stops:', data.stops.length);
  console.log('Jumlah trips (raw):', data.trips.length);

  // ===== Step 1.2 — Expand frequencies jadi trip individual =====
  const expander = new GtfsExpanderService();
  const expandedTrips = expander.expandFrequencies(data.trips, data.stopTimes, data.frequencies);

  console.log('Jumlah trips (expanded):', expandedTrips.length);
  console.log('Contoh expanded trip:', expandedTrips[0]);

  // ===== Step 1.3 — Bangun route patterns + stop-to-routes index =====
  const indexer = new GtfsIndexerService();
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
  const candidateService = new TransferCandidateService();
  const candidatePairs = candidateService.findCandidatePairs(data.stops);

  console.log('Jumlah kandidat pasangan transfer:', candidatePairs.length);

  // ===== Step 2.2 — Hitung walking duration lewat OSRM /table =====
  const osrmTable = new OsrmTableService();

  console.log('Mulai fetch transfer matrix dari OSRM...');
  const transfers = await osrmTable.buildTransferMatrix(data.stops, candidatePairs);

  console.log('Jumlah transfer berhasil dihitung:', transfers.length);
  console.log('Contoh transfer:', transfers.slice(0, 3));

  // ===== Step 3.1 — RAPTOR basic (direct trip, tanpa footpath) =====
  const raptor = new RaptorBasicService();
  const result = raptor.findEarliestArrival(
    patterns,
    stopToRoutes,
    '08018', // origin
    '08111', // destination
    18000, // berangkat jam 05:00
  );

  console.log('Hasil RAPTOR basic:', result);
  console.log('Arrival time (format jam):', formatTime(result.earliestArrival));

  // ===== Step 3.2 — Test kasus yang butuh transfer =====
  const testCase = findTransferTestCase(patterns);
  console.log('Test case transfer:', testCase);

  if (testCase) {
    const transferResult = raptor.findEarliestArrival(
      patterns,
      stopToRoutes,
      testCase.origin,
      testCase.destination,
      18000, // jam 05:00
    );
    console.log('Hasil RAPTOR (kasus transfer):', transferResult);
    console.log('Arrival time (format jam):', formatTime(transferResult.earliestArrival));

    // ===== Step 3.3 — RAPTOR + footpath relaxation =====
    const raptorWithFootpaths = new RaptorWithFootpathsService();
    const resultWithFootpaths = raptorWithFootpaths.findEarliestArrival(
      patterns,
      stopToRoutes,
      transfers,
      testCase.origin,
      testCase.destination,
      18000,
    );

    console.log('Hasil RAPTOR + footpath:', resultWithFootpaths);
    console.log('Arrival time (format jam):', formatTime(resultWithFootpaths.earliestArrival));

    // ===== Step 3.4a + 3.4b — McRAPTOR: Pareto-optimal + full journey reconstruction =====
    const mcRaptor = new McRaptorFullService();
    const journeys = mcRaptor.findParetoOptimalJourneys(
      patterns,
      stopToRoutes,
      transfers,
      testCase.origin,
      testCase.destination,
      18000,
    );

    const geocoding = new GeocodingService();
    const nearestStop = new NearestStopService();

    const places = await geocoding.geocode('ITS Surabaya');
    console.log('Hasil geocoding:', places);

    if (places.length > 0) {
      const best = places[0];
      const nearest = await nearestStop.findNearestStop(best.lat, best.lon, data.stops);
      console.log('Halte terdekat:', nearest);
    }

    journeys.forEach((journey, i) => {
      console.log(
        `\n=== Alternatif ${i + 1}: arrival ${formatTime(journey.arrivalTime)}, ${journey.numTransfers} transfer ===`,
      );
      journey.legs.forEach((leg) => {
        if (leg.type === 'transit') {
          console.log(
            `  🚌 ${leg.fromStop} → ${leg.toStop} (route ${leg.routeId}, berangkat ${formatTime(leg.departureTime!)}, tiba ${formatTime(leg.arrivalTime)})`,
          );
        } else {
          console.log(`  🚶 ${leg.fromStop} → ${leg.toStop} (jalan kaki, tiba ${formatTime(leg.arrivalTime)})`);
        }
      });
    });
  }
}

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

main().catch((err) => {
  console.error('Terjadi error saat menjalankan pipeline:', err);
  process.exit(1);
});