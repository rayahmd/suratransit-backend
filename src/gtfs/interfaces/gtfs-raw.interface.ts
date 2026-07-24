export interface GtfsStop {
  stop_id: string;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
}

export interface GtfsRoute {
  route_id: string;
  route_short_name: string;
  route_long_name: string;
}

export interface GtfsTrip {
  trip_id: string;
  route_id: string;
  service_id: string;
  shape_id: string;
}

export interface GtfsStopTime {
  trip_id: string;
  stop_id: string;
  arrival_time: string;   // format "HH:MM:SS", bisa lebih dari 24:00:00
  departure_time: string;
  stop_sequence: number;
}

export interface GtfsFrequency {
  trip_id: string;
  start_time: string;
  end_time: string;
  headway_secs: number;
}

export interface GtfsShape {
  shape_id: string;
  shape_pt_lat: number;
  shape_pt_lon: number;
  shape_pt_sequence: number;
}
