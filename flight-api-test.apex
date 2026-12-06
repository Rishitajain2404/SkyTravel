FlightSearchRequest req = new FlightSearchRequest();

req.departureId = 'DEL';
req.arrivalId = 'BOM';
req.outboundDate = Date.newInstance(2026, 12, 10);
req.adults = 1;
req.children = 0;
req.tripType = 'One Way';
req.cabinClass = 'Economy';
req.currencyCode = 'INR';

try {
    List<FlightSearchResponse> flights =
        FlightSearchService.searchFlights(req);

    System.debug('TOTAL FLIGHTS: ' + flights.size());

    for (FlightSearchResponse flight : flights) {
        System.debug('AIRLINE: ' + flight.airlineName);
        System.debug('FLIGHT: ' + flight.flightNumber);
        System.debug('PRICE: ' + flight.currencyCode + ' ' + flight.price);
        System.debug('DEPARTURE: ' + flight.departureTime);
        System.debug('ARRIVAL: ' + flight.arrivalTime);
    }
} catch (Exception e) {
    System.debug('FLIGHT API ERROR: ' + e.getMessage());
}
